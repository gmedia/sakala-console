import { describe, expect, it } from 'vitest';
import type { Notification } from '$lib/api/resources/notifications';
import memberNotifications from '../../../../tests/fixtures/two-factor/team-notifications-member.json';
import { notificationHref } from './presentation';

describe('notificationHref', () => {
	it('opens the Token API tab for the notice of a new token, and nothing for other account notices', () => {
		expect(
			notificationHref({
				category: 'account_security',
				title: 'Token API baru dibuat',
				project_id: null,
				deployment_id: null
			})
		).toBe('/settings?tab=api-tokens');
		expect(
			notificationHref({
				category: 'account_security',
				title: 'Kata sandi diganti',
				project_id: null,
				deployment_id: null
			})
		).toBeNull();
	});

	it('leads to the deployment, then the project, and otherwise nowhere', () => {
		expect(notificationHref({ project_id: 'p', deployment_id: 'd' })).toBe(
			'/projects/p/deployments/d'
		);
		expect(notificationHref({ project_id: 'p', deployment_id: null })).toBe('/projects/p');
		expect(notificationHref({ project_id: null, deployment_id: null })).toBeNull();
	});

	it('opens the invitation a workspace notification is about', () => {
		expect(
			notificationHref({
				category: 'workspace',
				project_id: null,
				deployment_id: null,
				invitation_id: '01a1cb4a-0000-7000-8000-000000000001',
				workspace_id: null
			})
		).toBe('/workspace-invitations/01a1cb4a-0000-7000-8000-000000000001');
	});

	it('opens the team for a membership notice, which has no invitation', () => {
		expect(
			notificationHref({
				category: 'workspace',
				project_id: null,
				deployment_id: null,
				invitation_id: null,
				workspace_id: 'team-1'
			})
		).toBe('/workspaces/team-1');
	});

	it('opens the team that now requires two-factor authentication, whose page leads to turning it on', () => {
		const notice = memberNotifications.body.data.find(
			({ title }) => title === 'Aktifkan verifikasi dua langkah'
		) as Notification;
		expect(notificationHref(notice)).toBe(`/workspaces/${notice.workspace_id}`);
	});

	it('opens the invitation list for an older workspace notice without IDs', () => {
		expect(notificationHref({ category: 'workspace', project_id: null, deployment_id: null })).toBe(
			'/workspace-invitations'
		);
	});

	it('opens Metrik for an uptime notice, where the uptime card is', () => {
		expect(
			notificationHref({ category: 'project_uptime', project_id: 'p-1', deployment_id: 'd-1' })
		).toBe('/projects/p-1/monitoring');
	});

	it('opens Pemakaian for a quota notice, where the limits are', () => {
		expect(
			notificationHref({
				category: 'quota',
				project_id: null,
				deployment_id: null,
				workspace_id: 'w-1'
			})
		).toBe('/workspaces/w-1/usage');
	});
});
