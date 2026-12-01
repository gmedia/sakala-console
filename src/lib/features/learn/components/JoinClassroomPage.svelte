<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { useQueryClient } from '@tanstack/svelte-query';
	import CircleNotch from 'phosphor-svelte/lib/CircleNotch';
	import WarningCircle from 'phosphor-svelte/lib/WarningCircle';
	import { toast } from 'svelte-sonner';
	import { ApiError } from '$lib/api/errors';
	import { queryKeys } from '$lib/api/query-keys';
	import { listWorkspaces } from '$lib/api/resources/workspaces';
	import SakalaLogo from '$lib/components/brand/SakalaLogo.svelte';
	import { ClassroomIcon } from '$lib/components/icons';
	import FocusedPageLayout from '$lib/components/layout/templates/FocusedPageLayout.svelte';
	import Button from '$lib/components/ui/Button.svelte';
	import FormField from '$lib/components/ui/FormField.svelte';
	import LearnMore from '$lib/components/ui/LearnMore.svelte';
	import ResendVerification from '$lib/features/auth/components/ResendVerification.svelte';
	import { useCurrentUser } from '$lib/features/auth/queries';
	import { workspaceSelection } from '$lib/features/workspaces/selection.svelte';
	import { formatDate } from '$lib/utils/date';
	import { createJoinClassroomMutation } from '../mutations';
	import { RESUME_PATH, rememberClassLink } from '../pending-invite';
	import { classroomHref } from '../routes';
	import {
		LEARN_COPY,
		STUDENT_NUMBER_MAX_LENGTH,
		joinProblem,
		joinProblemCopy,
		inviteKindCopy,
		joinedClassroomId,
		joinedSeatId,
		asksForStudentNumber,
		studentNumberServerError,
		validateStudentNumber,
		type JoinProblem
	} from '../presentation';
	import { createClassroomInviteQuery } from '../queries';

	type Props = { token: string };

	let { token }: Props = $props();

	const client = useQueryClient();
	const inviteQuery = createClassroomInviteQuery(() => token);
	const invite = $derived(inviteQuery.data);
	const kindCopy = $derived(inviteKindCopy(invite?.kind ?? 'link'));
	// A NIM the teacher's CSV already holds is not asked for again.
	const askNim = $derived(invite ? asksForStudentNumber(invite) : false);
	const userQuery = useCurrentUser();
	const user = $derived(userQuery.data);
	const signedOut = $derived(
		userQuery.error instanceof ApiError && userQuery.error.isUnauthenticated
	);
	const joinMutation = createJoinClassroomMutation();

	let studentNumber = $state('');
	let studentNumberError = $state<string | null>(null);
	let problem = $state<{ kind: JoinProblem; error: unknown } | null>(null);
	let opening = $state(false);
	// `isPending` flips a tick after mutate(), too late for a double click.
	let submitting = false;

	const readProblem = $derived(inviteQuery.isError ? joinProblem(inviteQuery.error) : null);
	const shown = $derived(
		problem
			? joinProblemCopy(problem.kind, problem.error)
			: readProblem
				? joinProblemCopy(readProblem, inviteQuery.error)
				: null
	);
	const seatId = $derived(problem ? joinedSeatId(problem.error) : null);
	// The class itself, so "already joined" opens its page (sakala-api #236).
	const joinedClass = $derived(problem ? joinedClassroomId(problem.error) : null);

	// The return path carries no token: it waits in this tab until the sign-in comes back.
	const returnQuery = `?returnTo=${encodeURIComponent(RESUME_PATH)}`;

	function signIn(target: '/login' | '/register') {
		rememberClassLink(token);
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved, plus a query
		void goto(`${resolve(target)}${returnQuery}`);
	}

	/**
	 * Makes the class seat the active workspace and opens its class page, or its projects for an API
	 * before #236 that did not say which class.
	 */
	async function openSeat(id: string | null) {
		opening = true;
		try {
			await client.fetchQuery({
				queryKey: queryKeys.workspaces.list,
				queryFn: listWorkspaces,
				staleTime: 0
			});
		} catch {
			// The project list still opens; the switcher catches up on its own.
		}
		if (id) workspaceSelection.select(user?.id, id);
		const classroomId = joinedClass;
		// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveRoute() output
		await goto(classroomId ? classroomHref(classroomId) : resolve('/projects'));
	}

	async function join(event: SubmitEvent) {
		event.preventDefault();
		if (submitting || !invite) return;
		problem = null;
		studentNumberError = null;
		if (askNim) {
			studentNumberError = validateStudentNumber(studentNumber);
			if (studentNumberError) {
				document.getElementById('student-number')?.focus();
				return;
			}
		}

		submitting = true;
		try {
			const enrollment = await joinMutation.mutateAsync({
				token,
				studentNumber: askNim ? studentNumber.trim() : null
			});
			toast.success(`Kamu bergabung ke ${invite.classroom_name}.`);
			if (enrollment.seat_workspace) {
				workspaceSelection.select(user?.id, enrollment.seat_workspace.id);
			}
			// The class page lists the assignments, the participant's next step.
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolveRoute() output
			await goto(classroomHref(enrollment.classroom_id));
		} catch (error) {
			// Without the field on screen, a refused NIM reads as a problem next to the button instead.
			const fieldError = askNim ? studentNumberServerError(error, studentNumber) : null;
			if (fieldError) {
				studentNumberError = fieldError;
				document.getElementById('student-number')?.focus();
			} else if (error instanceof ApiError && error.isUnauthenticated) {
				// The session ended while the page was open: back to the sign-in buttons.
				void client.invalidateQueries({ queryKey: queryKeys.auth.currentUser });
			} else {
				problem = { kind: joinProblem(error), error };
			}
		} finally {
			submitting = false;
		}
	}
