import { parseStepUpMethods } from '$lib/api/resources/two-factor';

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
	let methods = $state<string[] | null>(null);
	let settle: { confirmed: () => void; cancelled: (reason: Error) => void } | null = null;

	function ask(accepted: string[]): Promise<void> {
		cancel();
		return new Promise((confirmed, cancelled) => {
			settle = { confirmed, cancelled };
			methods = accepted;
		});
	}

	function close() {
		const waiting = settle;
		settle = null;
		methods = null;
		return waiting;
	}

	function cancel() {
		close()?.cancelled(new StepUpCancelledError());
	}

	return {
		/** What the API accepts now; the dialog is open while this is set. */
		get methods() {
			return methods;
		},
		async run<T>(action: () => Promise<T>): Promise<T> {
			for (;;) {
				try {
					return await action();
				} catch (error) {
					const accepted = parseStepUpMethods(error);
					if (!accepted) throw error;
					await ask(accepted);
				}
			}
		},
		/** The proof was accepted: the waiting action runs again. */
		confirm() {
			close()?.confirmed();
		},
		cancel,
		/** The account changed in another tab, so the API now wants another kind of proof. */
		changeMethods(accepted: string[]) {
			if (settle) methods = accepted;
		}
	};
}

export type StepUp = ReturnType<typeof createStepUp>;
