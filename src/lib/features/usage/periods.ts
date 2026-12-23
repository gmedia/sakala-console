import type { PilotLimits } from '$lib/api/resources/pilot-limits';

/** The query parameter of the Pemakaian page: how many days back, today included. */
export const USAGE_PERIOD_PARAM = 'periode';

/** What the API answers without dates, so that one is asked for without any. */
export const DEFAULT_USAGE_PERIOD = 30;
const USAGE_PERIODS = [7, DEFAULT_USAGE_PERIOD, 90] as const;
export type UsagePeriod = (typeof USAGE_PERIODS)[number];

export type UsageMetering = NonNullable<PilotLimits['usage_metering']>;

/** The shortest month, so a period offered never reaches past what the server still keeps. */
const DAYS_PER_MONTH_AT_LEAST = 28;

/** The periods this server answers: none longer than one read may be, or than it keeps. */
export function usagePeriods(metering: UsageMetering): UsagePeriod[] {
	const longest = Math.min(
		metering.max_period_days,
		metering.retention_months * DAYS_PER_MONTH_AT_LEAST
	);
	return USAGE_PERIODS.filter((days) => days <= longest);
}

export function readUsagePeriod(search: URLSearchParams): UsagePeriod {
	const days = Number(search.get(USAGE_PERIOD_PARAM));
	return USAGE_PERIODS.find((period) => period === days) ?? DEFAULT_USAGE_PERIOD;
}

const wibDay = new Intl.DateTimeFormat('en-CA', {
	timeZone: 'Asia/Jakarta',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});

/** The first WIB day of a period that ends today, or `undefined` for the API's own default. */
export function periodStart(days: UsagePeriod, now: Date = new Date()): string | undefined {
	if (days === DEFAULT_USAGE_PERIOD) return undefined;
	const start = new Date(`${wibDay.format(now)}T00:00:00Z`);
	start.setUTCDate(start.getUTCDate() - (days - 1));
	return start.toISOString().slice(0, 10);
}

/**
 * Whether the API has the Pemakaian endpoints at all: `usage_metering` came in the same release.
 * With it but switched off, the page shows current use against the limits only.
 */
export function usageAvailable(
	limits: Pick<PilotLimits, 'usage_metering'> | null | undefined
): boolean {
	return limits?.usage_metering !== undefined;
}
