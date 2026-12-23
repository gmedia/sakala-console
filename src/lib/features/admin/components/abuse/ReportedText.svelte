<script lang="ts">
	import { cn } from '$lib/utils/cn';
	import { showHiddenCharacters } from '../../abuse';

	type Props = { text: string; mono?: boolean; class?: string; testid?: string };
	let { text, mono = false, class: className = '', testid }: Props = $props();
</script>

<!-- What a reporter, a detector, or an appellant wrote: hostile input, so always plain text. It never
     becomes HTML or a link, keeps its line breaks, and its direction stays inside this box. -->
<p
	class={cn(
		'text-sm wrap-anywhere whitespace-pre-wrap text-foreground',
		mono && 'font-mono',
		className
	)}
	data-testid={testid}
>
	<bdi>{showHiddenCharacters(text)}</bdi>
</p>