</script>

<main
	id="main-content"
	tabindex="-1"
	class="flex min-h-screen flex-col items-center p-4 pt-10 pb-24 outline-none sm:p-8 sm:pt-16"
>
	<SakalaLogo class="mb-8 h-10" />

	<FocusedPageLayout>
		{#if inviteQuery.isPending}
			<div class="skeleton h-80 w-full" role="status" aria-label="Memuat tautan kelas"></div>
		{:else if !invite && shown}
			<section
				class="surface-card flex flex-col items-center gap-3 p-6 text-center"
				data-testid="join-problem"
			>
				<WarningCircle size={40} class="text-error-base" aria-hidden="true" />
				<h1 class="text-2xl">{shown.title}</h1>
				<p class="text-sm text-foreground">{shown.message}</p>
				<Button href={resolve('/')} variant="secondary" class="mt-2">Buka Sakala</Button>
			</section>
		{:else if invite}
			<section
				class="surface-card flex flex-col gap-5 p-5 sm:p-6"
				aria-labelledby="join-title"
				data-testid="join-classroom"
			>
				<div class="flex items-start gap-3">
					<span
						class="flex size-10 shrink-0 items-center justify-center rounded-control bg-primary-50 text-primary-dark"
						aria-hidden="true"
					>
						<ClassroomIcon size={20} />
					</span>
					<div class="flex min-w-0 flex-col gap-0.5">
						<p class="text-sm text-muted" data-testid="join-kind">{kindCopy.eyebrow}</p>
						<h1 id="join-title" class="text-2xl wrap-anywhere">{invite.classroom_name}</h1>
					</div>
				</div>

				<!-- Label and value sit close, facts apart (Law of Proximity); two columns once there is room. -->
				<dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2" data-testid="join-facts">
					<div class="flex min-w-0 flex-col gap-0.5">
						<dt class="text-xs text-muted">Workspace</dt>
						<dd class="font-medium wrap-anywhere text-foreground">{invite.host_name}</dd>
					</div>
					<div class="flex min-w-0 flex-col gap-0.5">
						<dt class="text-xs text-muted">Pengajar</dt>
						<dd class="font-medium wrap-anywhere text-foreground">
							{invite.teacher_names.length ? invite.teacher_names.join(', ') : '-'}
						</dd>
					</div>
					<div class="flex min-w-0 flex-col gap-0.5">
						<dt class="text-xs text-muted">{kindCopy.expiresLabel}</dt>
						<dd class="font-medium text-foreground">{formatDate(invite.expires_at)}</dd>
					</div>
					{#if invite.asks_student_number}
						<div class="flex min-w-0 flex-col gap-0.5">
							<dt class="text-xs text-muted">NIM</dt>
							<dd class="font-medium text-foreground" data-testid="join-nim-fact">
								{askNim ? 'Diminta saat bergabung' : 'Sudah dicatat pengajar'}
							</dd>
						</div>
					{/if}
				</dl>
				{#if kindCopy.note}
					<p class="text-sm text-foreground" data-testid="join-invitation-note">{kindCopy.note}</p>
				{/if}

				{#if problem && shown}
					<div
						role="alert"
						class="flex flex-col gap-3 rounded-control border border-error/20 bg-error/10 px-4 py-3 text-sm text-foreground"
						data-testid="join-error"
					>
						<p><span class="font-semibold">{shown.title}.</span> {shown.message}</p>
						{#if problem.kind === 'already_joined' && (joinedClass || seatId)}
							<Button
								size="sm"
								class="w-fit"
								onclick={() => openSeat(seatId)}
								disabled={opening}
								data-testid="open-joined-seat"
							>
								{joinedClass ? 'Buka kelasmu' : 'Buka ruang kelasmu'}
							</Button>
						{:else if problem.kind === 'unverified'}
							<ResendVerification email={user?.email} />
						{/if}
					</div>
				{/if}

				{#if userQuery.isPending}
					<div class="skeleton h-11 w-full" role="status" aria-label="Memeriksa akun"></div>
				{:else if user}
					<form class="flex flex-col gap-4" novalidate onsubmit={join}>
						{#if askNim}
							<FormField
								id="student-number"
								label="NIM"
								bind:value={studentNumber}
								hint={`Huruf, angka, titik, atau tanda hubung, paling banyak ${STUDENT_NUMBER_MAX_LENGTH} karakter.`}
								error={studentNumberError}
								autocomplete="off"
								spellcheck={false}
								required
								oninput={() => (studentNumberError = null)}
							/>
						{/if}
						<p class="text-sm text-muted">
							Masuk sebagai <span class="font-medium wrap-anywhere text-foreground"
								>{user.name || user.username}</span
							>.
						</p>
						<Button
							type="submit"
							size="lg"
							class="w-full"
							disabled={joinMutation.isPending || opening}
							aria-busy={joinMutation.isPending}
							data-testid="join-classroom-submit"
						>
							{#if joinMutation.isPending}
								<CircleNotch
									size={16}
									weight="bold"
									class="animate-spin motion-reduce:animate-none"
									aria-hidden="true"
								/>
							{/if}
							Gabung
						</Button>
					</form>
				{:else if signedOut}
					<div class="flex flex-col gap-3" data-testid="join-signed-out">
						<p class="text-sm text-foreground">
							Masuk atau daftar dulu, lalu kamu kembali ke sini.
						</p>
						<Button size="lg" class="w-full" onclick={() => signIn('/login')}>
							Masuk untuk bergabung
						</Button>
						<Button
							size="lg"
							variant="secondary"
							class="w-full"
							onclick={() => signIn('/register')}
						>
							Daftar akun
						</Button>
					</div>
				{:else}
					<div class="flex flex-col gap-3" role="alert">
						<p class="text-sm text-foreground">
							Akunmu belum bisa diperiksa. Periksa koneksi internetmu, lalu coba lagi.
						</p>
						<Button variant="secondary" class="w-fit" onclick={() => userQuery.refetch()}>
							Coba lagi
						</Button>
					</div>
				{/if}

				<LearnMore topic={LEARN_COPY.staffSeesTopic}>
					<p>{LEARN_COPY.staffSees}</p>
				</LearnMore>
			</section>
		{/if}
	</FocusedPageLayout>
</main>
