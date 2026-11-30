<script lang="ts">
	import type { ClassroomStaffRole } from '$lib/api/resources/classroom-roster';
	import { cn } from '$lib/utils/cn';
	import { STAFF_ROLES } from '../roster';

	type Props = {
		name: string;
		value: ClassroomStaffRole;
		/** Roles that cannot be chosen, each with the reason shown under it. */
		disabled?: Partial<Record<ClassroomStaffRole, string>>;
	};

	let { name, value = $bindable(), disabled = {} }: Props = $props();
</script>

<fieldset class="flex flex-col gap-2">
	<legend class="mb-1 text-sm font-medium text-foreground">Peran di kelas</legend>
	{#each STAFF_ROLES as role (role.value)}
		{@const reason = disabled[role.value]}
		<label
			class={cn(
				'flex gap-3 rounded-control border p-3 transition-colors',
				value === role.value ? 'border-primary bg-primary-50' : 'border-border',
				reason ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-background-soft'
			)}
		>
			<input
				type="radio"
				{name}
				value={role.value}
				bind:group={value}
				disabled={Boolean(reason)}
				class="mt-0.5 size-4 shrink-0 accent-primary"
			/>
			<span class="flex min-w-0 flex-col gap-0.5">
				<span class="text-sm font-medium text-foreground">{role.label}</span>
				<span class="text-sm text-muted">{reason ?? role.description}</span>
			</span>
		</label>
	{/each}
</fieldset>
