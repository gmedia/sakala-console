const SAFE_MESSAGES: Record<number, string> = {
	401: 'Sesimu tidak ditemukan. Silakan masuk kembali.',
	403: 'Kamu tidak memiliki akses untuk melakukan tindakan ini.',
	419: 'Sesimu kedaluwarsa. Silakan muat ulang halaman dan coba lagi.',
	422: 'Sakala menolak data yang dikirim. Periksa isian di halaman ini, lalu kirim lagi.'
};

/** Statuses the API uses for business refusals (quota, limit, suspended) when no `code` is sent yet. */
const BUSINESS_STATUSES = new Set([402, 403, 409, 422, 423]);

/** Laravel and Symfony defaults: they say nothing useful to a user, so the safe text wins. */
const FRAMEWORK_MESSAGES = new Set([
	'this action is unauthorized.',
	'unauthorized',
	'forbidden',
	'unauthenticated.',
	'not found',
	'server error',
	'too many attempts.',
	'too many requests',
	'csrf token mismatch.',
	'the given data was invalid.'
]);

const MAX_API_MESSAGE_LENGTH = 500;

/** A 503 from the API when GitHub limits Sakala. It passes by itself, and says how long it takes. */
const GITHUB_RATE_LIMITED = 'GITHUB_RATE_LIMITED';

/** A 503 that explains itself: this deployment cannot send email, so the API's words matter. */
export const EMAIL_DELIVERY_UNAVAILABLE = 'EMAIL_DELIVERY_UNAVAILABLE';

/** Terms changed or were never accepted. Creating and deploying wait until they are. */
export const LEGAL_ACCEPTANCE_REQUIRED = 'LEGAL_ACCEPTANCE_REQUIRED';
/**
 * A 403: the session has to prove again that its owner is present. Deleting an account sends it
 * without `methods` (log in at the provider again); two-factor changes name the `methods` that work.
 */
export const REAUTHENTICATION_REQUIRED = 'REAUTHENTICATION_REQUIRED';

/** A 409 on deploy, inspection, or wake: an admin suspended the project. */
export const PROJECT_SUSPENDED = 'PROJECT_SUSPENDED';
/**
 * A 409 on wake: every replica of the sleeping deployment would take the workspace past its limit
 * of running containers. Carries `limit`, `current`, and, from an API with replicas, `requested`.
 */
export const PROJECT_WAKE_LIMIT_EXCEEDED = 'PROJECT_WAKE_LIMIT_EXCEEDED';
/** A 409 on wake: the project woke or changed in the meantime. Carries `runtime_status`. */
export const PROJECT_NOT_SLEEPING = 'PROJECT_NOT_SLEEPING';
/**
 * A 422 on deploy: the deployment would run more containers than the workspace may. `current`
 * counts every running replica in the workspace, this project's included; `requested` is the
 * replicas the deployment runs.
 */
export const ACTIVE_CONTAINER_LIMIT_EXCEEDED = 'ACTIVE_CONTAINER_LIMIT_EXCEEDED';
/**
 * A 409 on deploy: the project asks for more replicas than any node that could run it allows, or
 * no such node runs replicas yet. Carries `replicas` and `node_maximum` (`null`: none runs them).
 */
export const PROJECT_REPLICAS_UNSUPPORTED = 'PROJECT_REPLICAS_UNSUPPORTED';
/**
 * A 409 on deploy: the project has a release command, and the node that would run the deployment
 * is too old to run one.
 */
export const PROJECT_RELEASE_COMMAND_UNSUPPORTED = 'PROJECT_RELEASE_COMMAND_UNSUPPORTED';

/**
 * A 409 on rollback: the deployment cannot be rolled back to (any more). Carries `reason`:
 * `not_succeeded`, `already_active`, `no_commit`, `branch_changed`, or `settings_unavailable`.
 */
export const DEPLOYMENT_NOT_ROLLBACK_TARGET = 'DEPLOYMENT_NOT_ROLLBACK_TARGET';
/** A 409 on restart: nothing runs to restart. Carries `runtime_status`. */
export const PROJECT_NOT_RUNNING = 'PROJECT_NOT_RUNNING';
/**
 * A 409 on wake: the node serves the project as static files without a container
 * (`serving_mode: files`), which never sleeps.
 */
