import { page } from 'vitest/browser';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import {
	parseAssignment,
	parseAssignmentProgress,
	parseParticipantAssignments
} from '$lib/api/resources/assignments';
import { getLearnFixture } from '$lib/testing/learn-fixtures';
import ParticipantAssignmentSteps from './ParticipantAssignmentSteps.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));

const assignment = parseAssignment(getLearnFixture('assignment-show').body);
const withoutTemplate = parseParticipantAssignments(getLearnFixture('me-assignments').body)[1]
	.assignment;
const progress = (name: string) => parseAssignmentProgress(getLearnFixture(name).body);
const projects = [
	{ id: 'p-1', name: 'Profil Dewi' },
	{ id: 'p-2', name: 'API Buku Dewi' }
];
const BEFORE_DUE = Date.parse('2026-12-04T03:00:00Z');
const AFTER_DUE = Date.parse('2026-12-09T03:00:00Z');

function props(overrides: Record<string, unknown> = {}) {
	return {
		assignment,
		progress: progress('submission-not-started'),
		projects,
		onNewProject: vi.fn(),
		onLink: vi.fn(),
		onSubmit: vi.fn(),
		now: BEFORE_DUE,
		...overrides
	};
}

const step = (id: string) => page.getByTestId(`step-${id}`);

describe('ParticipantAssignmentSteps', () => {
	it('numbers four steps with the template first, and opens GitHub in a new tab', async () => {
		render(ParticipantAssignmentSteps, props());
		await expect.element(step('template')).toHaveAttribute('aria-current', 'step');
		await expect
			.element(page.getByRole('link', { name: /Buka template di GitHub/ }))
			.toHaveAttribute('href', 'https://github.com/gmedia/sakala-examples/generate');
		await expect.element(step('submit').getByRole('button', { name: 'Kumpulkan' })).toBeDisabled();
		await expect.element(step('submit')).toHaveTextContent('Tautkan proyek dulu.');
	});

	it('has no template step without a template', async () => {
		render(ParticipantAssignmentSteps, props({ assignment: withoutTemplate }));
		await expect.element(step('project')).toHaveAttribute('aria-current', 'step');
		await expect.element(step('template')).not.toBeInTheDocument();
	});

	it('links a chosen project, and offers a new one through the wizard', async () => {
		const onLink = vi.fn();
		const onNewProject = vi.fn();
		render(ParticipantAssignmentSteps, props({ onLink, onNewProject }));
		await page.getByLabelText('Proyek di ruang kelas').selectOptions('API Buku Dewi');
		await page.getByRole('button', { name: 'Tautkan' }).click();
		expect(onLink).toHaveBeenCalledWith('p-2');
		await page.getByRole('button', { name: 'Buat proyek baru' }).click();
		expect(onNewProject).toHaveBeenCalled();
	});

	it('keeps Kumpulkan open while the check fails, with one sentence', async () => {
		const onSubmit = vi.fn();
		render(
			ParticipantAssignmentSteps,
			props({ progress: progress('submission-unhealthy'), onSubmit })
		);
		await expect.element(step('deploy')).toHaveTextContent('Menjawab 500 di /health');
		await expect.element(page.getByTestId('submit-note')).toHaveTextContent('Cek terakhir gagal');
		await page.getByRole('button', { name: 'Kumpulkan' }).click();
		expect(onSubmit).toHaveBeenCalled();
	});

	it('shows the submitted commit and time, and Terlambat after a late submission', async () => {
		render(
			ParticipantAssignmentSteps,
			props({ progress: progress('submission-late'), now: AFTER_DUE })
		);
		await expect.element(step('submit')).toHaveAttribute('data-state', 'done');
		await expect.element(page.getByTestId('submitted-info')).toHaveTextContent('commit c7d8e9f');
		await expect.element(page.getByTestId('submitted-info')).toHaveTextContent('Terlambat');
		await expect.element(page.getByRole('button', { name: 'Kumpulkan lagi' })).toBeEnabled();
	});

	it('closes Kumpulkan past a due date that takes no late work, and says why', async () => {
		render(
			ParticipantAssignmentSteps,
			props({
				assignment: { ...assignment, allows_late: false },
				progress: progress('submission-healthy'),
				now: AFTER_DUE
			})
		);
		await expect.element(page.getByRole('button', { name: 'Kumpulkan' })).toBeDisabled();
		await expect
			.element(page.getByTestId('submit-note'))
			.toHaveTextContent('pengajar tidak menerima pengumpulan terlambat');
	});

	it('warns that changing the project clears a submission', async () => {
		render(ParticipantAssignmentSteps, props({ progress: progress('submission-submit') }));
		await page.getByRole('button', { name: 'Ganti proyek' }).click();
		await expect
			.element(page.getByTestId('change-clears-submission'))
			.toHaveTextContent('mengosongkan pengumpulan');
	});

	it('closes linking and submitting in a class that ended, with one sentence', async () => {
		render(ParticipantAssignmentSteps, props({ ended: true }));
		await expect.element(page.getByRole('button', { name: 'Tautkan' })).toBeDisabled();
		await expect.element(page.getByRole('button', { name: 'Buat proyek baru' })).toBeDisabled();
		await expect
			.element(page.getByTestId('link-closed-note'))
			.toHaveTextContent('Kelas ini sudah selesai');
		await expect.element(page.getByRole('button', { name: 'Kumpulkan' })).toBeDisabled();
		await expect
			.element(page.getByTestId('submit-note'))
			.toHaveTextContent('tidak bisa ditautkan atau dikumpulkan lagi');
	});

	it('shows refusals from the API next to their step', async () => {
		render(
			ParticipantAssignmentSteps,
			props({ linkError: 'Proyek ini sudah ditautkan.', submitError: 'Tenggat lewat.' })
		);
		await expect.element(page.getByTestId('link-error')).toHaveTextContent('sudah ditautkan');
		await expect.element(page.getByTestId('submit-error')).toHaveTextContent('Tenggat lewat');
	});
});
