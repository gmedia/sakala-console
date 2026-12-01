import {
	createMutation,
	createQueries,
	createQuery,
	keepPreviousData,
	useQueryClient
} from '@tanstack/svelte-query';
import { queryKeys } from '$lib/api/query-keys';
import {
	createAssignment,
	deleteAssignment,
	getAssignment,
	getAssignmentSummary,
	getMySubmission,
	linkAssignmentProject,
	listAssignmentParticipants,
	listAssignments,
	listMyAssignments,
	listMySubmissionChecks,
	listParticipantChecks,
	reorderAssignments,
	requestAssignmentChecks,
	submitAssignment,
	updateAssignment,
	type Assignment,
	type AssignmentParticipant,
	type AssignmentPayload,
	type AssignmentProgress
} from '$lib/api/resources/assignments';
import {
	ASSIGNMENT_PARTICIPANTS_MAX_PAGE,
	ASSIGNMENT_PARTICIPANTS_PER_PAGE,
	CHECK_RESULT_DELAY_MS
} from './assignments';

type Client = ReturnType<typeof useQueryClient>;

/** A 403 or 404 does not change on a second try. */
const once = { retry: false } as const;

export function createAssignmentsQuery(
	classroomId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.assignments(id),
			queryFn: () => listAssignments(id),
			enabled: Boolean(id) && enabled(),
			...once
		};
	});
}

/** One summary per assignment of the list; TanStack shares each with the summary page. */
export function createAssignmentSummariesQuery(assignmentIds: () => string[]) {
	return createQueries(() => ({
		queries: assignmentIds().map((id) => ({
			queryKey: queryKeys.assignments.summary(id),
			queryFn: () => getAssignmentSummary(id),
			staleTime: 30_000,
			...once
		}))
	}));
}

export function createAssignmentQuery(
	assignmentId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = assignmentId();
		return {
			queryKey: queryKeys.assignments.detail(id),
			queryFn: () => getAssignment(id),
			enabled: Boolean(id) && enabled(),
			...once
		};
	});
}

export function createAssignmentSummaryQuery(assignmentId: () => string) {
	return createQuery(() => {
		const id = assignmentId();
		return {
			queryKey: queryKeys.assignments.summary(id),
			queryFn: () => getAssignmentSummary(id),
			enabled: Boolean(id),
			...once
		};
	});
}

/** One page of the summary table; the previous page stays while the next loads. */
export function createAssignmentParticipantsQuery(
	assignmentId: () => string,
	query: () => { page: number; status: string }
) {
	return createQuery(() => {
		const id = assignmentId();
		const { page, status } = query();
		return {
			queryKey: queryKeys.assignments.participants(
				id,
				page,
				ASSIGNMENT_PARTICIPANTS_PER_PAGE,
				status
			),
			queryFn: () =>
				listAssignmentParticipants(id, {
					page,
					perPage: ASSIGNMENT_PARTICIPANTS_PER_PAGE,
					status
				}),
			enabled: Boolean(id),
			placeholderData: keepPreviousData,
			...once
		};
	});
}

/**
 * One participant for the detail page. The API has no read for a single row, so pages of 100 are
 * read until the enrollment shows up (one request for any class up to 100 participants).
 */
async function findParticipant(
	assignmentId: string,
	enrollmentId: string
): Promise<AssignmentParticipant | null> {
	for (let page = 1; ; page++) {
		const result = await listAssignmentParticipants(assignmentId, {
			page,
			perPage: ASSIGNMENT_PARTICIPANTS_MAX_PAGE
		});
		const row = result.data.find((item) => item.enrollment_id === enrollmentId);
		if (row) return row;
		if (page >= result.meta.last_page) return null;
	}
}

export function createAssignmentParticipantQuery(
	assignmentId: () => string,
	enrollmentId: () => string
) {
	return createQuery(() => {
		const id = assignmentId();
		const enrollment = enrollmentId();
		return {
			queryKey: queryKeys.assignments.participant(id, enrollment),
			queryFn: () => findParticipant(id, enrollment),
			enabled: Boolean(id && enrollment),
			...once
		};
	});
}

export function createParticipantChecksQuery(
	assignmentId: () => string,
	enrollmentId: () => string
) {
	return createQuery(() => {
		const id = assignmentId();
		const enrollment = enrollmentId();
		return {
			queryKey: queryKeys.assignments.participantChecks(id, enrollment),
			queryFn: () => listParticipantChecks(id, enrollment),
			enabled: Boolean(id && enrollment),
			...once
		};
	});
}

/** The participant's own assignments. A 403 means the account is not a participant of this class. */
export function createMyAssignmentsQuery(
	classroomId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = classroomId();
		return {
			queryKey: queryKeys.classrooms.myAssignments(id),
			queryFn: () => listMyAssignments(id),
			enabled: Boolean(id) && enabled(),
			...once
		};
	});
}

/** While a deploy runs or a check is pending, the page reads again every few seconds. */
const PROGRESS_POLL_MS = 5_000;

function waiting(progress: AssignmentProgress | undefined): boolean {
	return progress?.status === 'in_progress' || progress?.status === 'unchecked';
}