export const STATIC_FILES_NEVER_SLEEP = 'STATIC_FILES_NEVER_SLEEP';
/**
 * A 409 on restart (and on an admin reconcile): the node serves the project as static files, so no
 * container runs to restart.
 */
export const STATIC_FILES_NO_CONTAINER = 'STATIC_FILES_NO_CONTAINER';
/** A 409 on restart: a deployment, or a restart, stop, sleep, or wake, of the project is still open. */
export const PROJECT_RUNTIME_BUSY = 'PROJECT_RUNTIME_BUSY';
/**
 * A 422 on runtime log search: the query ran past the API's statement timeout and was stopped.
 * Carries `suggested_window_hours`, read through `parseTooBroadSuggestion()` in
 * `api/resources/runtime-logs.ts`.
 */
export const LOG_SEARCH_TOO_BROAD = 'LOG_SEARCH_TOO_BROAD';

/**
 * Refusals of the managed database endpoints (DatabaseRuleException in sakala-api). Their extra
 * fields are read through `parseDatabaseRefusal()` in `api/resources/database-refusals.ts`.
 */
export const DATABASE_ERROR_CODES = {
	limitExceeded: 'DATABASE_LIMIT_EXCEEDED',
	storageLimitExceeded: 'DATABASE_STORAGE_LIMIT_EXCEEDED',
	regionUnavailable: 'DATABASE_REGION_UNAVAILABLE',
	crossRegionUnsupported: 'DATABASE_CROSS_REGION_UNSUPPORTED',
	notReady: 'DATABASE_NOT_READY',
	locked: 'DATABASE_LOCKED',
	inUse: 'DATABASE_IN_USE',
	busy: 'DATABASE_BUSY',
	projectAlreadyAttached: 'PROJECT_DATABASE_ALREADY_ATTACHED',
	endpointUnavailable: 'DATABASE_ENDPOINT_UNAVAILABLE',
	/** No database server takes new databases now; only refused for a database made for a project. */
	unavailable: 'DATABASE_UNAVAILABLE'
} as const;

/**
 * Refusals of database exports (sakala-api docs/API_CONVENTIONS.md "Ekspor isi database"). The API
 * writes their text, so only the codes the Console acts on are here.
 */
export const DATABASE_EXPORT_ERROR_CODES = {
	/** 409, also for links: a project of the workspace is suspended, so its exports are closed. */
	suspended: 'DATABASE_EXPORTS_SUSPENDED',
	/** 409 with `retry_at`, also for links: the account made a new way to confirm itself within a day. */
	credentialsNew: 'DATABASE_EXPORT_CREDENTIALS_NEW',
	/** 409 with `retry_at`, also for links: another owner made this account an owner within a day. */
	ownerNew: 'DATABASE_EXPORT_OWNER_NEW',
	/** 409: this or another database of the workspace still has an open export. */
	inProgress: 'DATABASE_EXPORT_IN_PROGRESS',
	/** 429 with `scope`, `limit`, and `retry_at`: the exports of the last 24 hours are used up. */
	limitReached: 'DATABASE_EXPORT_LIMIT_REACHED',
	/** 503, for links: the storage does not answer, so the link would only open an error page. */
	storageUnavailable: 'DATABASE_EXPORT_STORAGE_UNAVAILABLE'
} as const;

/**
 * Refusals of the managed bucket endpoints (BucketRuleException in sakala-api, ADR-021). Their
 * extra fields are read through `parseBucketRefusal()` in `api/resources/bucket-refusals.ts`.
 */
