import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import type { Connect, Plugin } from 'vite';
import { NO_REFERRER_POLICY, sendsNoReferrer } from './src/lib/config/no-referrer.ts';

/**
 * The Referrer-Policy the image's Caddy sends for pages whose address is a credential
 * (docker/Caddyfile), also in `vite dev` and `vite preview`, so the end-to-end tests of that header
 * run against the build.
 */
function noReferrerPolicy(): Plugin {
	const middleware: Connect.NextHandleFunction = (request, response, next) => {
		const pathname = (request.url ?? '').split('?')[0];
		if (sendsNoReferrer(pathname)) {
			response.setHeader('Referrer-Policy', NO_REFERRER_POLICY);
		}
		next();
	};
	return {
		name: 'sakala-no-referrer-policy',
		configureServer: (server) => void server.middlewares.use(middleware),
		configurePreviewServer: (server) => void server.middlewares.use(middleware)
	};
}

export default defineConfig({
	plugins: [
		noReferrerPolicy(),
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter({
				pages: 'build',
				assets: 'build',
				fallback: 'index.html',
				precompress: false,
				strict: true
			}),
			// An open tab checks /_app/version.json this often, so a deploy is noticed before the old
			// build asks for chunks that are gone (src/lib/features/app-version/use-app-version.svelte.ts).
			version: { pollInterval: 120_000 }
		})
	],
	optimizeDeps: {
		// Found late otherwise (uqr is imported only when the QR dialog opens), and Vite's reload
		// halfway through a browser test run makes vitest fail or hang on a cold cache, as in CI.
		// tldts is imported only by the custom domain section (ADR-024).
		include: ['uqr', 'dotenv', 'tldts']
	},
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
