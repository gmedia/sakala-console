import { QueryClient } from '@tanstack/svelte-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { apiErrorFromResponse } from '$lib/api/errors';
import { queryKeys } from '$lib/api/query-keys';
import { parseWorkspaceList, type Workspace } from '$lib/api/resources/workspaces';
import { errorFromTwoFactorFixture, getTwoFactorFixture } from '$lib/testing/two-factor-fixtures';
import {
	forgetRefusals,
	isParticipantRoute,
	knownWorkspaceId,
	openWorkspacesAfterEnrolment,
	pageOwner,
	takesPartIn
} from './closure';

const [personal, team] = parseWorkspaceList(getTwoFactorFixture('team-workspaces-closed').body);
let client: QueryClient;

beforeEach(() => {
	client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => client.clear());

const address = (routeId: string | null, params = {}, search = '') => ({
	routeId,
	params,
	search: new URLSearchParams(search)
});

describe('pageOwner', () => {
	it.each([
		['/(app)/projects', {}, '', { kind: 'active' }],
		['/(app)/projects/new', {}, '', { kind: 'active' }],
		['/(app)/projects/new', {}, 'project=p1&deploy=1', { kind: 'project', id: 'p1' }],
		['/(app)/projects/[id]/logs', { id: 'p1' }, '', { kind: 'project', id: 'p1' }],
		['/(app)/databases', {}, '', { kind: 'active' }],
		['/(app)/valkeys/new', {}, 'project_id=p1', { kind: 'active' }],
		[
			'/(app)/buckets/[bucketId]',
			{ bucketId: 'b1' },
			'workspace=w1',
			{ kind: 'workspace', id: 'w1' }
		],
		['/(app)/kelas/baru', {}, '', { kind: 'active' }],
		[
			'/(app)/kelas/[classroomId]/penugasan',
			{ classroomId: 'c1' },
			'',
			{ kind: 'classroom', id: 'c1' }
		],
		[
			'/(app)/workspaces/[workspaceId]/usage',
			{ workspaceId: 'w1' },
			'',
			{ kind: 'workspace', id: 'w1' }
		],
		['/(app)/settings', {}, 'tab=account', null],
		['/(app)/notifications', {}, '', null],
		['/(app)/workspace-invitations/[invitationId]', { invitationId: 'i1' }, '', null],
		['/(app)/feedback', {}, '', null],
		[null, {}, '', null]
	])('of %s %o ?%s', (routeId, params, search, owner) => {
		expect(pageOwner(address(routeId, params, search))).toEqual(owner);
	});
});

describe('knownWorkspaceId', () => {
	it('comes from what was read about the project or class before', () => {
		client.setQueryData(queryKeys.projects.detail('p1'), { workspace: { id: 'w1' } });
		client.setQueryData(queryKeys.classrooms.detail('c1'), { host_workspace_id: 'w2' });
		expect(knownWorkspaceId(client, { kind: 'project', id: 'p1' })).toBe('w1');
		expect(knownWorkspaceId(client, { kind: 'classroom', id: 'c1' })).toBe('w2');
		expect(knownWorkspaceId(client, { kind: 'project', id: 'p2' })).toBeNull();
		expect(knownWorkspaceId(client, { kind: 'active' })).toBeNull();
	});
});

describe('takesPartIn', () => {
	const seat = {
		...personal,
		id: 'seat',
		type: 'class_seat',
		classroom: { id: 'c1' }
	} as Workspace;

	it('is a participant with their own seat, not staff reading someone else’s', () => {
		expect(takesPartIn([team, seat], 'c1')).toBe(true);
		expect(takesPartIn([team, { ...seat, role: 'viewer' }], 'c1')).toBe(false);
		expect(takesPartIn([team, seat], 'c2')).toBe(false);
	});
});

describe('isParticipantRoute', () => {
	it.each([
		['', true],
		['/penugasan', false],
		['/penugasan/[assignmentId]', true],
		['/peserta', false],
		['/peserta/impor', false],
		['/pengaturan', false],
		['/penugasan/baru', false],
		['/penugasan/[assignmentId]/ubah', false],
		['/penugasan/[assignmentId]/peserta/[enrollmentId]', false]
	])('of a class page %s is %s', (path, expected) => {
		expect(isParticipantRoute(`/(app)/kelas/[classroomId]${path}`)).toBe(expected);
	});
});

describe('after turning two-factor authentication on', () => {
	const refused = queryKeys.projects.detail('p1');
	const failed = queryKeys.projects.detail('p2');

	beforeEach(async () => {
		client.setQueryData(queryKeys.workspaces.list, [personal, team]);
		for (const [queryKey, error] of [
			[refused, errorFromTwoFactorFixture('team-closed')],
			[failed, apiErrorFromResponse(500)]
		] as const) {
			client.setQueryData(queryKey, { id: 'old' });
			await client
				.fetchQuery({ queryKey, staleTime: 0, queryFn: () => Promise.reject(error) })
				.catch(() => {});
		}
	});

	it('every workspace is open at once, and refused reads start over', () => {
		openWorkspacesAfterEnrolment(client);
		const list = client.getQueryData<Workspace[]>(queryKeys.workspaces.list)!;
		expect(list.map((workspace) => workspace.you_comply)).toEqual([true, true]);
		expect(client.getQueryState(refused)).toMatchObject({ status: 'pending', error: null });
	});

	it('keeps errors that have nothing to do with it', () => {
		forgetRefusals(client);
		expect(client.getQueryState(refused)?.status).toBe('pending');
		expect(client.getQueryState(failed)?.status).toBe('error');
	});
});