export const BUCKET_ERROR_CODES = {
	limitExceeded: 'BUCKET_LIMIT_EXCEEDED',
	storageLimitExceeded: 'BUCKET_STORAGE_LIMIT_EXCEEDED',
	regionUnavailable: 'BUCKET_REGION_UNAVAILABLE',
	capacityUnavailable: 'BUCKET_CAPACITY_UNAVAILABLE',
	notReady: 'BUCKET_NOT_READY',
	locked: 'BUCKET_LOCKED',
	inUse: 'BUCKET_IN_USE',
	busy: 'BUCKET_BUSY',
	projectAlreadyAttached: 'PROJECT_BUCKET_ALREADY_ATTACHED',
	/** No storage server takes new buckets now; only refused for a bucket made for a project. */
	unavailable: 'BUCKET_UNAVAILABLE',
	endpointUnavailable: 'BUCKET_ENDPOINT_UNAVAILABLE',
	/**
	 * The key is being rotated and the node has not confirmed which secret works, or the rotation
	 * ended `unknown`. Refuses credentials and deploys of attached projects until it settles.
	 */
	keyRotating: 'BUCKET_KEY_ROTATING'
} as const;

/**
 * Refusals of the managed Valkey endpoints (ValkeyRuleException in sakala-api, ADR-023), and of a
 * deploy whose attached store is not usable. Their extra fields are read through
 * `parseValkeyRefusal()` in `api/resources/valkey-refusals.ts`.
 */
export const VALKEY_ERROR_CODES = {
	/** 422: one store more than `max_valkeys`; `limit` 0 means the workspace may create none. */
	limitExceeded: 'VALKEY_LIMIT_EXCEEDED',
	/** 422: the size would take the workspace past `max_valkey_memory_mb`. */
	memoryLimitExceeded: 'VALKEY_MEMORY_LIMIT_EXCEEDED',
	/** 409: no node with the Valkey role for this request (region, or the project's node). */
	unavailable: 'VALKEY_UNAVAILABLE',
	/** 409: a Valkey node fits, but its memory budget does not hold this size now. */
	capacityUnavailable: 'VALKEY_CAPACITY_UNAVAILABLE',
	notReady: 'VALKEY_NOT_READY',
	locked: 'VALKEY_LOCKED',
	inUse: 'VALKEY_IN_USE',
	busy: 'VALKEY_BUSY',
	projectAlreadyAttached: 'PROJECT_VALKEY_ALREADY_ATTACHED',
	/** 409: the project runs on another node than the store, which only its own node reaches. */
	nodeMismatch: 'VALKEY_NODE_MISMATCH',
	/** 409: the password is being rotated and the node has not confirmed which one works. */
	passwordRotating: 'VALKEY_PASSWORD_ROTATING'
} as const;

/**
 * Refusals of worker processes and schedules (ADR-022). Their extra fields are read through
 * `parseWorkloadRefusal()` in `api/resources/workload-refusals.ts`.
 */
export const WORKLOAD_ERROR_CODES = {
	/** 422 on deploy: the workspace would run more worker containers than `max_worker_containers`. */
	workerContainerLimitExceeded: 'WORKER_CONTAINER_LIMIT_EXCEEDED',
	/** 409 on deploy: no node that could run the project runs worker processes yet. */
	workerProcessesUnsupported: 'PROJECT_WORKER_PROCESSES_UNSUPPORTED',
	/** 422 on creating or enabling a schedule: one enabled schedule more than `max_schedules`. */
	scheduleLimitExceeded: 'SCHEDULE_LIMIT_EXCEEDED',
	/** 409 on Run now: a slot would be skipped for `reason`; nothing was recorded. */
	scheduleRunRefused: 'SCHEDULE_RUN_REFUSED',
	/** 409 on Stop run: the run already ended. */
	scheduleRunNotOpen: 'SCHEDULE_RUN_NOT_OPEN'
} as const;

/**
 * Refusals of a project's custom domains (CustomDomainRuleException in sakala-api, ADR-024). Their
 * extra fields are read through `parseDomainRefusal()` in `api/resources/domain-refusals.ts`.
 */
export const CUSTOM_DOMAIN_ERROR_CODES = {
	/** 422: one claim more than `max_custom_domains`; `limit` 0 means the workspace may add none. */
	limitExceeded: 'CUSTOM_DOMAIN_LIMIT_EXCEEDED',
	/** 409: the name is active (`verified`) on another project. Carries `hostname`. */
	taken: 'DOMAIN_TAKEN'
} as const;

