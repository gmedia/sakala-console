import type { components } from '$lib/api/generated/schema';
import type { DeploymentStatus } from '$lib/features/deployments/type';
import type { WorkspaceSummary } from '$lib/api/resources/workspaces';
import type { RuntimeStatus } from '$lib/api/resources/projects';

type ProjectContractFields = Pick<
	components['schemas']['ProjectResource'],
	| 'active_deployment_id'
	| 'effective_port'
	| 'configured_port'
	| 'build_command'
	| 'start_command'
	| 'root_directory'
	| 'auto_deploy'
	| 'redeploy_required'
	| 'preview_status'
	| 'inspection_error_code'
	| 'suspension'
>;

type GeneratedInspection = NonNullable<components['schemas']['ProjectResource']['inspection']>;

/** The repository's `.env.example` (or `.env.sample`, `.env.dist`), at most 200 entries in file order. */
export type ProjectEnvExample = NonNullable<GeneratedInspection['env_example']>;
/** One `KEY=value` line; `example_value` is `null` when empty or when it looks like a credential. */
export type EnvExampleEntry = ProjectEnvExample['entries'][number];

/** What the agent found that suggests the app needs a database (agent protocol revision 4). */
export type ProjectDatabaseHint = NonNullable<GeneratedInspection['database_hint']>;
export type DatabaseHintEngine = ProjectDatabaseHint['engine'];
/** `kind` is a string: new kinds may be added, and the Console ignores the ones it does not know. */
export type DatabaseHintSignal = ProjectDatabaseHint['signals'][number];

/**
 * `env_example` and `database_hint` came with the wizard env + database change (sakala-api), so an
 * older API leaves them out; `null` means an older agent inspected the project, or no file.
 */
export type ProjectInspection = Omit<GeneratedInspection, 'env_example' | 'database_hint'> &
	Partial<Pick<GeneratedInspection, 'env_example' | 'database_hint'>>;

type ProjectInspectionFields = { inspection: ProjectInspection | null };

type GeneratedDeployWhenReady = NonNullable<
	NonNullable<components['schemas']['ProjectResource']['databases']>[number]['deploy_when_ready']
>;

/**
 * The first deployment asked for when the database was created for the project. `status` stays a
 * string, as for every status the Console shows: `waiting`, `started`, `skipped`.
 */
export type DeployWhenReady = Omit<GeneratedDeployWhenReady, 'status'> & { status: string };

type GeneratedStack = NonNullable<components['schemas']['ProjectResource']['stack']>;
/** The JavaScript workspace a project's root directory belongs to (sakala-api #179). */
export type ProjectMonorepo = NonNullable<GeneratedStack['monorepo']>;

/** `monorepo` came with sakala-api #179, so an older API leaves it out. */
type ProjectStackFields = {
	stack: (Omit<GeneratedStack, 'monorepo'> & { monorepo?: ProjectMonorepo | null }) | null;
};

/** Added by the API with replicas, so an older one leaves them out. */
type ProjectReplicaFields = Partial<
	Pick<
		components['schemas']['ProjectResource'],
		'replicas' | 'max_replicas' | 'serving_replicas' | 'replicas_ready'
	>
>;

/**
 * Added by the API with rollback and user restart, so an older one leaves them out. `null`: auto-deploy
 * is not paused, and no restart is waiting for its node.
 */
type ProjectRollbackFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'auto_deploy_pause' | 'restart'>
>;
export type AutoDeployPause = NonNullable<
	components['schemas']['ProjectResource']['auto_deploy_pause']
>;

/**
 * The push that deploys by itself once a limit allows it (sakala-api #312), so an older API leaves it
 * out. `null`: none waits.
 */
type ProjectWaitingPushFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'waiting_push'>
>;
export type WaitingPush = NonNullable<components['schemas']['ProjectResource']['waiting_push']>;

/** Added by the API with the release command, so an older one leaves it out. */
type ProjectReleaseFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'release_command'>
>;

