import { goto } from '$app/navigation';
import { resolveRoute } from '$app/paths';
import { toast } from 'svelte-sonner';
import { ApiError, getErrorMessage } from '$lib/api/errors';
import {
	createRedeployMutation,
	createUpdateProjectMutation
} from '$lib/features/projects/mutations';
import { getProjectDetailContext } from '$lib/features/projects/detail/projectDetailState.svelte';
import { executeRedeployFlow } from '$lib/features/projects/detail/redeploy';
import type { Project } from '$lib/features/projects/type';
import {
	DEPLOY_COMMIT_COPY,
	getCommitFieldError,
	getDeployCommitErrorMessage,
	normalizeCommitSha,
	shortSha,
	validateCommitSha
} from './deploy-commit';

/** Typed into the Redeploy menu's dialog, or the commit of a history row. */
export type DeployCommitTarget =
	{ kind: 'enter' } | { kind: 'deployment'; sequence: number; sha: string; message: string };

/**
 * "Deploy commit tertentu": the dialog's state and its one request. Like Redeploy it saves a settings
 * draft first; like rollback it keeps one key per opened dialog, so a retry after a lost answer
 * returns the same deployment instead of starting a second one.
 */
export function useDeployCommit(project: () => Pick<Project, 'id' | 'branch'>) {
	const detailState = getProjectDetailContext();
	const redeploy = createRedeployMutation();
	const updateProject = createUpdateProjectMutation();

	let target = $state<DeployCommitTarget | null>(null);
	let value = $state('');
	let fieldError = $state('');
	let errorMessage = $state('');
	let idempotencyKey = '';
	// `isPending` updates a tick after mutate(), which is too late for a double click.
	let submitting = false;

	const isPending = $derived(redeploy.isPending || updateProject.isPending);

	function newKey() {
		idempotencyKey = crypto.randomUUID();
	}

	function open(next: DeployCommitTarget) {
		target = next;
		value = '';
		fieldError = '';
		errorMessage = '';
		newKey();
	}

	function close() {
		if (submitting) return;
		target = null;
	}

	function setValue(next: string) {
		value = next;
		fieldError = '';
	}

	async function confirm() {
		const current = target;
		if (!current || submitting) return;

		const sha = current.kind === 'deployment' ? current.sha : normalizeCommitSha(value);
		if (current.kind === 'enter') {
			const invalid = validateCommitSha(sha);
			if (invalid) {
				fieldError = invalid;
				return;
			}
		}

		submitting = true;
		fieldError = '';
		errorMessage = '';
		const { id, branch } = project();

		try {
			await executeRedeployFlow({
				project: { id, branch },
				detailState,
				commitSha: sha,
				idempotencyKey,
				updateProject: (payload) => updateProject.mutateAsync(payload),
				triggerRedeploy: (payload) => {
					redeploy.mutate(payload, {
						onSuccess: (deployment) => {
							target = null;
							toast.success(
								DEPLOY_COMMIT_COPY.started(
									deployment.sequence,
									shortSha(deployment.commit_sha ?? sha)
								)
							);
							void goto(
								resolveRoute('/(app)/projects/[id]/deployments/[deploymentId]', {
									id,
									deploymentId: deployment.id
								})
							);
						},
						onError: (error) => {
							const onField = getCommitFieldError(error);
							// A typed SHA is fixed on its field; a row's commit has no field to fix.
							if (onField && current.kind === 'enter') fieldError = onField;
							else errorMessage = onField ?? getDeployCommitErrorMessage(error);
							// A refusal created nothing; only an answer that never came keeps its key.
							if (error instanceof ApiError) newKey();
						},
						onSettled: () => {
							submitting = false;
						}
					});
				}
			});
		} catch (error) {
			errorMessage = getErrorMessage(error, DEPLOY_COMMIT_COPY.draftNotSaved);
			submitting = false;
		}
	}

	return {
		open,
		close,
		confirm,
		setValue,
		get target() {
			return target;
		},
		get value() {
			return value;
		},
		get fieldError() {
			return fieldError;
		},
		get errorMessage() {
			return errorMessage;
		},
		get isPending() {
			return isPending;
		}
	};
}
