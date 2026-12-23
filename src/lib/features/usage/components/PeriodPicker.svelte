<script lang="ts">
	import { RadioGroup } from 'bits-ui';
	import { USAGE_COPY } from '../copy';
	import type { UsagePeriod } from '../periods';

	type Props = {
		periods: readonly UsagePeriod[];
		period: UsagePeriod;
		onPeriod: (period: UsagePeriod) => void;
	};

	let { periods, period, onPeriod }: Props = $props();

	function select(value: string) {
		const next = periods.find((days) => String(days) === value);
		if (next !== undefined) onPeriod(next);
	}
</script>

<RadioGroup.Root
	value={String(period)}
	onValueChange={select}
	orientation="horizontal"
	aria-label={USAGE_COPY.history.period}
	class="flex w-full rounded-control border border-border-strong bg-surface p-0.5 sm:w-auto"
>
	{#each periods as option (option)}
		<RadioGroup.Item
			value={String(option)}
			class="min-h-control-lg flex-1 rounded-control px-1 text-sm font-medium whitespace-nowrap text-muted transition-colors hover:text-foreground data-[state=checked]:bg-primary data-[state=checked]:text-white sm:min-h-control-sm sm:px-3"
		>
			{option} hari
		</RadioGroup.Item>
	{/each}
</RadioGroup.Root>
