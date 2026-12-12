import { page, userEvent } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { REDEPLOY_COPY } from '../../presentation';
import { RESTART_COPY } from '../../restart';
import { DEPLOY_COMMIT_COPY } from '$lib/features/deployments/deploy-commit';
import RedeployButton from './RedeployButton.svelte';

describe('RedeployButton', () => {
	it('redeploys without asking for a build, so the API decides', async () => {
		const onRedeploy = vi.fn();
		await render(RedeployButton, { onRedeploy, offerForceBuild: true });

		await page.getByRole('button', { name: 'Redeploy' }).click();

		expect(onRedeploy).toHaveBeenCalledExactlyOnceWith({});
	});

	it('reaches "Build ulang dari awal" by keyboard, with how it differs said beside it', async () => {
		const onRedeploy = vi.fn();
		await render(RedeployButton, { onRedeploy, offerForceBuild: true });

		await userEvent.tab();
		await expect.element(page.getByRole('button', { name: 'Redeploy' })).toHaveFocus();
		await userEvent.tab();
		const trigger = page.getByRole('button', { name: REDEPLOY_COPY.menuLabel });
		await expect.element(trigger).toHaveFocus();

		await userEvent.keyboard('{Enter}');
		const forceBuild = page.getByRole('menuitem', { name: REDEPLOY_COPY.forceBuild.label });
		await expect.element(forceBuild).toBeVisible();
		await expect
			.element(forceBuild)
			.toHaveAccessibleDescription(REDEPLOY_COPY.forceBuild.description);
		await expect
			.element(page.getByRole('menuitem', { name: REDEPLOY_COPY.reuse.label }))
			.toHaveAccessibleDescription(REDEPLOY_COPY.reuse.description);

		// Opening by keyboard puts focus on the first item, Redeploy.
		await userEvent.keyboard('{ArrowDown}');
		await expect.element(forceBuild).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		expect(onRedeploy).toHaveBeenCalledExactlyOnceWith({ forceBuild: true });
		await expect.element(forceBuild).not.toBeInTheDocument();
		await expect.element(trigger).toHaveFocus();
	});

	it('offers "Pilih commit" in the menu, also where no live image can be reused', async () => {
		const onRedeploy = vi.fn();
		const onChooseCommit = vi.fn();
		await render(RedeployButton, { onRedeploy, onChooseCommit });

		await page.getByRole('button', { name: REDEPLOY_COPY.menuLabel }).click();
		const choose = page.getByRole('menuitem', { name: DEPLOY_COMMIT_COPY.menuLabel });
		await expect.element(choose).toHaveAccessibleDescription(DEPLOY_COMMIT_COPY.menuDescription);
		// Without a live image, a full build is no separate choice.
		await expect
			.element(page.getByRole('menuitem', { name: REDEPLOY_COPY.forceBuild.label }))
			.not.toBeInTheDocument();
		await choose.click();

		expect(onChooseCommit).toHaveBeenCalledOnce();
		expect(onRedeploy).not.toHaveBeenCalled();
	});

	it('has no menu where there is no live image to reuse', async () => {
		await render(RedeployButton, { onRedeploy: vi.fn() });

		await expect.element(page.getByRole('button', { name: 'Redeploy' })).toBeVisible();
		await expect
			.element(page.getByRole('button', { name: REDEPLOY_COPY.menuLabel }))
			.not.toBeInTheDocument();
	});

	it('disables both parts while busy', async () => {
		await render(RedeployButton, {
			onRedeploy: vi.fn(),
			offerForceBuild: true,
			busy: true,
			disabled: true,
			label: REDEPLOY_COPY.busy
		});

		await expect.element(page.getByRole('button', { name: REDEPLOY_COPY.busy })).toBeDisabled();
		await expect
			.element(page.getByRole('button', { name: REDEPLOY_COPY.menuLabel }))
			.toBeDisabled();
	});
});