/**
 * Refusals of abuse reports and appeals (AbuseReportRuleException and docs/ABUSE.md in sakala-api).
 * `status` and `target_status` are read through `api/resources/abuse-refusals.ts`.
 */
export const ABUSE_ERROR_CODES = {
	/** 409 with `status`: someone closed the report meanwhile. */
	closed: 'ABUSE_REPORT_CLOSED',
	/** 409: no project is matched, so there is nothing to act on. */
	notMatched: 'ABUSE_REPORT_NOT_MATCHED',
	/** 409: the report was matched to another project since the page was read. */
	matchChanged: 'ABUSE_REPORT_MATCH_CHANGED',
	/** 409 with `target_status`: the domain, bucket, or Valkey is no longer in a state to act on. */
	targetState: 'ABUSE_TARGET_STATE',
	/** 422: the text its project's people would read holds the reporter's name or email. */
	namesReporter: 'ABUSE_REASON_NAMES_REPORTER',
	/** 409: closing or matching an appeal as if it were a report. */
	isAppeal: 'ABUSE_REPORT_IS_APPEAL',
	/** 409: deciding a report as if it were an appeal. */
	notAppeal: 'ABUSE_REPORT_NOT_APPEAL',
	/** 409: this suspension already has an undecided appeal. */
	appealOpen: 'APPEAL_ALREADY_OPEN',
	/** 409: the project is not suspended, or nothing about the suspension can be appealed. */
	appealUnavailable: 'APPEAL_NOT_AVAILABLE'
} as const;

/**
 * Refusals of campus email verification (InstitutionVerificationRuleException in sakala-api,
 * ADR-025). `rateLimited` carries `retry_after_seconds` and `notEligible` carries `reason` in the body, read through
 * `parseCampusRefusal()` in `api/resources/campus-refusals.ts`.
 */
export const CAMPUS_ERROR_CODES = {
	/** 422 with `reason` (`domain` or `address`): not a campus address this server takes. Nothing was sent. */
	notEligible: 'CAMPUS_EMAIL_NOT_ELIGIBLE',
	/** 422: an admin or the server blocks the address's domain. */
	domainBlocked: 'CAMPUS_EMAIL_DOMAIN_BLOCKED',
	/** 422: an admin revoked this account's claim on this address and has not allowed it again. */
	revoked: 'CAMPUS_EMAIL_REVOKED',
	/** 422: active claims across the installation reached the server's maximum. */
	full: 'CAMPUS_VERIFICATION_FULL',
	/** 429 with `retry_after_seconds`: too many code requests. */
	rateLimited: 'CAMPUS_VERIFICATION_RATE_LIMITED',
	/** 503: the campus profile is not installed on the server. */
	unavailable: 'CAMPUS_VERIFICATION_UNAVAILABLE',
	/** 422: wrong, expired, or spent code, or no code waiting; one answer for all. */
	codeInvalid: 'CAMPUS_VERIFICATION_CODE_INVALID',
	/** 409: another account confirmed the same address first. */
	taken: 'CAMPUS_EMAIL_TAKEN',
	/** 403: the account email itself is not verified yet. */
	accountUnverified: 'CAMPUS_VERIFICATION_ACCOUNT_UNVERIFIED'
} as const;

/** Refusals of the admin campus endpoints and of deleting the campus profile (ADR-025). */
export const ADMIN_CAMPUS_ERROR_CODES = {
	/** 409 on revoke: the claim already ended. Carries `status`. */
	notActive: 'INSTITUTION_VERIFICATION_NOT_ACTIVE',
	/** 409 on allow-reclaim: the claim does not hold its address back. */
	notBlocking: 'INSTITUTION_VERIFICATION_NOT_BLOCKING',
	/** 409 on deleting a limit profile the API attaches on its own. Carries `automatic_grant`. */
	profileAutomatic: 'LIMIT_PROFILE_AUTOMATIC'
} as const;

