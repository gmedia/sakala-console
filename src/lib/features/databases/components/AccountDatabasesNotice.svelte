<script lang="ts">
	import { EXPORT_COPY as COPY } from '../exports';
	import { isOnNode } from '../presentation';
	import { createDatabasesQuery } from '../queries';
	import { databaseHref, databasesHref } from '../routes';

	/** In the delete-account dialog: the personal databases whose contents go with the account. */
	type Props = { workspaceId: string };

	let { workspaceId }: Props = $props();

	const databasesQuery = createDatabasesQuery(() => workspaceId);
	const databases = $derived((databasesQuery.data ?? []).filter(isOnNode));

	const linkClass =
		'inline-flex min-h-6 items-center font-medium wrap-anywhere text-primary-dark underline underline-offset-2';
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- resolved by the href helpers -->
{#if databases.length > 0}
	<div class="mt-3 text-sm text-foreground" data-testid="account-databases">
		<p>{COPY.account}</p>
		<ul class="mt-1 list-outside list-disc pl-5">
			{#each databases as database (database.id)}
				<li>
					<a href={databaseHref(workspaceId, database.id)} class={linkClass}>{database.name}</a>
				</li>
			{/each}
		</ul>
	</div>
{:else if databasesQuery.isError}
	<p class="mt-3 text-sm text-foreground" data-testid="account-databases-failed">
		{COPY.accountFailed}
		<a href={databasesHref()} class={linkClass}>{COPY.accountAll}</a>.
	</p>
{/if}
<!-- eslint-enable svelte/no-navigation-without-resolve -->
