import { API_TOKEN_ERROR_CODES, ApiError, getErrorMessage, getFieldError } from '$lib/api/errors';
import {
	apiTokenScopeSchema,
	parseLimitRefusal,
	parseScopeRefusal,
	type ApiToken,
	type ApiTokenScope
} from '$lib/api/resources/api-tokens';
import type { PilotLimits } from '$lib/api/resources/pilot-limits';
import {
	parseWorkspaceTwoFactorRefusal,
	type Workspace,
	type WorkspaceRole
} from '$lib/api/resources/workspaces';
import {
	ROLE_LABELS,
	isWorkspaceOpen,
	workspaceLabel
} from '$lib/features/workspaces/presentation';
import { formatRelativeTime } from '$lib/utils/date';
import { API_TOKEN_COPY as COPY, PRESET_LABELS, SCOPE_LABELS, type ApiTokenPresetId } from './copy';

/** At most 100 characters, without control characters (StoreApiTokenRequest in sakala-api). */
export const API_TOKEN_NAME_MAX_LENGTH = 100;
/** The API's `regex:/^[^\p{C}]+$/u`: no control, format, or unassigned characters. */
const CONTROL_CHARACTERS = /\p{C}/u;
/** The design warns about a token 7 days before it expires (risk 3). */
export const EXPIRY_WARNING_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Higher can do more; the API compares `minimum_role` the same way (WorkspaceRole in sakala-api). */
const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, member: 1, owner: 2 };

export type ApiTokenSettings = {
	maxPerUser: number;
	expiryDays: number[];
	defaultExpiryDays: number;
	/** Scopes the Console can name, in the API's order, each with the lowest role that may hold it. */
	scopes: { scope: ApiTokenScope; minimumRole: WorkspaceRole }[];
	presets: { id: ApiTokenPresetId; label: string; scopes: ApiTokenScope[] }[];
};

function knownScopes(values: readonly string[]): ApiTokenScope[] {
	return values.filter(
		(value): value is ApiTokenScope => apiTokenScopeSchema.safeParse(value).success
	);
}

function isRole(value: string): value is WorkspaceRole {
	return value in ROLE_RANK;
}

/** Whether this server offers tokens; the tab and every request wait for it. */
export function apiTokensEnabled(limits: PilotLimits | undefined): boolean {
	return limits?.api_tokens?.enabled === true;
}

/** The rules of `pilot-limits.api_tokens`, narrowed to what the Console knows; null while off. */
export function apiTokenSettings(limits: PilotLimits | undefined): ApiTokenSettings | null {
	const settings = limits?.api_tokens;
	if (!settings?.enabled) return null;
	return {
		maxPerUser: settings.max_per_user,
		expiryDays: settings.expiry_days,
		defaultExpiryDays: settings.default_expiry_days,
		scopes: settings.scopes.flatMap(({ scope, minimum_role: minimumRole }) =>
			apiTokenScopeSchema.safeParse(scope).success && isRole(minimumRole)
				? [{ scope: scope as ApiTokenScope, minimumRole }]
				: []
		),
		presets: (Object.keys(PRESET_LABELS) as ApiTokenPresetId[]).map((id) => ({
			id,
			label: PRESET_LABELS[id],
			scopes: knownScopes(settings.presets[id])
		}))
	};
}

/** Whether `role` may hold a scope that needs `minimumRole`. */
export function roleAllows(role: WorkspaceRole, minimumRole: WorkspaceRole): boolean {
	return ROLE_RANK[role] >= ROLE_RANK[minimumRole];
}

/** The role as the sentence says it: "pengamat", "anggota". */
export function roleWord(role: WorkspaceRole): string {
	return ROLE_LABELS[role].toLowerCase();
}

/** Why each scope the role cannot hold is switched off; allowed scopes are absent. */
export function disabledScopes(
	settings: ApiTokenSettings,
	role: WorkspaceRole
): Partial<Record<ApiTokenScope, string>> {
	return Object.fromEntries(
		settings.scopes
			.filter(({ minimumRole }) => !roleAllows(role, minimumRole))
			.map(({ scope }) => [scope, COPY.scopeDisabled(roleWord(role))])
	);
}

