import { parseStepUpRequest, type StepUpRequest } from '$lib/api/resources/two-factor';

/** The person closed the step-up dialog: the action did not run, and nothing went wrong. */
export class StepUpCancelledError extends Error {
	constructor() {
		super('Step-up cancelled');
		this.name = 'StepUpCancelledError';
	}
}

/**
 * Runs actions the API guards with a recent confirmation. When it answers `403
 * REAUTHENTICATION_REQUIRED`, `StepUpDialog` asks for the proof the API named, and the action runs
 * again:
 *
 *     const stepUp = createStepUp();
 *     await stepUp.run(() => createToken.mutateAsync(input));
 *     // <StepUpDialog controller={stepUp} returnTo={settingsHref('api-tokens')} />
 *
 * `run` rejects with `StepUpCancelledError` when the dialog is closed, and with the action's own
 * error for anything else.
 */
export function createStepUp() {
	let request = $state.raw<StepUpRequest | null>(null);
	let settle: { confirmed: () => void; cancelled: (reason: Error) => void } | null = null;

	function ask(wanted: StepUpRequest): Promise<void> {
		cancel();
		return new Promise((confirmed, cancelled) => {
			settle = { confirmed, cancelled };
			request = wanted;
		});
	}

	function close() {
		const waiting = settle;
		settle = null;
		request = null;
		return waiting;
	}

	function cancel() {
		close()?.cancelled(new StepUpCancelledError());
	}

	return {
		/** What the API accepts now; the dialog is open while this is set. */
		get request() {
			return request;
		},
		async run<T>(action: () => Promise<T>): Promise<T> {
			for (;;) {
				try {
					return await action();
				} catch (error) {
					const wanted = parseStepUpRequest(error);
					if (!wanted) throw error;
					await ask(wanted);
				}
			}
		},
		/** The proof was accepted: the waiting action runs again. */
		confirm() {
			close()?.confirmed();
		},
		cancel,
		/** The account changed in another tab, so the API now wants another kind of proof. */
		changeRequest(wanted: StepUpRequest) {
			if (settle) request = wanted;
		}
	};
}

export type StepUp = ReturnType<typeof createStepUp>;
