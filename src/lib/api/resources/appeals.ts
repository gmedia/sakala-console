import { z } from 'zod';
import { apiRequest } from '../client';

/*
 * Appeals against a project's suspension (docs/ABUSE.md "Banding" in sakala-api, #295), for the
 * owners and members of its workspace. 403 for a viewer, 404 while `SAKALA_ABUSE_REPORTS_ENABLED` is
 * off. Nothing here says who reported the project. Checked against tests/fixtures/abuse/appeals-*.
 */

export const APPEAL_DECISION = {
	lifted: 'lifted',
	upheld: 'upheld',
	withdrawn: 'withdrawn'
} as const;

const appealSchema = z.object({
	id: z.string(),
	reference: z.string(),
	/** Null while no admin has decided. A string, so a newer decision shows instead of failing. */
	decision: z.string().nullable(),
	message: z.string().nullable(),
	appellant: z.object({ id: z.number(), name: z.string() }).nullable(),
	/** What the admin answered, for the project's people. */
	decision_message: z.string().nullable(),
	decided_at: z.string().nullable(),
	/** The suspension this one was sent against. */
	suspended_at: z.string().nullable(),
	created_at: z.string().nullable()
});

export type ProjectAppeal = z.output<typeof appealSchema>;

const listSchema = z.object({ data: z.array(appealSchema) });
const itemSchema = z.object({ data: appealSchema });

export const parseProjectAppeals = (r: unknown): ProjectAppeal[] => listSchema.parse(r).data;
export const parseProjectAppeal = (r: unknown): ProjectAppeal => itemSchema.parse(r).data;

const appealsPath = (projectId: string) =>
	`api/v1/app/projects/${encodeURIComponent(projectId)}/appeals`;

/** Newest first, at most twenty. */
export async function listProjectAppeals(projectId: string): Promise<ProjectAppeal[]> {
	return parseProjectAppeals(await apiRequest<unknown>(appealsPath(projectId)));
}

/** 409 `APPEAL_ALREADY_OPEN` or `APPEAL_NOT_AVAILABLE`; 429 beyond ten an hour per account. */
export async function sendProjectAppeal(
	projectId: string,
	message: string
): Promise<ProjectAppeal> {
	return parseProjectAppeal(
		await apiRequest<unknown>(appealsPath(projectId), { method: 'POST', json: { message } })
	);
}
