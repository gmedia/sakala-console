import { describe, expect, it } from 'vitest';
import { baseProject } from '../../../../../tests/e2e/fixtures/project-detail';
import type { Project } from '../type';
import {
	deriveNextSteps,
	dismissalStorageKey,
	hiddenNextStepCount,
	MAX_NEXT_STEPS,
	readDismissedSteps,
	writeDismissedSteps,
	type DismissalStorage,
	type NextStepContext
} from './next-steps';

const laravel = {
	builder: 'railpack' as const,
	provider: 'php',
	framework: 'Laravel',
	package_manager: null
};
const inspection = {
	repository_url: null,
	commit_sha: null,
	dockerfile_found: false,
	env_example_found: true,
	compose_found: false,
	manifests: [],
	package_manager: null,
	inspected_at: null
};

/** Every rule quiet: auto-deploy on, a release command, one replica allowed. */
const quiet = (overrides: Partial<Project> = {}) =>
	({
		...baseProject,
		auto_deploy: true,
		release_command: null,
		replicas: 1,
		max_replicas: 1,
		...overrides
	}) as unknown as Project;

const context: NextStepContext = { variablesCount: 2, readOnly: false };
const ids = (project: Project, ctx = context, dismissed?: Set<string>) =>
	deriveNextSteps(project, ctx, dismissed).map((step) => step.id);

describe('next steps', () => {
	it('suggests nothing when nothing applies', () => {
		expect(ids(quiet())).toEqual([]);
	});

	it('asks for variables only when the repository has a .env.example and the project has none', () => {
		expect(ids(quiet({ inspection }), { ...context, variablesCount: 0 })).toEqual(['env-example']);
		expect(ids(quiet({ inspection }), { ...context, variablesCount: 2 })).toEqual([]);
		// Not read yet: no claim that the project has none.
		expect(ids(quiet({ inspection }), { ...context, variablesCount: null })).toEqual([]);
	});

	it('points at "Isi dari .env.example" once the file’s entries are known', () => {
		const withEntries = {
			...inspection,
			env_example: {
				file: '.env.example' as const,
				entries: [{ key: 'APP_NAME', example_value: 'Kopi' }],
				truncated: false
			}
		};
		const [step] = deriveNextSteps(quiet({ inspection: withEntries }), {
			...context,
			variablesCount: 0
		});
		expect(step.label).toBe('Isi dari .env.example');
		expect(step.action).toEqual({ target: 'variables', anchor: 'isi-dari-env-example' });
		const [older] = deriveNextSteps(quiet({ inspection }), { ...context, variablesCount: 0 });
		expect(older.label).toBe('Isi environment variable');
		expect(older.action).toEqual({ target: 'variables' });
	});

	it('suggests a release command for Laravel without one', () => {
		const [step] = deriveNextSteps(quiet({ stack: laravel }), context);
		expect(step).toEqual({
			id: 'release-command',
			label: 'Atur release command',
			action: { target: 'settings', anchor: 'releaseCommand' }
		});
		expect(ids(quiet({ stack: laravel, release_command: 'php artisan migrate --force' }))).toEqual(
			[]
		);
		expect(ids(quiet({ stack: { ...laravel, framework: 'next' } }))).toEqual([]);
	});

	it('suggests auto-deploy only where the GitHub App can send pushes', () => {
		expect(ids(quiet({ auto_deploy: false }))).toEqual(['auto-deploy']);
		expect(ids(quiet({ auto_deploy: false, repository_source: 'public_url' }))).toEqual([]);
	});

	it('mentions replicas only when the workspace allows more than one and the project runs one', () => {
		expect(ids(quiet({ max_replicas: 3 }))).toEqual(['replicas']);
		expect(ids(quiet({ max_replicas: 3, replicas: 2 }))).toEqual([]);
	});

	it('never suggests replicas for a static site served as files', () => {
		expect(ids(quiet({ max_replicas: 3, serving_mode: 'files' }))).toEqual([]);
		expect(ids(quiet({ max_replicas: 3, serving_mode: 'container' }))).toEqual(['replicas']);
	});

	it('labels every step in four words at most, as the panel card asks', () => {
		const everything = quiet({ inspection, stack: laravel, auto_deploy: false, max_replicas: 3 });
		const all = deriveNextSteps(everything, { ...context, variablesCount: 0 }, new Set(['x']));
		const replicas = deriveNextSteps(quiet({ max_replicas: 3 }), context);
		for (const step of [...all, ...replicas]) {
			expect(step.label.split(/\s+/).length, step.id).toBeLessThanOrEqual(4);
		}
	});

	it('counts the hidden steps that still apply, so they can be offered back', () => {
		const everything = quiet({ inspection, stack: laravel, auto_deploy: false, max_replicas: 3 });
		const ctx = { ...context, variablesCount: 0 };
		expect(hiddenNextStepCount(everything, ctx, new Set())).toBe(0);
		// A hidden step that no longer applies is not counted.
		expect(hiddenNextStepCount(quiet(), context, new Set(['auto-deploy']))).toBe(0);
		expect(hiddenNextStepCount(everything, ctx, new Set(['auto-deploy', 'replicas']))).toBe(2);
		expect(hiddenNextStepCount(everything, { ...ctx, readOnly: true }, new Set(['replicas']))).toBe(
			0
		);
	});

	it('never shows more than three, in priority order', () => {
		const everything = quiet({ inspection, stack: laravel, auto_deploy: false, max_replicas: 3 });
		const steps = ids(everything, { ...context, variablesCount: 0 });
		expect(steps).toHaveLength(MAX_NEXT_STEPS);
		expect(steps).toEqual(['env-example', 'release-command', 'auto-deploy']);
	});

	it('fills a hidden slot with the next suggestion', () => {
		const everything = quiet({ inspection, stack: laravel, auto_deploy: false, max_replicas: 3 });
		expect(ids(everything, { ...context, variablesCount: 0 }, new Set(['auto-deploy']))).toEqual([
			'env-example',
			'release-command',
			'replicas'
		]);
	});

	it('suggests nothing to a viewer or for a suspended project', () => {
		const project = quiet({ auto_deploy: false });
		expect(ids(project, { ...context, readOnly: true })).toEqual([]);
		expect(ids(quiet({ auto_deploy: false, status: 'suspended' }))).toEqual([]);
	});
});