describe('RedeployButton with Restart', () => {
	it('offers Restart in the same menu, named and described, and reports the choice', async () => {
		const onSelect = vi.fn();
		const onRedeploy = vi.fn();
		await render(RedeployButton, {
			onRedeploy,
			offerForceBuild: true,
			restart: { pending: false, onSelect }
		});

		const trigger = page.getByRole('button', { name: REDEPLOY_COPY.menuLabelWithRestart });
		(trigger.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		const item = page.getByRole('menuitem', { name: RESTART_COPY.action });
		await expect.element(item).toHaveAccessibleDescription(RESTART_COPY.description);
		// Last in the menu, after the two ways to redeploy.
		await userEvent.keyboard('{End}');
		await expect.element(item).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		expect(onSelect).toHaveBeenCalledOnce();
		expect(onRedeploy).not.toHaveBeenCalled();
	});

	it('keeps Restart in view but unavailable while one waits for its node', async () => {
		const onSelect = vi.fn();
		await render(RedeployButton, {
			onRedeploy: vi.fn(),
			offerForceBuild: true,
			restart: { pending: true, onSelect }
		});

		const trigger = page.getByRole('button', { name: REDEPLOY_COPY.menuLabelWithRestart });
		(trigger.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		const item = page.getByRole('menuitem', { name: RESTART_COPY.pending });
		await expect.element(item).toHaveAttribute('aria-disabled', 'true');
		await userEvent.keyboard('{End}{Enter}');
		expect(onSelect).not.toHaveBeenCalled();
	});

	it('keeps only Restart when deploys are closed, as in a class seat that ended', async () => {
		const onSelect = vi.fn();
		const onRedeploy = vi.fn();
		await render(RedeployButton, {
			onRedeploy,
			offerForceBuild: true,
			deployClosed: true,
			restart: { pending: false, onSelect }
		});

		await expect.element(page.getByRole('button', { name: 'Redeploy' })).toBeDisabled();
		const trigger = page.getByRole('button', { name: REDEPLOY_COPY.menuLabelWithRestart });
		await expect.element(trigger).toBeEnabled();
		(trigger.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		await expect.element(page.getByRole('menuitem')).toHaveAccessibleName(RESTART_COPY.action);
		await userEvent.keyboard('{Enter}');

		expect(onSelect).toHaveBeenCalledOnce();
		expect(onRedeploy).not.toHaveBeenCalled();
	});
});

describe('RedeployButton for a static site served as files', () => {
	const reason = 'Situs statis tidak punya container untuk di-restart.';

	it('keeps Restart reachable by keyboard with the reason, and selecting it does nothing', async () => {
		const onSelect = vi.fn();
		await render(RedeployButton, {
			onRedeploy: vi.fn(),
			offerForceBuild: true,
			restart: { pending: false, onSelect, unavailable: reason }
		});

		// Nothing to restart, so the trigger is named for the build choices only.
		const trigger = page.getByRole('button', { name: REDEPLOY_COPY.menuLabel });
		(trigger.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		const item = page.getByRole('menuitem', { name: RESTART_COPY.action });
		await expect.element(item).toHaveAttribute('aria-disabled', 'true');
		await expect.element(item).toHaveAccessibleDescription(reason);
		await userEvent.keyboard('{End}');
		await expect.element(item).toHaveFocus();
		await userEvent.keyboard('{Enter}');

		expect(onSelect).not.toHaveBeenCalled();
		await expect.element(item).toBeVisible();
	});

	it('opens no menu when that Restart would be all it holds, as in a closed class seat', async () => {
		await render(RedeployButton, {
			onRedeploy: vi.fn(),
			offerForceBuild: true,
			deployClosed: true,
			restart: { pending: false, onSelect: vi.fn(), unavailable: reason }
		});

		await expect.element(page.getByRole('button', { name: 'Redeploy' })).toBeDisabled();
		await expect.element(page.getByTestId('redeploy-menu-trigger')).not.toBeInTheDocument();
	});
});

describe('RedeployButton when deploys are closed', () => {
	it('drops the menu that only held ways to deploy, "Pilih commit" included', async () => {
		await render(RedeployButton, {
			onRedeploy: vi.fn(),
			offerForceBuild: true,
			onChooseCommit: vi.fn(),
			deployClosed: true
		});

		await expect.element(page.getByRole('button', { name: 'Redeploy' })).toBeDisabled();
		await expect
			.element(page.getByRole('button', { name: REDEPLOY_COPY.menuLabel }))
			.not.toBeInTheDocument();
	});
});