/** Added by the API with regions, so an older one leaves it out. `null` means placement picks one. */
type ProjectPlacementFields = Partial<Pick<components['schemas']['ProjectResource'], 'region'>>;

/**
 * How the node serves the active deployment (`container`, `files`, or `null` without one). Added
 * with static sites (sakala-api #257), so an older API leaves it out. Read through `servesFiles()`.
 */
type ProjectServingFields = Partial<Pick<components['schemas']['ProjectResource'], 'serving_mode'>>;

/**
 * Added by the API with managed databases, so an older one leaves it out. At most one item: a
 * project uses one database at a time.
 */
type GeneratedProjectDatabase = NonNullable<
	components['schemas']['ProjectResource']['databases']
>[number];
/** `deploy_when_ready` came with the wizard env + database change, so an older API leaves it out. */
export type ProjectDatabase = Omit<GeneratedProjectDatabase, 'deploy_when_ready'> & {
	deploy_when_ready?: DeployWhenReady | null;
};
type ProjectDatabaseFields = { databases?: ProjectDatabase[] };

/**
 * The attached managed bucket (sakala-api #204), as a list of at most one. An older API leaves it
 * out, which the Console reads as "no bucket feature".
 */
export type ProjectBucket = NonNullable<
	components['schemas']['ProjectResource']['buckets']
>[number];
type ProjectBucketFields = { buckets?: ProjectBucket[] };

/**
 * The attached managed Valkey store (sakala-api #211, ADR-023), as a list of at most one. Absent
 * while the server's Valkey flag is off, which the Console reads as "no Valkey feature".
 */
export type ProjectValkey = NonNullable<
	components['schemas']['ProjectResource']['valkeys']
>[number];
type ProjectValkeyFields = { valkeys?: ProjectValkey[] };

/** The newest deployment, which the wizard reads after a reload instead of starting another. */
type ProjectLatestDeploymentFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'latest_deployment'>
>;

/**
 * Whether a variable change makes the next redeploy build (sakala-api, image reuse follow-up). An
 * older API leaves it out.
 */
type ProjectVariableChangesFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'variable_changes'>
>;
export type VariableChanges = components['schemas']['ProjectResource']['variable_changes'];

/**
 * What a redeploy would apply, by name and kind (sakala-api, P-21). An older API leaves it out;
 * `null` while no redeploy is required or the live deployment predates it.
 */
type ProjectPendingChangesFields = Partial<
	Pick<components['schemas']['ProjectResource'], 'pending_changes'>
>;
export type PendingChanges = NonNullable<
	components['schemas']['ProjectResource']['pending_changes']
>;

type DeploymentContractFields = Pick<
	components['schemas']['DeploymentResource'],
	'is_active' | 'cancel_requested_at' | 'queue_state' | 'failure'
>;

/** Added by the API with image reuse, so an older one leaves it out. */
type DeploymentBuildFields = Partial<Pick<components['schemas']['DeploymentResource'], 'build'>>;

/** Added by the API with rollback and `triggered_by`, so an older one leaves them out. */
type DeploymentRollbackFields = Partial<
	Pick<components['schemas']['DeploymentResource'], 'triggered_by' | 'rollback' | 'rollback_target'>
>;

export type { RuntimeStatus };

export type ProjectStatus = 'draft' | 'active' | 'failed' | 'suspended';

export type runtime_status = RuntimeStatus;
export type project_status = ProjectStatus;

export { type DeploymentStatus };

export const ACTIVE_DEPLOYMENT_STATUSES: readonly DeploymentStatus[] = [
	'queued',
	'cloning',
	'analyzing',
	'building',
	'deploying',
	'routing',
	'health_checking'
] as const;

export interface ProjectBase {
	id: string;
	project_name: string;
	name?: string;
	slug: string;
	repository_provider: string;
	thumbnail_url: string | null;
	repository_url: string;
	repository_full_name: string | null;
	repository_source: 'public_url' | 'github_installation';
	github_installation_id: string | null;
	github_repository_id: number | null;
	branch: string;
	default_domain: string | null;
	status: ProjectStatus;
	runtime_status: RuntimeStatus;
	detected_port: number | null;
	/** Added by the API alongside this code, so it can still be missing. */
	serving_port?: number | null;
	/** Only the single-project resource has it; the list does not send it. */
	public_url?: string | null;
	last_deployed_at: string | null;
	/** The owning workspace; missing from an API that predates workspaces. */
	workspace?: WorkspaceSummary | null;
	created_at: string;
	updated_at: string;
}

