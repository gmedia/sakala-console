import type { LegalDocumentState } from '$lib/api/resources/auth';
import { LEGAL_LINKS } from '$lib/config/project';

/** The page of each document this Console knows; the same links as the consent field. */
const DOCUMENT_LINKS: Record<string, string> = {
	terms: LEGAL_LINKS.terms,
	acceptable_use: LEGAL_LINKS.acceptableUse,
	privacy_notice: LEGAL_LINKS.privacy
};

export type LegalChange = { document: string; title: string; href?: string; changes: string[] };

export type LegalChanges = {
	/** Documents this account agreed to before, whose newer version waits for its agreement. */
	waiting: LegalChange[];
	/** Documents that changed and ask for nothing. */
	informed: LegalChange[];
};

/** An account without any record never knew an older version, so nothing changed for it. */
export function legalChanges(states: LegalDocumentState[]): LegalChanges {
	const withStatus = (status: string): LegalChange[] =>
		states
			.filter((state) => state.status === status && state.recorded_version !== null)
			.map(({ document, title, changes }) => ({
				document,
				title,
				href: DOCUMENT_LINKS[document],
				changes
			}));
	return { waiting: withStatus('needs_agreement'), informed: withStatus('changed') };
}

export type AcceptedVersions = { terms_version: string; acceptable_use_version: string };

/** The versions the list describes, so what is recorded is what was shown. */
export function acceptedVersions(states: LegalDocumentState[]): AcceptedVersions | undefined {
	const version = (document: string) =>
		states.find((state) => state.document === document)?.version;
	const terms = version('terms');
	const acceptableUse = version('acceptable_use');
	return terms && acceptableUse
		? { terms_version: terms, acceptable_use_version: acceptableUse }
		: undefined;
}