export function createMySubmissionQuery(
	assignmentId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = assignmentId();
		return {
			queryKey: queryKeys.assignments.submission(id),
			queryFn: () => getMySubmission(id),
			enabled: Boolean(id) && enabled(),
			refetchInterval: (query: { state: { data?: AssignmentProgress } }) =>
				waiting(query.state.data) ? PROGRESS_POLL_MS : false,
			...once
		};
	});
}

export function createMySubmissionChecksQuery(
	assignmentId: () => string,
	enabled: () => boolean = () => true
) {
	return createQuery(() => {
		const id = assignmentId();
		return {
			queryKey: queryKeys.assignments.submissionChecks(id),
			queryFn: () => listMySubmissionChecks(id),
			enabled: Boolean(id) && enabled(),
			...once
		};
	});
}

/** The list, every summary, and the assignment itself move together. */
function afterAssignmentChange(client: Client, classroomId: string, assignmentId?: string) {
	void client.invalidateQueries({ queryKey: queryKeys.classrooms.assignments(classroomId) });
	if (assignmentId) {
		void client.invalidateQueries({ queryKey: queryKeys.assignments.detail(assignmentId) });
	}
}

export function createCreateAssignmentMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, payload }: { classroomId: string; payload: AssignmentPayload }) =>
			createAssignment(classroomId, payload),
		onSuccess: (assignment: Assignment) => {
			client.setQueryData(queryKeys.assignments.detail(assignment.id), assignment);
			afterAssignmentChange(client, assignment.classroom_id);
		}
	}));
}

export function createUpdateAssignmentMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ id, payload }: { id: string; payload: Partial<AssignmentPayload> }) =>
			updateAssignment(id, payload),
		onSuccess: (assignment: Assignment) => {
			client.setQueryData(queryKeys.assignments.detail(assignment.id), assignment);
			void client.invalidateQueries({
				queryKey: queryKeys.classrooms.assignments(assignment.classroom_id)
			});
		}
	}));
}

export function createDeleteAssignmentMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: (assignment: Pick<Assignment, 'id' | 'classroom_id'>) =>
			deleteAssignment(assignment.id),
		onSuccess: (_result, assignment) => {
			client.removeQueries({ queryKey: queryKeys.assignments.detail(assignment.id) });
			afterAssignmentChange(client, assignment.classroom_id);
		}
	}));
}

/** Shows the new order at once and puts the old one back if the API refuses it. */
export function createReorderAssignmentsMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ classroomId, ids }: { classroomId: string; ids: string[] }) =>
			reorderAssignments(classroomId, ids),
		onMutate: ({ classroomId, ids }: { classroomId: string; ids: string[] }) => {
			const key = queryKeys.classrooms.assignments(classroomId);
			const previous = client.getQueryData<Assignment[]>(key);
			if (previous) {
				const byId = new Map(previous.map((item) => [item.id, item]));
				client.setQueryData(
					key,
					ids
						.map((id, index) => {
							const item = byId.get(id);
							return item ? { ...item, position: index + 1 } : null;
						})
						.filter((item): item is Assignment => item !== null)
				);
			}
			return { previous };
		},
		onError: (_error, { classroomId }, context) => {
			if (context?.previous) {
				client.setQueryData(queryKeys.classrooms.assignments(classroomId), context.previous);
			}
		},
		onSettled: (_result, _error, { classroomId }) => {
			void client.invalidateQueries({ queryKey: queryKeys.classrooms.assignments(classroomId) });
		}
	}));
}

/**
 * "Periksa ulang". The checks run in the background for up to 10 seconds each, so the summary and
 * rows are read again now (a skipped row does not change) and once more after that.
 */
export function createRequestChecksMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			assignmentId,
			enrollmentId
		}: {
			assignmentId: string;
			enrollmentId: string | null;
		}) => requestAssignmentChecks(assignmentId, enrollmentId),
		onSuccess: (rows, { assignmentId }) => {
			if (!rows.some((row) => row.outcome === 'queued')) return;
			setTimeout(() => {
				void client.invalidateQueries({ queryKey: queryKeys.assignments.detail(assignmentId) });
			}, CHECK_RESULT_DELAY_MS);
		}
	}));
}

/** The participant's assignment list shows the same progress. */
function afterProgressChange(
	client: Client,
	assignment: Pick<Assignment, 'id' | 'classroom_id'>,
	progress: AssignmentProgress
) {
	client.setQueryData(queryKeys.assignments.submission(assignment.id), progress);
	void client.invalidateQueries({
		queryKey: queryKeys.assignments.submissionChecks(assignment.id)
	});
	void client.invalidateQueries({
		queryKey: queryKeys.classrooms.myAssignments(assignment.classroom_id)
	});
}

export function createLinkProjectMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({
			assignment,
			projectId
		}: {
			assignment: Pick<Assignment, 'id' | 'classroom_id'>;
			projectId: string;
		}) => linkAssignmentProject(assignment.id, projectId),
		onSuccess: (progress: AssignmentProgress, { assignment }) =>
			afterProgressChange(client, assignment, progress)
	}));
}

export function createSubmitAssignmentMutation() {
	const client = useQueryClient();
	return createMutation(() => ({
		mutationFn: ({ assignment }: { assignment: Pick<Assignment, 'id' | 'classroom_id'> }) =>
			submitAssignment(assignment.id),
		onSuccess: (progress: AssignmentProgress, { assignment }) =>
			afterProgressChange(client, assignment, progress)
	}));
}
