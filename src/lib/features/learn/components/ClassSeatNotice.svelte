<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { SeatClassroom } from '$lib/api/resources/workspaces';
	import { ClassroomIcon } from '$lib/components/icons';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import { MOVE_COPY, deriveSeatNotice } from '../lifecycle';

	/**
	 * What the owner of a class seat must know before the seat goes (design §8): the class ended,
	 * they were taken out, or the class ends within a week, and when the seat and its projects are
	 * deleted. One action at most: on a project's page, moving that project.
	 */
	type Props = {
		classroom: SeatClassroom | null;
		/** The move button of the project the page shows; without it, how to move is explained. */
		action?: Snippet;
		headingLevel?: 2 | 3;
	};

	let { classroom, action, headingLevel = 2 }: Props = $props();

	const notice = $derived(deriveSeatNotice(classroom));
</script>

{#if notice}
	<!-- Muted grey falls under 4.5:1 on the tint, so every line keeps the text colour. -->
	<section
		aria-labelledby="class-seat-notice-title"
		class="flex flex-col gap-3 rounded-control border px-4 py-3 md:flex-row md:items-start md:justify-between {notice.tone ===
		'warning'
			? 'border-warning/30 bg-warning/10'
			: 'border-info/30 bg-info/5'}"
		data-testid="class-seat-notice"
		data-kind={notice.kind}
	>
		<div class="flex min-w-0 items-start gap-2">
			<ClassroomIcon
				size={20}
				class="mt-0.5 shrink-0 {notice.tone === 'warning' ? 'text-warning-dark' : 'text-info'}"
				aria-hidden="true"
			/>
			<div class="min-w-0 space-y-1 text-sm text-foreground">
				<svelte:element
					this={`h${headingLevel}`}
					id="class-seat-notice-title"
					class="font-sans text-sm font-semibold text-foreground"
				>
					{notice.title}
				</svelte:element>
				<p>{notice.body}</p>
				{#if !action}
					<LearnMore topic={MOVE_COPY.howTopic} label={MOVE_COPY.howLabel}>
						<p>{MOVE_COPY.how}</p>
					</LearnMore>
				{/if}
			</div>
		</div>
		{#if action}
			<div class="shrink-0 max-md:w-full">{@render action()}</div>
		{/if}
	</section>
{/if}