describe('hidden suggestions in storage', () => {
	function memoryStorage(initial: Record<string, string> = {}): DismissalStorage {
		const values = new Map(Object.entries(initial));
		return {
			getItem: (key) => values.get(key) ?? null,
			setItem: (key, value) => void values.set(key, value)
		};
	}

	it('remembers per project', () => {
		const storage = memoryStorage();
		writeDismissedSteps(storage, 'p-1', new Set(['replicas']));
		expect(readDismissedSteps(storage, 'p-1')).toEqual(new Set(['replicas']));
		expect(readDismissedSteps(storage, 'p-2')).toEqual(new Set());
	});

	it('remembers per person, so a shared browser keeps each choice apart', () => {
		const storage = memoryStorage();
		writeDismissedSteps(storage, 'p-1', new Set(['replicas']), 7);
		expect(readDismissedSteps(storage, 'p-1', 7)).toEqual(new Set(['replicas']));
		expect(readDismissedSteps(storage, 'p-1', 8)).toEqual(new Set());
		expect(dismissalStorageKey('p-1', 7)).toBe('sakala.overview-dismissed-steps.7.p-1');
	});

	it('still reads a choice made before it was kept per person, until the person changes it', () => {
		const storage = memoryStorage({ [dismissalStorageKey('p-1')]: '["auto-deploy"]' });
		expect(readDismissedSteps(storage, 'p-1', 7)).toEqual(new Set(['auto-deploy']));
		// A restore writes an empty list, which wins over the old key from then on.
		writeDismissedSteps(storage, 'p-1', new Set(), 7);
		expect(readDismissedSteps(storage, 'p-1', 7)).toEqual(new Set());
	});

	it('forgets quietly when storage holds junk, refuses, or is missing', () => {
		expect(readDismissedSteps(memoryStorage({ [dismissalStorageKey('p')]: '{oops' }), 'p')).toEqual(
			new Set()
		);
		expect(
			readDismissedSteps(memoryStorage({ [dismissalStorageKey('p')]: '[1,"replicas"]' }), 'p')
		).toEqual(new Set(['replicas']));
		const refusing: DismissalStorage = {
			getItem: () => {
				throw new Error('denied');
			},
			setItem: () => {
				throw new Error('denied');
			}
		};
		expect(readDismissedSteps(refusing, 'p')).toEqual(new Set());
		expect(() => writeDismissedSteps(refusing, 'p', new Set(['x']))).not.toThrow();
		expect(readDismissedSteps(null, 'p')).toEqual(new Set());
	});
});
