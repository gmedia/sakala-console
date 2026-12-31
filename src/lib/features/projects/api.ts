import { apiRequest } from '$lib/api/client';
import type { components } from '$lib/api/generated/schema';
import type {
	Deployment,
	Project,
	UpdateProjectPayload,
	EnvironmentVariable,
	CreateEnvVarPayload,
	UpdateEnvVarPayload,
	EnvVarValueResponse,
	TriggerRedeployPayload,
	StoreDeploymentRequest,
	GetDeploymentsParams,
	GetSkippedPushesParams,
	PaginatedDeployments,
	PaginatedSkippedPushes
} from './type';

/**
 * Get project by ID
 */
export async function getProject(id: string): Promise<Project> {
	const res = await apiRequest<{ data: Project }>(`/api/v1/app/projects/${id}`);
	return res.data;
}

/**
 * Update project settings
 */
export async function updateProject(id: string, data: UpdateProjectPayload): Promise<Project> {
	const res = await apiRequest<{ data: Project }>(`/api/v1/app/projects/${id}`, {
		method: 'PUT',
		json: data
	});
	return res.data;
}

/**
 * Ask for the inspection again. Answers 202: the result arrives later through `preview_status`.
 */
export async function requestProjectInspection(id: string): Promise<Project> {
	const res = await apiRequest<{ data: Project }>(`/api/v1/app/projects/${id}/inspection`, {
		method: 'POST'
	});
	return res.data;
}

/**
 * Wake a sleeping project. Answers 202 with the project still `sleeping`: it turns `running` once
 * the node has started the kept container and reported back.
 */
export async function wakeProject(id: string): Promise<Project> {
	const res = await apiRequest<{ data: Project }>(`/api/v1/app/projects/${id}/wake`, {
		method: 'POST'
	});
	return res.data;
}

/**
 * Moves a project out of the caller's class seat into their own personal workspace, with its
 * attached database, bucket, and Valkey store. The owner of the seat only. 422
 * PROJECT_MOVE_QUOTA_EXCEEDED (`resources`), 409 PROJECT_MOVE_BLOCKED (`reason`), 403 otherwise.
 */
export async function moveProjectToPersonal(id: string): Promise<Project> {
	const res = await apiRequest<{ data: Project }>(
		`/api/v1/app/projects/${encodeURIComponent(id)}/move-to-personal`,
		{ method: 'POST' }
	);
	return res.data;
}

/** What the API answers for a lifecycle action: the project's state and the command it queued. */
export type ProjectControl = components['schemas']['ProjectControlResource'];

/**
 * Restart the running (or crash-looping) project without a build. Answers 202; `restart` on the
 * project stays set until the node reports back. No deployment is created.
 */
export async function restartProject(id: string, idempotencyKey: string): Promise<ProjectControl> {
	const res = await apiRequest<{ data: ProjectControl }>(`/api/v1/app/projects/${id}/restart`, {
		method: 'POST',
		headers: { 'Idempotency-Key': idempotencyKey }
	});
	return res.data;
}

/**
 * Delete project
 */
export async function deleteProject(id: string): Promise<void> {
	await apiRequest<void>(`/api/v1/app/projects/${id}`, {
		method: 'DELETE'
	});
}

/**
 * Get project deployments
 */
export async function getDeployments(
	projectId: string,
	params?: GetDeploymentsParams
): Promise<PaginatedDeployments> {
	const searchParams = new URLSearchParams();
	if (params?.page) searchParams.set('page', String(params.page));
	if (params?.per_page) searchParams.set('per_page', String(params.per_page));
	if (params?.search) searchParams.set('search', params.search);
	if (params?.filter) searchParams.set('filter', params.filter);

	const query = searchParams.toString();
	const endpoint = `/api/v1/app/projects/${projectId}/deployments${query ? `?${query}` : ''}`;

	return apiRequest<PaginatedDeployments>(endpoint);
}

/**
 * Pushes auto-deploy skipped because they only changed other projects of the monorepo, newest first.
 */