/** Keeps only what the role may hold, so switching workspace never sends a refused scope. */
export function allowedSelection(
	selected: readonly ApiTokenScope[],
	disabled: Partial<Record<ApiTokenScope, string>>
): ApiTokenScope[] {
	return selected.filter((scope) => !disabled[scope]);
}

/** The preset the checkboxes match exactly, if any. */
export function matchingPreset(
	settings: ApiTokenSettings,
	selected: readonly ApiTokenScope[]
): ApiTokenPresetId | null {
	const chosen = new Set(selected);
	return (
		settings.presets.find(
			(preset) =>
				preset.scopes.length === chosen.size && preset.scopes.every((scope) => chosen.has(scope))
		)?.id ?? null
	);
}

/** The scopes in the API's order, so the list and the form read the same. */
export function orderScopes(
	settings: ApiTokenSettings | null,
	scopes: readonly ApiTokenScope[]
): ApiTokenScope[] {
	if (!settings) return [...scopes];
	const order = settings.scopes.map(({ scope }) => scope);
	return [...scopes].sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

export function scopeList(scopes: readonly ApiTokenScope[]): string {
	return scopes.map((scope) => SCOPE_LABELS[scope]).join(', ');
}

/** A problem with the name the API would refuse, checked before sending. */
export function nameProblem(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return COPY.nameRequired;
	if (trimmed.length > API_TOKEN_NAME_MAX_LENGTH)
		return COPY.nameTooLong(API_TOKEN_NAME_MAX_LENGTH);
	if (CONTROL_CHARACTERS.test(trimmed)) return COPY.nameControl;
	return null;
}

/** Whether nothing the token was given still works: the owner left, or their role is too low. */
export function opensNothing(
	token: Pick<ApiToken, 'scopes' | 'inactive_scopes' | 'workspace'>
): boolean {
	return (
		!token.workspace?.role || token.scopes.every((scope) => token.inactive_scopes.includes(scope))
	);
}

/** Whether turning two-factor authentication on is what brings the token back. */
export function isPaused(token: ApiToken, now: number = Date.now()): boolean {
	return tokenBadge(token, now).label === COPY.paused;
}

/** The badge of a row: "Aktif" only for a token that still opens something. */
export function tokenBadge(token: ApiToken, now: number = Date.now()) {
	const state = expiryState(token, now);
	if (state.kind === 'expired') return expiryBadge(state);
	if (opensNothing(token)) return { label: COPY.inactive, tone: 'muted' as const };
	if (token.awaiting_two_factor) return { label: COPY.paused, tone: 'warning' as const };
	return expiryBadge(state);
}

export type ExpiryState =
	{ kind: 'expired' } | { kind: 'soon'; days: number } | { kind: 'active' } | { kind: 'none' };

/** The badge of a token: expired, ending within a week, or simply active. */
export function expiryState(
	token: Pick<ApiToken, 'expired' | 'expires_at'>,
	now: number = Date.now()
): ExpiryState {
	if (token.expired) return { kind: 'expired' };
	if (!token.expires_at) return { kind: 'none' };
	const remaining = new Date(token.expires_at).getTime() - now;
	if (Number.isNaN(remaining)) return { kind: 'none' };
	if (remaining <= 0) return { kind: 'expired' };
	const days = Math.ceil(remaining / DAY_MS);
	return days <= EXPIRY_WARNING_DAYS ? { kind: 'soon', days } : { kind: 'active' };
}

export function expiryBadge(state: ExpiryState): {
	label: string;
	tone: 'success' | 'warning' | 'muted';
} {
	switch (state.kind) {
		case 'expired':
			return { label: COPY.expired, tone: 'muted' };
		case 'soon':
			return { label: COPY.expiringIn(state.days), tone: 'warning' };
		default:
			return { label: COPY.active, tone: 'success' };
	}
}

/**
 * "2 jam yang lalu dari 203.0.113.7", or "Belum pernah dipakai". The user agent is shown apart,
 * because it can be 255 characters long.
 */
export function lastUsedText(
	token: Pick<ApiToken, 'last_used_at' | 'last_used_ip'>,
	now: number = Date.now()
): string {
	if (!token.last_used_at) return COPY.neverUsed;
	const when = formatRelativeTime(token.last_used_at, now);
	return token.last_used_ip ? COPY.lastUsedFrom(when, token.last_used_ip) : when;
}

/**
 * The workspace as the switcher names it: a personal workspace is "Pribadi", not the owner's
 * name. The token only carries the name, so the type comes from the workspace list when known.
 */
export function tokenWorkspaceName(
	token: Pick<ApiToken, 'workspace'>,
	workspaces: readonly Pick<Workspace, 'id' | 'name' | 'type'>[] | undefined
): string {
	if (!token.workspace) return COPY.noWorkspace;
	const known = workspaces?.find((workspace) => workspace.id === token.workspace?.id);
	return known ? workspaceLabel(known) : token.workspace.name;
}

/** The workspace option: its name and the role that decides which scopes are offered. */
export function workspaceOptionLabel(
	workspace: Pick<Workspace, 'name' | 'type' | 'role' | 'you_comply'>
): string {
	const note = isWorkspaceOpen(workspace) ? ROLE_LABELS[workspace.role] : COPY.workspaceClosed;
	return `${workspaceLabel(workspace)} (${note})`;
}

/**
 * The API answers 404 to regenerating a token whose workspace is gone or was left, and 403 while the
 * workspace waits for two-factor authentication.
 */
export function canRegenerate(token: Pick<ApiToken, 'workspace' | 'awaiting_two_factor'>): boolean {
	return Boolean(token.workspace?.role) && !token.awaiting_two_factor;
}

export type InactiveNote = { sentence: string; scopes: ApiTokenScope[] } | null;

/** After a demotion some scopes stop working; after leaving, all of them. */
export function inactiveNote(
	token: Pick<ApiToken, 'scopes' | 'inactive_scopes' | 'workspace'>
): InactiveNote {
	if (token.inactive_scopes.length === 0) return null;
	const sentence = !token.workspace?.role
		? COPY.allScopesInactive
		: opensNothing(token)
			? COPY.allScopesAboveRole
			: COPY.inactiveScopes;
	return {
		sentence,
		scopes: token.inactive_scopes
	};
}

export type CreateErrorView = {
	name?: string;
	workspace?: string;
	scopes?: string;
	expiry?: string;
	form?: string;
	/** The refusal means the list or the roles changed; read them again. */
	refresh: 'tokens' | 'workspaces' | null;
};

/** Where a refused create shows: on its field, or above the buttons. */
export function createErrorView(error: unknown): CreateErrorView {
	const closed = parseWorkspaceTwoFactorRefusal(error);
	if (closed) return { workspace: COPY.workspaceRefused(closed.name), refresh: null };
	if (error instanceof ApiError && error.code === API_TOKEN_ERROR_CODES.scopeNotAllowed) {
		const refusal = parseScopeRefusal(error.details);
		return {
			scopes: refusal
				? COPY.scopeRefused(roleWord(refusal.role), scopeList(refusal.scopes))
				: error.message,
			refresh: 'workspaces'
		};
	}
	if (error instanceof ApiError && error.code === API_TOKEN_ERROR_CODES.limitExceeded) {
		const refusal = parseLimitRefusal(error.details);
		return { form: refusal ? COPY.atLimit(refusal.limit) : error.message, refresh: 'tokens' };
	}
	if (error instanceof ApiError && error.isValidationError) {
		const view: CreateErrorView = {
			name: getFieldError(error, 'name'),
			workspace: getFieldError(error, 'workspace_id'),
			// Laravel names the field "scopes"; the form calls it Izin.
			scopes: getFieldError(error, 'scopes')
				? COPY.scopesRequired
				: getFieldError(error, 'scopes.0'),
			expiry: getFieldError(error, 'expires_in_days'),
			refresh: null
		};
		if (!view.name && !view.workspace && !view.scopes && !view.expiry) {
			view.form = getErrorMessage(error, COPY.createFailed);
		}
		return view;
	}
	return { form: getErrorMessage(error, COPY.createFailed), refresh: null };
}