/**
 * Refusals of Sakala Learn (ADR-026, sakala-api docs/LEARN.md). The extra fields are read through
 * `parseClassroomRefusal()` in `api/resources/classroom-refusals.ts`.
 */
export const LEARN_ERROR_CODES = {
	/** 422 with `limit` and `current`: the host already holds as many classes as it may. */
	limitReached: 'CLASSROOM_LIMIT_REACHED',
	/** 422 with `limit`: the class has as many active participants as it may. */
	full: 'CLASSROOM_FULL',
	/** 409: the class ended (or its end date passed); no joining, no new link. */
	archived: 'CLASSROOM_ARCHIVED',
	/** 404: wrong, replaced, revoked, or expired link; one answer for all. */
	inviteInvalid: 'CLASSROOM_INVITE_INVALID',
	/** 409 with `seat_workspace_id`: this account already takes part in the class. */
	alreadyJoined: 'CLASSROOM_ALREADY_JOINED',
	/** 404: the class has no valid link to copy again. */
	joinLinkMissing: 'CLASSROOM_JOIN_LINK_MISSING',
	/** 409 with `participants`: a class with active participants is not deleted. */
	notEmpty: 'CLASSROOM_NOT_EMPTY',
	/** 403: joining needs a verified account email. */
	emailVerificationRequired: 'EMAIL_VERIFICATION_REQUIRED',
	/** 409 with `classroom_ids`: the change would leave a class without a teacher. */
	lastTeacher: 'CLASSROOM_LAST_TEACHER',
	/** 422: not a member of the host, or a host viewer asked to teach. */
	staffNotEligible: 'CLASSROOM_STAFF_NOT_ELIGIBLE',
	/** 409: already on the class's staff; change the role instead. */
	alreadyStaff: 'CLASSROOM_ALREADY_STAFF',
	/** 422 with `reason` (`encoding`, `header`, `empty`, `too_many_rows`): the CSV cannot be read. */
	rosterInvalid: 'CLASSROOM_ROSTER_INVALID',
	/**
	 * 429 with `remaining` and `retry_after`: the invitation emails would pass a daily limit (per
	 * class, installation, or address). Nothing was invited or sent.
	 */
	inviteRateLimited: 'CLASSROOM_INVITE_RATE_LIMITED',
	/** 422 with `limit`: the class already has as many assignments as it may (50). */
	assignmentLimitReached: 'ASSIGNMENT_LIMIT_REACHED',
	/** 422: the project is not in the caller's own class seat; one answer for every case. */
	assignmentProjectInvalid: 'ASSIGNMENT_PROJECT_INVALID',
	/** 409 with `assignment_id`: the project is linked to another assignment. */
	assignmentProjectTaken: 'ASSIGNMENT_PROJECT_TAKEN',
	/** 409: submitting without a linked project, or after it was deleted. */
	assignmentProjectMissing: 'ASSIGNMENT_PROJECT_MISSING',
	/** 409: the linked project has no live, queued, or building deployment. */
	assignmentNothingDeployed: 'ASSIGNMENT_NOTHING_DEPLOYED',
	/** 409 with `due_at`: past the due date and late work is not accepted. */
	assignmentPastDue: 'ASSIGNMENT_PAST_DUE',
	/** 429 with `retry_after`: "Periksa ulang" past its limit per project or per class. */
	assignmentCheckRateLimited: 'ASSIGNMENT_CHECK_RATE_LIMITED',
	/** 422 with `limit` and `in_use`: every seat of the class together runs as many apps as it may. */
	containerLimit: 'CLASSROOM_CONTAINER_LIMIT',
	/** 429 with `limit`, `in_use`, `retry_after`: the class's builds per hour are used up. */
	buildLimit: 'CLASSROOM_BUILD_LIMIT',
	/** 409: a teacher took the seat's owner out of the class; deploys and new projects are refused. */
	participantRemoved: 'CLASSROOM_PARTICIPANT_REMOVED',
	/** 409: the class's participant data is gone; it can only be read and deleted. */
	purged: 'CLASSROOM_PURGED',
	/** 409: past `purge_at`, so the dates can no longer change. */
	purgeStarted: 'CLASSROOM_PURGE_STARTED',
	/** 409: an admin ended the class; only an admin opens it again. */
	endedByAdmin: 'CLASSROOM_ENDED_BY_ADMIN',
	/** 409: an admin reopening a class that still runs. */
	notEnded: 'CLASSROOM_NOT_ENDED',
	/** 409 with `opens_at`: the survey opens once the class ends. */
	surveyNotOpen: 'CLASSROOM_SURVEY_NOT_OPEN',
	/** 409: a teacher who only became one after the class ended. */
	surveyNotEligible: 'CLASSROOM_SURVEY_NOT_ELIGIBLE',
	/** 422 with `resources`: the personal workspace does not fit the project. Nothing moved. */
	moveQuotaExceeded: 'PROJECT_MOVE_QUOTA_EXCEEDED',
	/** 409 with `reason`: the move cannot happen now. Nothing moved. */
	moveBlocked: 'PROJECT_MOVE_BLOCKED',
	/** 409: the project moved while the request was on its way; send it again. */
	projectMoved: 'PROJECT_MOVED'
} as const;

