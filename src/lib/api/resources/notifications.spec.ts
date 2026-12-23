import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getWorkspaceFixture } from '$lib/testing/workspace-fixtures';
import { apiRequest } from '../client';
import {
	getNotificationPreferences,
	getUnreadNotificationCount,
	listNotifications,
	markAllNotificationsRead,
	markNotificationRead,
	unsubscribeFromNotificationEmail,
	updateNotificationPreferences
} from './notifications';
import { applyPreferencesChange, valuesForChange } from '$lib/features/notifications/preferences';
import uptimePreferences from '../../../../tests/fixtures/log-uptime/notification-preferences.json';
import uptimeEmailOff from '../../../../tests/fixtures/log-uptime/notification-preferences-uptime-email-off.json';
import quotaPreferences from '../../../../tests/fixtures/usage/notification-preferences.json';

vi.mock('../client', () => ({ apiRequest: vi.fn() }));
const mockedApiRequest = vi.mocked(apiRequest);

const notification = {
	id: '0198c5e0-7c1d-7000-8000-000000000001',
	category: 'deployment_failure',
	title: 'Deployment gagal',
	message: 'Build gagal.',
	project_id: 'p1',
	deployment_id: 'd1',
	read_at: null,
	created_at: '2026-10-01T00:00:00+00:00'
};

const preferences = {
	deployment_success: true,
	deployment_failure: true,
	project_issue: false,
	account_security: true,
	workspace: false,
	project_uptime: true,
	email: {
		deployment_success: false,
		deployment_failure: true,
		project_issue: true,
		project_uptime: false
	}
};

beforeEach(() => mockedApiRequest.mockReset());

describe('the quota category (sakala-api #289)', () => {
	it('is read for the bell and email, and stays unknown for an API without it', async () => {
		mockedApiRequest.mockResolvedValue(quotaPreferences.body);
		expect(await getNotificationPreferences()).toEqual(quotaPreferences.body.data);
		mockedApiRequest.mockResolvedValue(uptimePreferences.body);
		const older = await getNotificationPreferences();
		expect(older.quota).toBeUndefined();
		expect(older.email.quota).toBeUndefined();
	});
});

