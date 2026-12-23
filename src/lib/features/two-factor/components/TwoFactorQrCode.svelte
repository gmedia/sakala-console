<script lang="ts">
	import { TWO_FACTOR_COPY as COPY } from '../copy';
	import { QR_QUIET_ZONE, qrPath } from '$lib/utils/qr-path';

	type Props = {
		/** The `otpauth://` address. It holds the secret, so it is drawn here and sent nowhere. */
		uri: string;
	};

	let { uri }: Props = $props();

	const drawn = $derived(draw(uri));

	// The encoder loads with the first code, so the settings page does not carry it.
	async function draw(content: string) {
		const { encode } = await import('uqr');
		return qrPath(encode(content, { ecc: 'M', border: QR_QUIET_ZONE }));
	}
</script>

{#await drawn}
	<div class="skeleton size-48" aria-hidden="true"></div>
{:then qr}
	<svg
		viewBox="0 0 {qr.size} {qr.size}"
		class="size-48 max-w-full rounded-control border border-border bg-white text-foreground"
		role="img"
		aria-label={COPY.qrLabel}
		shape-rendering="crispEdges"
		data-testid="two-factor-qr"
	>
		<path d={qr.d} fill="currentColor" />
	</svg>
{:catch}
	<p class="text-sm text-error-dark" role="alert">{COPY.qrFailed}</p>
{/await}