export interface Project
	extends
		ProjectBase,
		ProjectContractFields,
		ProjectInspectionFields,
		ProjectStackFields,
		ProjectReplicaFields,
		ProjectReleaseFields,
		ProjectPlacementFields,
		ProjectServingFields,
		ProjectDatabaseFields,
		ProjectBucketFields,
		ProjectValkeyFields,
		ProjectLatestDeploymentFields,
		ProjectVariableChangesFields,
		ProjectPendingChangesFields,
		ProjectRollbackFields,
		ProjectWaitingPushFields {}

/** `id` is an integer (an auto-increment key), and the routes take it as one. */
export type EnvironmentVariable = components['schemas']['EnvironmentVariableResource'];

export interface CreateEnvVarPayload {
	key: string;
	value: string;
	is_secret: boolean;
}

export type UpdateEnvVarPayload = components['schemas']['UpdateEnvironmentVariableRequest'];

export interface EnvVarValueResponse {
	data: {
		value: string;
	};
}

export interface DeploymentBase {
	id: string;
	project_id: string;
	sequence: number;
	branch: string;
	status: DeploymentStatus;
	trigger: 'manual' | 'github_webhook';
	commit_sha: string | null;
	commit_message: string | null;
	image_reference: string | null;
	requested_resources: Record<string, unknown> | null;
	effective_resources: Record<string, unknown> | null;
	started_at: string | null;
	finished_at: string | null;
	cancelled_at: string | null;
	failure_code: string | null;
	failure_summary: string | null;
	created_at: string;
	updated_at: string;
}

export interface Deployment
	extends
		DeploymentBase,
		DeploymentContractFields,
		DeploymentBuildFields,
		DeploymentRollbackFields {}

export type DeploymentFilter = '7_days' | '30_days' | 'all';

export interface GetDeploymentsParams {
	page?: number;
	per_page?: number;
	search?: string;
	filter?: DeploymentFilter;
}

export interface PaginationMeta {
	current_page: number;
	from: number | null;
	last_page: number;
	per_page: number;
	to: number | null;
	total: number;
}

export interface PaginatedDeployments {
	data: Deployment[];
	meta: PaginationMeta;
}

/**
 * A push auto-deploy skipped: it only changed files of other projects in the monorepo (sakala-api
 * #181), or auto-deploy was paused after a rollback.
 */
export type SkippedPush = components['schemas']['SkippedPushResource'];
export type SkippedPushReason = SkippedPush['reason'];

export interface GetSkippedPushesParams {
	/** ISO 8601; only pushes skipped at or after it. */
	since?: string;
	per_page?: number;
}

export interface PaginatedSkippedPushes {
	data: SkippedPush[];
	meta: PaginationMeta;
}

/** How a redeploy gets its image. By default the API decides whether the live image can be reused. */
export interface RedeployOptions {
	/** Always build, without the live image (`force_build`). */
	forceBuild?: boolean;
	/**
	 * Deploy this commit instead of the branch head (`commit_sha`): a SHA of 7 to 40 hexadecimal
	 * characters in the branch's history. The API answers the full SHA.
	 */
	commitSha?: string;
}

export interface TriggerRedeployPayload extends RedeployOptions {
	branch: string;
	idempotencyKey?: string;
}

/** The body of `POST .../deployments`. */
export type StoreDeploymentRequest = components['schemas']['StoreDeploymentRequest'];

export type UpdateProjectPayload = components['schemas']['UpdateProjectRequest'];

export interface Repository {
	id: string;
	name: string;
	full_name: string;
	clone_url: string;
	default_branch: string;
	pushed_at: string;
	private: boolean;
}