describe('notifications resource', () => {
	it('lists under /app, sends the unread filter as 1, and accepts null fields', async () => {
		mockedApiRequest.mockResolvedValue({
			data: [notification],
			meta: { current_page: 2, last_page: 3, total: 17 }
		});

		const page = await listNotifications({ page: 2, perPage: 8, unreadOnly: true });

		expect(mockedApiRequest).toHaveBeenCalledWith('api/v1/app/notifications', {
			params: { page: 2, per_page: 8, unread: 1 }
		});
		expect(page.data[0].read_at).toBeNull();
		expect(page.meta.last_page).toBe(3);
	});

	it('omits the unread filter when listing everything', async () => {
		mockedApiRequest.mockResolvedValue({
			data: [],
			meta: { current_page: 1, last_page: 1, total: 0 }
		});

		await listNotifications({ page: 1 });

		expect(mockedApiRequest).toHaveBeenCalledWith('api/v1/app/notifications', {
			params: { page: 1, per_page: undefined, unread: undefined }
		});
	});

	it('reads the unread count from the path and shape the API serves', async () => {
		mockedApiRequest.mockResolvedValue({ data: { count: 4 } });

		await expect(getUnreadNotificationCount()).resolves.toBe(4);
		expect(mockedApiRequest).toHaveBeenCalledWith('api/v1/app/notifications/unread-count');
	});

	it('marks one and all as read with POST', async () => {
		mockedApiRequest.mockResolvedValue(undefined);

		await markNotificationRead(notification.id);
		await markAllNotificationsRead();

		expect(mockedApiRequest).toHaveBeenNthCalledWith(
			1,
			`api/v1/app/notifications/${notification.id}/read`,
			{ method: 'POST' }
		);
		expect(mockedApiRequest).toHaveBeenNthCalledWith(2, 'api/v1/app/notifications/read-all', {
			method: 'POST'
		});
	});

	it('reads the workspace category and the invitation ID, as captured from sakala-api', async () => {
		mockedApiRequest.mockResolvedValueOnce(getWorkspaceFixture('notification-preferences').body);
		await expect(getNotificationPreferences()).resolves.toMatchObject({ workspace: true });

		mockedApiRequest.mockResolvedValueOnce(
			getWorkspaceFixture('notifications-workspace-invitation').body
		);
		const page = await listNotifications();
		expect(page.data[0]).toMatchObject({
			category: 'workspace',
			invitation_id: expect.any(String),
			workspace_id: null
		});
	});

	it('reads an API that does not return the newer fields yet with their defaults', async () => {
		const older = {
			deployment_success: true,
			deployment_failure: true,
			project_issue: false,
			account_security: true
		};
		mockedApiRequest.mockResolvedValueOnce({ data: older });
		await expect(getNotificationPreferences()).resolves.toMatchObject({
			workspace: true,
			// The API's email defaults, from before email notifications (gmedia/sakala-api#177).
			email: { deployment_success: false, deployment_failure: true, project_issue: true }
		});
	});

	it('reads the uptime category (captured from sakala-api #247), and its default from an older API', async () => {
		mockedApiRequest.mockResolvedValueOnce(uptimePreferences.body);
		await expect(getNotificationPreferences()).resolves.toMatchObject({
			project_uptime: true,
			email: { project_uptime: true }
		});

		mockedApiRequest.mockResolvedValueOnce(uptimeEmailOff.body);
		await expect(getNotificationPreferences()).resolves.toMatchObject({
			project_uptime: true,
			email: { project_uptime: false, project_issue: true }
		});

		// Before #247 the API sends `email` without `project_uptime`: on, as the API defaults it.
		const older: Record<string, unknown> = structuredClone(preferences);
		delete older.project_uptime;
		delete (older.email as Record<string, unknown>).project_uptime;
		mockedApiRequest.mockResolvedValueOnce({ data: older });
		await expect(getNotificationPreferences()).resolves.toMatchObject({
			project_uptime: true,
			email: { project_uptime: true }
		});
	});

	it('sends part of one channel, as the API allows', async () => {
		mockedApiRequest.mockResolvedValue({ data: preferences });
		await updateNotificationPreferences({ email: { deployment_success: true } });

		expect(mockedApiRequest).toHaveBeenLastCalledWith('api/v1/app/notification-preferences', {
			method: 'PATCH',
			json: { email: { deployment_success: true } }
		});
	});

	it('applies a change and reads back the same keys, for the optimistic switch', () => {
		const parsed = { ...preferences, workspace: true };
		const changed = applyPreferencesChange(parsed, {
			project_issue: true,
			email: { deployment_success: true }
		});
		expect(changed.project_issue).toBe(true);
		expect(changed.email).toEqual({
			deployment_success: true,
			deployment_failure: true,
			project_issue: true,
			project_uptime: false
		});
		expect(
			valuesForChange(parsed, { project_issue: true, email: { deployment_success: true } })
		).toEqual({ project_issue: false, email: { deployment_success: false } });
	});

	it('unsubscribes with the signed query exactly as received, without cookies or CSRF', async () => {
		mockedApiRequest.mockResolvedValueOnce({
			data: { category: 'deployment_failure', email: false }
		});
		const search = '?category=deployment_failure&user=7&signature=ab%2Fcd';

		await expect(unsubscribeFromNotificationEmail(search)).resolves.toBe('deployment_failure');
		expect(mockedApiRequest).toHaveBeenLastCalledWith(
			`api/v1/public/notifications/unsubscribe${search}`,
			{ method: 'POST', anonymous: true }
		);
	});

	it('reads preferences and saves only what changed', async () => {
		mockedApiRequest.mockResolvedValue({ data: preferences });

		await expect(getNotificationPreferences()).resolves.toEqual(preferences);
		await updateNotificationPreferences({ project_issue: false });

		expect(mockedApiRequest).toHaveBeenLastCalledWith('api/v1/app/notification-preferences', {
			method: 'PATCH',
			json: { project_issue: false }
		});
	});
});
