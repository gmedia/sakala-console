<script lang="ts">
	import { toast } from 'svelte-sonner';
	import type { ClassroomSurvey, ClassroomSurveyAnswer } from '$lib/api/resources/classroom-pilot';
	import Button from '$lib/components/ui/Button.svelte';
	import {
		SURVEY_COPY,
		SURVEY_REUSE_OPTIONS,
		SURVEY_SUGGESTION_MAX,
		SURVEY_TREND_OPTIONS,
		surveyErrorMessage,
		validateSurvey,
		type SurveyErrors
	} from '../lifecycle';
	import { createAnswerSurveyMutation } from '../mutations';

	/**
	 * The three questions for a teacher once the class ended (design §13): use it again, technical
	 * questions compared with the last class, and a suggestion. An earlier answer fills the form and
	 * can be changed. Offered only when the survey is open and the teacher taught the class.
	 */
	type Props = { classroomId: string; survey: ClassroomSurvey };

	let { classroomId, survey }: Props = $props();

	const mutation = createAnswerSurveyMutation();
	// The form starts from the saved answer; a newer answer saved here replaces it.
	let reuse = $state('');
	let trend = $state('');
	let suggestion = $state('');
	let errors = $state<SurveyErrors>({});
	let formError = $state<string | null>(null);
	let loadedFrom = $state<string | null>(null);

	$effect.pre(() => {
		const key = `${survey.classroom_id}:${survey.updated_at ?? ''}`;
		if (key === loadedFrom) return;
		loadedFrom = key;
		reuse = survey.reuse ?? '';
		trend = survey.technical_questions ?? '';
		suggestion = survey.suggestion ?? '';
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		formError = null;
		errors = validateSurvey({ reuse, technical_questions: trend, suggestion });
		const first = errors.reuse
			? 'survey-reuse-yes'
			: errors.technical_questions
				? 'survey-trend-fewer'
				: errors.suggestion
					? 'survey-suggestion'
					: null;
		if (first) {
			document.getElementById(first)?.focus();
			return;
		}
		const answer: ClassroomSurveyAnswer = {
			reuse: reuse as ClassroomSurveyAnswer['reuse'],
			technical_questions: trend as ClassroomSurveyAnswer['technical_questions'],
			suggestion: suggestion.trim() || null
		};
		try {
			await mutation.mutateAsync({ classroomId, answer });
			toast.success(SURVEY_COPY.sent);
		} catch (error) {
			formError = surveyErrorMessage(error);
		}
	}
</script>

<section
	id="survei"
	class="surface-card flex min-w-0 scroll-mt-4 flex-col gap-4 p-4 sm:p-6"
	aria-labelledby="classroom-survey-title"
	data-testid="classroom-survey"
>
	<div class="flex flex-col gap-1">
		<h2 id="classroom-survey-title" class="text-base font-semibold text-foreground">
			{SURVEY_COPY.title}
		</h2>
		<p class="text-sm text-foreground">
			{survey.answered && survey.answered_at
				? SURVEY_COPY.answeredOn(survey.answered_at)
				: SURVEY_COPY.description}
		</p>
	</div>

	<form class="flex flex-col gap-5" novalidate onsubmit={submit}>
		<fieldset
			class="flex flex-col gap-2"
			aria-describedby={errors.reuse ? 'survey-reuse-error' : undefined}
		>
			<legend class="mb-1 text-sm font-medium text-foreground">{SURVEY_COPY.reuse}</legend>
			<div class="flex flex-wrap gap-x-5 gap-y-1">
				{#each SURVEY_REUSE_OPTIONS as option (option.value)}
					<label class="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:min-h-8">
						<input
							id={`survey-reuse-${option.value}`}
							type="radio"
							name="survey-reuse"
							value={option.value}
							bind:group={reuse}
							class="size-4 cursor-pointer accent-primary"
							onchange={() => (errors = { ...errors, reuse: undefined })}
						/>
						{option.label}
					</label>
				{/each}
			</div>
			{#if errors.reuse}
				<p id="survey-reuse-error" class="text-xs text-error-base">{errors.reuse}</p>
			{/if}
		</fieldset>

		<fieldset
			class="flex flex-col gap-2"
			aria-describedby={errors.technical_questions ? 'survey-trend-error' : undefined}
		>
			<legend class="mb-1 text-sm font-medium text-foreground">{SURVEY_COPY.trend}</legend>
			<div class="flex flex-wrap gap-x-5 gap-y-1">
				{#each SURVEY_TREND_OPTIONS as option (option.value)}
					<label class="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:min-h-8">
						<input
							id={`survey-trend-${option.value}`}
							type="radio"
							name="survey-trend"
							value={option.value}
							bind:group={trend}
							class="size-4 cursor-pointer accent-primary"
							onchange={() => (errors = { ...errors, technical_questions: undefined })}
						/>
						{option.label}
					</label>
				{/each}
			</div>
			{#if errors.technical_questions}
				<p id="survey-trend-error" class="text-xs text-error-base">
					{errors.technical_questions}
				</p>
			{/if}
		</fieldset>

		<div class="space-y-1.5">
			<label for="survey-suggestion" class="block text-sm font-medium text-foreground">
				{SURVEY_COPY.suggestion}
			</label>
			<textarea
				id="survey-suggestion"
				bind:value={suggestion}
				rows="3"
				maxlength={SURVEY_SUGGESTION_MAX}
				aria-invalid={errors.suggestion ? 'true' : undefined}
				aria-describedby={errors.suggestion ? 'survey-suggestion-error' : 'survey-suggestion-hint'}
				class="control-input min-h-24 py-2"
				oninput={() => (errors = { ...errors, suggestion: undefined })}></textarea>
			{#if errors.suggestion}
				<p id="survey-suggestion-error" class="text-xs text-error-base">{errors.suggestion}</p>
			{:else}
				<p id="survey-suggestion-hint" class="text-xs text-foreground/70">
					{SURVEY_COPY.suggestionHint}
				</p>
			{/if}
		</div>

		{#if formError}
			<p
				role="alert"
				class="rounded-control border border-error/20 bg-error/10 px-3 py-2 text-sm text-foreground"
				data-testid="survey-error"
			>
				{formError}
			</p>
		{/if}

		<div>
			<Button type="submit" disabled={mutation.isPending} data-testid="survey-submit">
				{mutation.isPending
					? SURVEY_COPY.busy
					: survey.answered
						? SURVEY_COPY.update
						: SURVEY_COPY.send}
			</Button>
		</div>
	</form>
</section>
