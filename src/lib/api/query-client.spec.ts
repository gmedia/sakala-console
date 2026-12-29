import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiErrorFromResponse, NetworkError } from './errors';
import {
	clearSessionCache,
	queryClient,
	reportApiError,
	reportWorkspaceClosed,
	setSessionExpiredHandler,
	setWorkspaceAccessHandler,
	setWorkspaceClosedHandler
} from './query-client';
import { queryKeys } from './query-keys';
import { parseWorkspaceList, type Workspace } from './resources/workspaces';
import { errorFromTwoFactorFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';

const handler = vi.fn();

afterEach(() => {
	handler.mockReset();
	setSessionExpiredHandler(null);
	setWorkspaceAccessHandler(null);
	setWorkspaceClosedHandler(null);
	queryClient.clear();
});

describe('session expiry on API errors', () => {
	it('fires on a 401 from any query, without retrying it', async () => {
		setSessionExpiredHandler(handler);
		const queryFn = vi.fn().mockRejectedValue(apiErrorFromResponse(401));

		await queryClient.fetchQuery({ queryKey: ['any'], queryFn }).catch(() => {});

		expect(handler).toHaveBeenCalledTimes(1);
		expect(queryFn).toHaveBeenCalledTimes(1);
	});

	it('fires on a 401 from any mutation', async () => {
		setSessionExpiredHandler(handler);
		const mutation = queryClient.getMutationCache().build(queryClient, {
			mutationFn: () => Promise.reject(apiErrorFromResponse(401))
		});

		await mutation.execute(undefined).catch(() => {});

		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('leaves a mutation alone when its 401 means something else, like a wrong password', async () => {
		setSessionExpiredHandler(handler);
		const mutation = queryClient.getMutationCache().build(queryClient, {
			meta: { handlesUnauthenticated: true },
			mutationFn: () => Promise.reject(apiErrorFromResponse(401))
		});

		await mutation.execute(undefined).catch(() => {});

		expect(handler).not.toHaveBeenCalled();
	});

	it.each([
		['403', apiErrorFromResponse(403)],
		['419', apiErrorFromResponse(419)],
		['422', apiErrorFromResponse(422)],
		['500', apiErrorFromResponse(500)],
		['network', new NetworkError()],
		['a parse error', new TypeError('bad shape')]
	])('does nothing on %s', (_name, error) => {
		setSessionExpiredHandler(handler);

		reportApiError(error);

		expect(handler).not.toHaveBeenCalled();
	});
});

describe('a refusal because the terms are not accepted', () => {
	it('re-reads the user, which brings up the acceptance screen, and keeps the session', () => {
		const handler = vi.fn();
		setSessionExpiredHandler(handler);
		const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

		reportApiError(apiErrorFromResponse(403, { code: 'LEGAL_ACCEPTANCE_REQUIRED' }));

		expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.auth.currentUser });
		expect(handler).not.toHaveBeenCalled();
		invalidate.mockRestore();
	});
});

describe('an admin route closed until two-factor authentication is on', () => {
	const refusal = apiErrorFromResponse(403, { code: 'TWO_FACTOR_REQUIRED_FOR_ADMIN' });

	it.each([
		['nothing was read yet', undefined],
		['the last read is from before it was required', { required: false, enabled: false }]
	])('is known at once from the refusal when %s, and asks nothing again', (_, before) => {
		setSessionExpiredHandler(handler);
		if (before) queryClient.setQueryData(queryKeys.auth.twoFactor, before);
		const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

		reportApiError(refusal);

		expect(queryClient.getQueryData(queryKeys.auth.twoFactor)).toMatchObject({
			available: true,
			required: true,
			enabled: false
		});
		expect(invalidate).not.toHaveBeenCalled();
		expect(handler).not.toHaveBeenCalled();
		invalidate.mockRestore();
	});

	it('leaves the plain refusal of someone who is not an admin alone', () => {
		reportApiError(apiErrorFromResponse(403));
		expect(queryClient.getQueryData(queryKeys.auth.twoFactor)).toBeUndefined();
	});
});

describe('a read about a workspace the user may have lost', () => {
	it.each([403, 404, 422])('hands the workspace to the handler on a %i', async (status) => {
		setWorkspaceAccessHandler(handler);

		await queryClient
			.fetchQuery({
				queryKey: queryKeys.workspaces.members('w1'),
				queryFn: () => Promise.reject(apiErrorFromResponse(status)),
				retry: false
			})
			.catch(() => {});

		expect(handler).toHaveBeenCalledExactlyOnceWith('w1');
	});

	it('stays out of a status that the read calls no sign of a lost workspace', async () => {
		setWorkspaceAccessHandler(handler);
		const read = (status: number, notAboutMembership: number[]) =>
			queryClient
				.fetchQuery({
					queryKey: queryKeys.workspaces.databaseExport('w1', `db-${notAboutMembership}`),
					queryFn: () => Promise.reject(apiErrorFromResponse(status)),
					retry: false,
					meta: { notAboutMembership }
				})
				.catch(() => {});
		await read(404, [404]);
		await read(404, [403, 404]);
		await read(403, [403, 404]);
		expect(handler).not.toHaveBeenCalled();
		await read(403, [404]);
		expect(handler).toHaveBeenCalledExactlyOnceWith('w1');
	});

	it('hands over the workspace of a limits read and of a filtered project list', async () => {
		setWorkspaceAccessHandler(handler);
		for (const queryKey of [
			queryKeys.workspaces.limits('w2'),
			queryKeys.projects.list({ page: 1, workspace_id: 'w3' })
		]) {
			await queryClient
				.fetchQuery({
					queryKey,
					queryFn: () => Promise.reject(apiErrorFromResponse(403)),
					retry: false
				})
				.catch(() => {});
		}

		expect(handler.mock.calls).toEqual([['w2'], ['w3']]);
	});

	it.each([
		['a 500 on a workspace read', queryKeys.workspaces.members('w1'), apiErrorFromResponse(500)],
		['a network error', queryKeys.workspaces.members('w1'), new NetworkError()],
		['a 403 on a read that spans workspaces', queryKeys.workspaces.list, apiErrorFromResponse(403)],
		['a 403 on personal limits', queryKeys.workspaces.limits(null), apiErrorFromResponse(403)]
	])('stays out of %s', async (_name, queryKey, error) => {
		setWorkspaceAccessHandler(handler);

		await queryClient
			.fetchQuery({ queryKey, queryFn: () => Promise.reject(error), retry: false })
			.catch(() => {});

		expect(handler).not.toHaveBeenCalled();
	});
});

describe('clearSessionCache', () => {
	it('forgets session data but keeps the public auth options a page may be waiting on', () => {
		const options = {
			email_delivery_enabled: true,
			providers: { github: true, google: false },
			legal: {
				terms_version: 'syarat-v1',
				acceptable_use_version: 'penggunaan-wajar-v1',
				privacy_notice_version: 'privasi-v1'
			}
		};
		queryClient.setQueryData(queryKeys.auth.currentUser, { id: 1 });
		queryClient.setQueryData(['projects', 'list'], []);
		queryClient.setQueryData(queryKeys.auth.options, options);

		clearSessionCache();

		expect(queryClient.getQueryData(queryKeys.auth.currentUser)).toBeUndefined();
		expect(queryClient.getQueryData(['projects', 'list'])).toBeUndefined();
		expect(queryClient.getQueryData(queryKeys.auth.options)).toEqual(options);
	});

	it('forgets finished mutations too', async () => {
		const mutation = queryClient.getMutationCache().build(queryClient, {
			mutationFn: () => Promise.resolve('selesai')
		});
		await mutation.execute(undefined);

		clearSessionCache();

		expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
	});
});

describe('a team that starts to require two-factor authentication', () => {
	const open = parseWorkspaceList(getTwoFactorFixture('team-workspaces-optional').body);
	const team = open.find((workspace) => workspace.type === 'team')!;
	const refusal = errorFromTwoFactorFixture('team-closed');
	const projectKey = queryKeys.projects.detail('p1');

	it('is closed in the list at once by the refusal of any read, and nothing is asked again', async () => {
		const accessLost = vi.fn();
		setWorkspaceAccessHandler(accessLost);
		setSessionExpiredHandler(handler);
		const closed = vi.fn();
		setWorkspaceClosedHandler(closed);
		queryClient.setQueryData(queryKeys.workspaces.list, open);
		const fetches = vi.spyOn(queryClient, 'fetchQuery');
		const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
		const queryFn = vi.fn().mockRejectedValue(refusal);

		await queryClient
			.getQueryCache()
			.build(queryClient, { queryKey: projectKey, queryFn })
			.fetch()
			.catch(() => {});
		await queryClient
			.getQueryCache()
			.build(queryClient, { queryKey: queryKeys.workspaces.members(team.id), queryFn })
			.fetch()
			.catch(() => {});

		const list = queryClient.getQueryData<Workspace[]>(queryKeys.workspaces.list)!;
		expect(list.map(({ id, you_comply }) => [id, you_comply])).toEqual(
			open.map(({ id }) => [id, id !== team.id])
		);
		expect(closed).toHaveBeenCalledWith({ id: team.id, name: team.name }, projectKey);
		// One request each: a refusal does not pass by itself.
		expect(queryFn).toHaveBeenCalledTimes(2);
		expect(fetches).not.toHaveBeenCalled();
		expect(invalidate).not.toHaveBeenCalled();
		expect(accessLost).not.toHaveBeenCalled();
		expect(handler).not.toHaveBeenCalled();
		fetches.mockRestore();
		invalidate.mockRestore();
	});

	it('is closed by a refused action too, and by a refused realtime channel', () => {
		for (const report of [reportApiError, reportWorkspaceClosed]) {
			queryClient.setQueryData(queryKeys.workspaces.list, open);
			report(errorFromTwoFactorFixture('team-channel-closed'));
			expect(
				queryClient
					.getQueryData<Workspace[]>(queryKeys.workspaces.list)
					?.find(({ id }) => id === team.id)
			).toMatchObject({ requires_two_factor: true, you_comply: false });
		}
	});

	it('does not invent a list that was not read yet', () => {
		expect(reportWorkspaceClosed(refusal)).toBe(true);
		expect(queryClient.getQueryData(queryKeys.workspaces.list)).toBeUndefined();
	});

	it('leaves every other 403 alone', () => {
		queryClient.setQueryData(queryKeys.workspaces.list, open);
		expect(reportWorkspaceClosed(apiErrorFromResponse(403))).toBe(false);
		expect(queryClient.getQueryData(queryKeys.workspaces.list)).toEqual(open);
	});
});