/**
 * Refusals of the Console's token management (`app/api-tokens`, sakala-api #260). Their extra fields
 * are read through `parseScopeRefusal()` and `parseLimitRefusal()` in `api/resources/api-tokens.ts`.
 */
export const API_TOKEN_ERROR_CODES = {
	/** 422 with `scopes` (the refused ones) and `role`: the role in the workspace is too low. */
	scopeNotAllowed: 'API_TOKEN_SCOPE_NOT_ALLOWED',
	/** 422 with `limit` and `current`: the account holds as many unexpired tokens as it may. */
	limitExceeded: 'API_TOKEN_LIMIT_EXCEEDED'
} as const;

/**
 * Refusals of two-factor authentication (TwoFactorRuleException in sakala-api,
 * docs/AUTHENTICATION.md#verifikasi-dua-langkah). A step-up is asked for with
 * `REAUTHENTICATION_REQUIRED` and `methods`, read through `parseStepUpRequest()` in
 * `api/resources/two-factor.ts`.
 */
export const TWO_FACTOR_ERROR_CODES = {
	/** 422: wrong, too old, or already used; which one is not said. */
	codeInvalid: 'TWO_FACTOR_CODE_INVALID',
	/** 409: no login on this session waits for a code (any more). */
	challengeExpired: 'TWO_FACTOR_CHALLENGE_EXPIRED',
	/** 409: no secret waits for its first code (any more). */
	enrolmentExpired: 'TWO_FACTOR_ENROLMENT_EXPIRED',
	/** 409: enrolling while it is already on. */
	alreadyEnabled: 'TWO_FACTOR_ALREADY_ENABLED',
	/** 409: managing it, or an admin resetting it, while it is off. */
	notEnabled: 'TWO_FACTOR_NOT_ENABLED',
	/** 403 on every admin route: this admin has to turn it on first. */
	requiredForAdmin: 'TWO_FACTOR_REQUIRED_FOR_ADMIN',
	/**
	 * 409: turning it off on an account that must have it. Carries `required_by` and `workspaces`, read
	 * through `parseDisableRefusal()` in `api/resources/two-factor.ts`.
	 */
	disableRefused: 'TWO_FACTOR_DISABLE_REFUSED',
	/**
	 * 403 on everything in a team that requires it, for a member without it. Carries `workspace_id` and
	 * `workspace_name`, read through `parseWorkspaceTwoFactorRefusal()` in `api/resources/workspaces.ts`.
	 */
	requiredByWorkspace: 'WORKSPACE_TWO_FACTOR_REQUIRED',
	/** 422: an owner requiring it of a team without having it on their own account. */
	neededToRequire: 'TWO_FACTOR_NEEDED_TO_REQUIRE',
	/** 409: a team starting to require it while this server does not offer it. */
	unavailable: 'TWO_FACTOR_UNAVAILABLE',
	/** 409: an admin resetting their own account. */
	selfReset: 'TWO_FACTOR_SELF_RESET',
	/** 409: an admin resetting another admin, whose role has to go first. */
	resetTargetIsAdmin: 'TWO_FACTOR_RESET_TARGET_IS_ADMIN'
} as const;

