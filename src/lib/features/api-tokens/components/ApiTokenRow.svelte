<script lang="ts">
	import type { ApiToken } from '$lib/api/resources/api-tokens';
	import { RotateCredentialIcon } from '$lib/components/icons';
	import Badge from '$lib/components/ui/Badge.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import { settingsHref } from '$lib/features/settings/tabs';
	import { formatShortDateTime } from '$lib/utils/date';
	import { API_TOKEN_COPY as COPY, SCOPE_LABELS } from '../copy';
	import {
		canRegenerate,
		inactiveNote,
		isPaused,
		lastUsedText,
		orderScopes,
		tokenBadge,
		type ApiTokenSettings
	} from '../presentation';

	type Props = {
		token: ApiToken;
		settings: ApiTokenSettings | null;
		workspaceName: string;
		now: number;
		/** The ID of what must be finished before a new plaintext may show, if anything. */
		busyWithId?: string;
		onRegenerate: (token: ApiToken, trigger: HTMLElement | null) => void;
		onRevoke: (token: ApiToken, trigger: HTMLElement | null) => void;
	};

	let { token, settings, workspaceName, now, busyWithId, onRegenerate, onRevoke }: Props = $props();

	/** Between two scopes; the mark of an inactive scope stays on its line with a no-break space. */
	const SCOPE_SEPARATOR = ', ';

	let regenerateButton = $state<HTMLElement | null>(null);
	let revokeButton = $state<HTMLElement | null>(null);

	const badge = $derived(tokenBadge(token, now));
	const note = $derived(inactiveNote(token));
	const scopes = $derived(orderScopes(settings, token.scopes));
	const headingId = $derived(`api-token-${token.id}`);
</script>

<li
	class="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
	aria-labelledby={headingId}
	data-testid="api-token-row"
>
	<div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
		<div class="flex min-w-0 flex-wrap items-center gap-2">
			<h3
				id={headingId}
				tabindex="-1"
				class="font-sans text-sm font-semibold wrap-anywhere text-foreground focus:outline-none"
			>
				{token.name}
			</h3>
			<Badge tone={badge.tone}>{badge.label}</Badge>
		</div>
		<div class="flex flex-wrap gap-2">
			{#if canRegenerate(token)}
				<Button
					variant="secondary"
					size="sm"
					disabled={busyWithId !== undefined}
					aria-describedby={busyWithId}
					bind:ref={regenerateButton}
					aria-label={COPY.regenerateLabel(token.name)}
					onclick={() => onRegenerate(token, regenerateButton)}
				>
					<RotateCredentialIcon size={16} aria-hidden="true" />
					{COPY.regenerate}
				</Button>
			{/if}
			<Button
				variant="ghost"
				size="sm"
				class="text-error-dark hover:text-error-dark"
				bind:ref={revokeButton}
				aria-label={COPY.revokeLabel(token.name)}
				onclick={() => onRevoke(token, revokeButton)}
			>
				{COPY.revoke}
			</Button>
		</div>
	</div>

	<dl class="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[9rem_minmax(0,1fr)]">
		<dt class="text-xs font-medium text-muted sm:text-sm">{COPY.columns.workspace}</dt>
		<dd class="min-w-0 wrap-break-word text-foreground">
			{workspaceName}
			{#if isPaused(token, now)}
				<p class="mt-1 text-xs text-warning-dark" data-testid="api-token-paused">
					{COPY.pausedNote(workspaceName)}
				</p>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved, plus a query -->
				<a
					href={settingsHref('account')}
					class="inline-flex min-h-6 items-center text-xs font-medium text-primary-dark underline underline-offset-2"
				>
					{COPY.pausedAction}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/if}
		</dd>

		<dt class="text-xs font-medium text-muted sm:text-sm">{COPY.columns.scopes}</dt>
		<dd class="min-w-0 text-foreground">
			<!-- Inline, so the separators are real text: copied or read, it says "a, b, c". The
			     separator is an expression, because Svelte drops whitespace at the end of a block. -->
			<ul class="inline">
				{#each scopes as scope, index (scope)}
					{@const inactive = token.inactive_scopes.includes(scope)}
					{@const label = inactive
						? `${SCOPE_LABELS[scope]}\u00a0(${COPY.inactiveMark})`
						: SCOPE_LABELS[scope]}
					<li class={inactive ? 'inline text-muted' : 'inline'}>
						{label}{index < scopes.length - 1 ? SCOPE_SEPARATOR : ''}
					</li>
				{/each}
			</ul>
			{#if note}
				<p class="mt-1 text-xs text-warning-dark" data-testid="api-token-inactive-note">
					{note.sentence}
				</p>
			{/if}
		</dd>

		<dt class="text-xs font-medium text-muted sm:text-sm">{COPY.columns.lastUsed}</dt>
		<dd class="min-w-0 text-foreground" data-testid="api-token-last-used">
			<span class="wrap-break-word">{lastUsedText(token, now)}</span>
			{#if token.last_used_at && token.last_used_user_agent}
				<span class="block font-mono text-xs wrap-anywhere text-foreground/70"
					>{token.last_used_user_agent}</span
				>
			{/if}
		</dd>

		<dt class="text-xs font-medium text-muted sm:text-sm">{COPY.columns.expires}</dt>
		<dd class="min-w-0 text-foreground">
			{token.expires_at ? formatShortDateTime(token.expires_at, new Date(now)) : COPY.noExpiry}
		</dd>
	</dl>
</li>
