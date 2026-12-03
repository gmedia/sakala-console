import { getReuseRowLabel } from '$lib/features/deployments/image-reuse-presentation';
import type {
	Deployment,
	RedeployOptions,
	TriggerRedeployPayload,
	UpdateProjectPayload
} from '../type';

export interface ExecuteRedeployParams extends RedeployOptions {
	/** One per confirmation, so a retry after a lost answer returns the same deployment. */
	idempotencyKey?: string;
	project: { id: string; branch?: string | null };
	detailState?: {
		draftName?: string | null;
		draftBranch?: string | null;
		isDirty?: boolean;
		basicsDirty?: boolean;
		configPayload?: () => UpdateProjectPayload;
		resetDraft: () => void;
	} | null;
	updateProject: (payload: { id: string; data: UpdateProjectPayload }) => Promise<unknown>;
	triggerRedeploy: (
		payload: { projectId: string } & TriggerRedeployPayload
	) => void | Promise<unknown>;
}

export async function executeRedeployFlow({
	project,
	detailState,
	updateProject,
	triggerRedeploy,
	forceBuild = false,
	commitSha,
	idempotencyKey
}: ExecuteRedeployParams): Promise<void> {
	const activeBranch = detailState?.draftBranch || project.branch || 'main';

	// Throws before anything is sent when a build field is invalid, and redeploy does not run.
	const configPayload = detailState?.configPayload?.() ?? {};
	const hasConfigChange = Object.keys(configPayload).length > 0;

	if (
		detailState?.isDirty &&
		(detailState.draftName || detailState.draftBranch || hasConfigChange)
	) {
		await updateProject({
			id: project.id,
			data: {
				// A configuration-only draft must not resend the name and branch it did not change.
				...(detailState.basicsDirty !== false && {
					name: detailState.draftName || undefined,
					branch: detailState.draftBranch || undefined
				}),
				...configPayload
			}
		});
		detailState.resetDraft();
	}

	triggerRedeploy({
		projectId: project.id,
		branch: activeBranch,
		idempotencyKey:
			idempotencyKey ??
			(typeof crypto !== 'undefined' && crypto.randomUUID
				? crypto.randomUUID()
				: 'redeploy-' + Date.now()),
		// Left out by default, so the API decides whether the live image can be reused.
		...(forceBuild && { forceBuild: true }),
		// Left out by default, so the API deploys the branch head.
		...(commitSha && { commitSha })
	});
}

/** A project's deployments are numbered from one, so number one is its first deploy. */
const FIRST_DEPLOYMENT_SEQUENCE = 1;

/**
 * The toast after a redeploy is accepted. The page it opens shows the new deployment, but nothing
 * there announces that it started: `DeploymentLiveAnnouncement` only speaks when one finishes.
 * The first deployment of a project is a deploy, not a redeploy. A planned reuse says so, since it
 * is why this one will be quick.
 */
export function redeployStartedMessage(
	deployment: Pick<Deployment, 'sequence' | 'status' | 'build'>
): string {
	const action = deployment.sequence === FIRST_DEPLOYMENT_SEQUENCE ? 'Deploy' : 'Redeploy';
	const started =
		deployment.status === 'queued'
			? `${action} masuk antrean sebagai deployment #${deployment.sequence}`
			: `${action} dimulai sebagai deployment #${deployment.sequence}`;
	const reuse = getReuseRowLabel(deployment.build);
	return reuse ? `${started}, ${reuse.accessible}.` : `${started}.`;
}