export type ValidationErrors = Record<string, string[]>;

export type ApiErrorMeta = {
	code?: string;
	retryAfterSeconds?: number;
	details?: Record<string, unknown>;
};

export class ApiError extends Error {
	readonly code?: string;
	readonly retryAfterSeconds?: number;
	/**
	 * The other fields of the error body, such as `limit` and `current`. Unvalidated: read them
	 * through a schema next to the resource that documents them.
	 */
	readonly details: Record<string, unknown>;

	constructor(
		message: string,
		public readonly status: number,
		public readonly errors: ValidationErrors = {},
		public readonly cause?: unknown,
		meta: ApiErrorMeta = {}
	) {
		super(message);
		this.name = 'ApiError';
		this.code = meta.code;
		this.retryAfterSeconds = meta.retryAfterSeconds;
		this.details = meta.details ?? {};
	}

	get isUnauthenticated(): boolean {
		return this.status === 401;
	}

	get isForbidden(): boolean {
		return this.status === 403;
	}

	get isValidationError(): boolean {
		return this.status === 422;
	}

	get isCsrfExpired(): boolean {
		return this.status === 419;
	}

	get isRateLimited(): boolean {
		return this.status === 429;
	}

	get isGithubRateLimited(): boolean {
		return this.code === GITHUB_RATE_LIMITED;
	}

	get isServerError(): boolean {
		return this.status >= 500;
	}
}

export class NetworkError extends Error {
	constructor(message = 'Sakala API tidak dapat dijangkau.', cause?: unknown) {
		super(message, { cause });
		this.name = 'NetworkError';
	}
}

/** The server may have done the work: the answer never arrived, or could not be read. */
export function wasUnanswered(error: unknown): boolean {
	return !(error instanceof ApiError) || error.isServerError;
}

/**
 * What browsers throw when a code-split chunk of the Console cannot be fetched: Chromium, Firefox,
 * and Safari in that order, then Vite's preload helper for the chunk's CSS.
 */
const MODULE_LOAD_FAILURES = [
	'failed to fetch dynamically imported module',
	'error loading dynamically imported module',
	'importing a module script failed',
	'unable to preload css'
];

/** What the same browsers throw from `fetch` when the request never reached a server. */
const FETCH_FAILURES = ['failed to fetch', 'networkerror when attempting to fetch', 'load failed'];

/**
 * The browser could not reach Sakala at all: an API request or a chunk of the Console that never
 * arrived (offline, `ERR_NETWORK_CHANGED`). It says nothing about the server, so it is not shown
 * as a server error.
 */
export function isConnectionFailure(error: unknown): boolean {
	if (error instanceof NetworkError) return true;
	if (!(error instanceof Error)) return false;
	const message = error.message.toLowerCase();
	if (MODULE_LOAD_FAILURES.some((failure) => message.startsWith(failure))) return true;
	return (
		error instanceof TypeError && FETCH_FAILURES.some((failure) => message.startsWith(failure))
	);
}

export type ApiErrorInput = {
	errors?: ValidationErrors;
	apiMessage?: unknown;
	code?: unknown;
	retryAfterSeconds?: number;
	details?: Record<string, unknown>;
};

export function apiErrorFromResponse(status: number, input: ApiErrorInput = {}): ApiError {
	const { errors = {}, apiMessage, retryAfterSeconds, details } = input;
	const code = typeof input.code === 'string' && input.code ? input.code : undefined;

	return new ApiError(
		resolveMessage(status, errors, apiMessage, code, retryAfterSeconds),
		status,
		errors,
		apiMessage,
		{
			code,
			retryAfterSeconds,
			details
		}
	);
}

