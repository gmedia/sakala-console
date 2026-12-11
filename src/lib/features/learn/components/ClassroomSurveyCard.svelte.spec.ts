import { page, userEvent } from 'vitest/browser';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { answerClassroomSurvey, parseClassroomSurvey } from '$lib/api/resources/classroom-pilot';
import QueryTestHost from '$lib/testing/QueryTestHost.svelte';
import { errorFromLearnFixture, getLearnFixture } from '$lib/testing/learn-fixtures';
import ClassroomSurveyCard from './ClassroomSurveyCard.svelte';

vi.mock('$lib/config/public', () => ({
	publicConfig: { apiUrl: 'http://api.test', appUrl: 'http://app.test' }
}));
vi.mock('$lib/api/resources/classroom-pilot', async (importOriginal) => ({
	...(await importOriginal<typeof import('$lib/api/resources/classroom-pilot')>()),
	answerClassroomSurvey: vi.fn()
}));

const survey = (name: string) => parseClassroomSurvey(getLearnFixture(name).body);
const open = (name: string) =>
	render(QueryTestHost, {
		props: {
			component: ClassroomSurveyCard,
			props: { classroomId: 'kelas-1', survey: survey(name) }
		}
	});

// Braces: a function returned from beforeEach runs as a cleanup hook, and mockReset returns the mock.
beforeEach(() => {
	vi.mocked(answerClassroomSurvey).mockReset();
});

describe('ClassroomSurveyCard', () => {
	it('asks for both answers before sending', async () => {
		open('survey-open');
		await page.getByRole('button', { name: 'Kirim jawaban' }).click();
		await expect
			.element(page.getByRole('group', { name: /Mau memakai Sakala Learn lagi/ }))
			.toHaveTextContent('Pilih salah satu jawaban.');
		expect(answerClassroomSurvey).not.toHaveBeenCalled();
		await expect.element(page.getByRole('radio', { name: 'Ya', exact: true })).toHaveFocus();
	});

	it('sends the three answers, an empty suggestion as none', async () => {
		vi.mocked(answerClassroomSurvey).mockResolvedValue(survey('survey-put'));
		open('survey-open');
		await page.getByRole('radio', { name: 'Mungkin' }).click();
		await page.getByRole('radio', { name: 'Lebih sedikit' }).click();
		await userEvent.fill(page.getByLabelText('Saran'), '   ');
		await page.getByRole('button', { name: 'Kirim jawaban' }).click();
		expect(answerClassroomSurvey).toHaveBeenCalledWith('kelas-1', {
			reuse: 'maybe',
			technical_questions: 'fewer',
			suggestion: null
		});
	});

	it('fills in an earlier answer, which can be changed', async () => {
		open('survey-answered');
		await expect.element(page.getByRole('radio', { name: 'Mungkin' })).toBeChecked();
		await expect.element(page.getByRole('radio', { name: 'Lebih sedikit' })).toBeChecked();
		await expect
			.element(page.getByLabelText('Saran'))
			.toHaveValue('Template Laravel perlu contoh .env yang lebih lengkap.');
		await expect.element(page.getByRole('button', { name: 'Simpan jawaban' })).toBeVisible();
		await expect.element(page.getByTestId('classroom-survey')).toHaveTextContent(/^.*Dijawab /);
	});

	it('says why an answer was refused', async () => {
		vi.mocked(answerClassroomSurvey).mockRejectedValue(
			errorFromLearnFixture('survey-put-not-eligible')
		);
		open('survey-open');
		await page.getByRole('radio', { name: 'Ya', exact: true }).click();
		await page.getByRole('radio', { name: 'Sama' }).click();
		await page.getByRole('button', { name: 'Kirim jawaban' }).click();
		await expect
			.element(page.getByTestId('survey-error'))
			.toHaveTextContent('Survei ini untuk pengajar yang mengajar kelas sebelum kelas selesai.');
	});
});