export async function getSkippedPushes(
	projectId: string,
	params?: GetSkippedPushesParams
): Promise<PaginatedSkippedPushes> {
	const searchParams = new URLSearchParams();
	if (params?.since) searchParams.set('since', params.since);
	if (params?.per_page) searchParams.set('per_page', String(params.per_page));

	const query = searchParams.toString();
	const endpoint = `/api/v1/app/projects/${projectId}/skipped-pushes${query ? `?${query}` : ''}`;

	return apiRequest<PaginatedSkippedPushes>(endpoint);
}

/**
 * Cancel the push that waits for its turn. 409 WAITING_PUSH_GONE when that one does not wait any
 * more; `deliveryId` keeps a newer push the user has not seen out of it.
 */
export async function cancelWaitingPush(projectId: string, deliveryId: string): Promise<void> {
	await apiRequest<void>(`/api/v1/app/projects/${projectId}/waiting-pushes/${deliveryId}`, {
		method: 'DELETE'
	});
}

/**
 * Trigger a redeploy
 */
export async function triggerRedeploy(
	projectId: string,
	payload: TriggerRedeployPayload | string
): Promise<Deployment> {
	const branch = typeof payload === 'string' ? 'main' : payload.branch;
	const idempotencyKey =
		typeof payload === 'string'
			? payload
			: payload.idempotencyKey ||
				(typeof crypto !== 'undefined' && crypto.randomUUID
					? crypto.randomUUID()
					: 'deploy-' + Date.now());

	// Without `force_build` the API reuses the live image when the commit and build settings match.
	// Without `commit_sha` it deploys the branch head.
	const body: StoreDeploymentRequest = {
		branch,
		...(typeof payload !== 'string' && payload.forceBuild && { force_build: true }),
		...(typeof payload !== 'string' && payload.commitSha && { commit_sha: payload.commitSha })
	};

	const res = await apiRequest<{ data: Deployment }>(
		`/api/v1/app/projects/${projectId}/deployments`,
		{
			method: 'POST',
			headers: {
				'Idempotency-Key': idempotencyKey
			},
			json: body
		}
	);
	return res.data;
}

/**
 * Fetch list env vars
 */
export async function getEnvironmentVariables(projectId: string): Promise<EnvironmentVariable[]> {
	const res = await apiRequest<{ data: EnvironmentVariable[] }>(
		`/api/v1/app/projects/${projectId}/environment-variables`
	);
	return res.data;
}

/**
 * Add env var
 */
export async function createEnvironmentVariable(
	projectId: string,
	payload: CreateEnvVarPayload
): Promise<EnvironmentVariable> {
	const res = await apiRequest<{ data: EnvironmentVariable }>(
		`/api/v1/app/projects/${projectId}/environment-variables`,
		{
			method: 'POST',
			json: payload
		}
	);
	return res.data;
}

/**
 * Reveal env var
 */
export async function getEnvironmentVariableValue(
	projectId: string,
	envId: number
): Promise<EnvVarValueResponse> {
	return await apiRequest<EnvVarValueResponse>(
		`/api/v1/app/projects/${projectId}/environment-variables/${envId}/value`
	);
}

/**
 * Change a value or its secret flag. The running deployment keeps the old value until the next one,
 * which `redeploy_required` reports.
 */
export async function updateEnvironmentVariable(
	projectId: string,
	envId: number,
	payload: UpdateEnvVarPayload
): Promise<EnvironmentVariable> {
	const res = await apiRequest<{ data: EnvironmentVariable }>(
		`/api/v1/app/projects/${projectId}/environment-variables/${envId}`,
		{
			method: 'PATCH',
			json: payload
		}
	);
	return res.data;
}

/**
 * Delete env var
 */
export async function deleteEnvironmentVariable(projectId: string, envId: number): Promise<void> {
	await apiRequest<void>(`/api/v1/app/projects/${projectId}/environment-variables/${envId}`, {
		method: 'DELETE'
	});
}

/**
 * Alias for backwards compatibility
 */
export const addEnvironmentVariable = (
	projectId: string,
	data: { key: string; value: string; is_secret: boolean }
) => createEnvironmentVariable(projectId, data);