function resolveMessage(
	status: number,
	errors: ValidationErrors,
	apiMessage: unknown,
	code: string | undefined,
	retryAfterSeconds: number | undefined
): string {
	if (status === 429) {
		// A limit per 24 hours, not a burst of requests: the API's text says from when it works again.
		const limit =
			code === DATABASE_EXPORT_ERROR_CODES.limitReached ? presentableApiMessage(apiMessage) : null;
		return limit ?? rateLimitMessage(retryAfterSeconds);
	}
	if (code === GITHUB_RATE_LIMITED) return githubRateLimitMessage(apiMessage, retryAfterSeconds);
	if (code === EMAIL_DELIVERY_UNAVAILABLE) {
		return (
			presentableApiMessage(apiMessage) ??
			'Sakala belum bisa mengirim email untuk saat ini. Masuk lewat GitHub dulu, atau hubungi admin Sakala.'
		);
	}
	if (code === DATABASE_EXPORT_ERROR_CODES.storageUnavailable) {
		return presentableApiMessage(apiMessage) ?? defaultMessage(status);
	}
	if (status === 401 || status === 419 || status >= 500) return defaultMessage(status);

	// Laravel appends "(and 1 more error)" to the 422 message, so the field text reads better.
	const firstFieldError = Object.values(errors).flat()[0];
	if (status === 422 && !code && firstFieldError) return firstFieldError;

	if (code || BUSINESS_STATUSES.has(status)) {
		return presentableApiMessage(apiMessage) ?? defaultMessage(status);
	}

	return defaultMessage(status);
}

function defaultMessage(status: number): string {
	return (
		SAFE_MESSAGES[status] ??
		(status >= 500
			? 'Server Sakala sedang bermasalah, jadi permintaan ini belum diproses. Tunggu beberapa menit, lalu ulangi.'
			: 'Sakala belum bisa memproses permintaan ini. Muat ulang halaman, lalu ulangi langkahnya.')
	);
}

function presentableApiMessage(value: unknown): string | null {
	if (typeof value !== 'string') return null;

	const message = value.trim();
	if (!message || message.length > MAX_API_MESSAGE_LENGTH) return null;
	if (FRAMEWORK_MESSAGES.has(message.toLowerCase())) return null;
	// A class name or SQL error means an internal exception leaked into the payload.
	if (message.includes('\\') || /SQLSTATE/i.test(message)) return null;

	return message;
}

function rateLimitMessage(retryAfterSeconds: number | undefined): string {
	if (retryAfterSeconds === undefined) {
		return 'Terlalu banyak permintaan dalam waktu singkat. Tunggu sebentar, lalu coba lagi.';
	}

	return `Terlalu banyak permintaan dalam waktu singkat. Coba lagi dalam ${formatWait(retryAfterSeconds)}.`;
}

function githubRateLimitMessage(
	apiMessage: unknown,
	retryAfterSeconds: number | undefined
): string {
	const message =
		presentableApiMessage(apiMessage) ??
		'GitHub sedang membatasi permintaan dari Sakala. Ini bukan masalah di repository kamu.';
	return retryAfterSeconds === undefined
		? message
		: `${message} Bisa dicoba lagi dalam ${formatWait(retryAfterSeconds)}.`;
}

function formatWait(seconds: number): string {
	return seconds < 60 ? `${Math.max(seconds, 1)} detik` : `${Math.ceil(seconds / 60)} menit`;
}

/** Reads `Retry-After`, which is either delta-seconds or an HTTP date (RFC 9110). */
export function parseRetryAfter(
	value: string | null,
	now: number = Date.now()
): number | undefined {
	const raw = value?.trim();
	if (!raw) return undefined;
	if (/^\d+$/.test(raw)) return Number(raw);

	const date = Date.parse(raw);
	if (Number.isNaN(date)) return undefined;

	return Math.max(Math.ceil((date - now) / 1000), 0);
}

/**
 * Text that is safe to show for any thrown value. Only our own error classes qualify: a ZodError
 * or TypeError message is meant for developers.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
	if (error instanceof ApiError || error instanceof NetworkError) return error.message;
	return fallback;
}

/** First validation message for one form field, so it can be shown on that field. */
export function getFieldError(error: unknown, field: string): string | undefined {
	return error instanceof ApiError ? error.errors[field]?.[0] : undefined;
}
