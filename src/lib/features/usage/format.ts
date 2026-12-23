/**
 * Usage in words people use: hours and minutes, never container-minutes. The API's figures are
 * minutes and seconds; everything here takes seconds.
 */

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
export const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;

/** From here the minutes add nothing: `1.025 jam`, not `1.024 jam 40 menit`. */
const WHOLE_HOURS_FROM = 100;
/** Below this a duration keeps its seconds: `3 menit 7 detik`. */
const SECONDS_UNTIL_MINUTES = 10;

const countFormat = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function formatCount(value: number): string {
	return countFormat.format(value);
}

const withRest = (whole: string, rest: number, unit: string) =>
	rest > 0 ? `${whole} ${rest} ${unit}` : whole;

/** `47 detik`, `3 menit 7 detik`, `42 menit`, `23 jam 58 menit`, `1.025 jam`. */
export function formatUsageTime(totalSeconds: number): string {
	const seconds = Math.max(0, Math.round(totalSeconds));
	if (seconds === 0) return '0 menit';
	if (seconds < SECONDS_PER_MINUTE) return `${seconds} detik`;
	if (seconds < SECONDS_UNTIL_MINUTES * SECONDS_PER_MINUTE) {
		return withRest(
			`${Math.floor(seconds / SECONDS_PER_MINUTE)} menit`,
			seconds % SECONDS_PER_MINUTE,
			'detik'
		);
	}
	const minutes = Math.round(seconds / SECONDS_PER_MINUTE);
	if (minutes < MINUTES_PER_HOUR) return `${minutes} menit`;
	const hours = Math.floor(minutes / MINUTES_PER_HOUR);
	if (hours < WHOLE_HOURS_FROM)
		return withRest(`${hours} jam`, minutes % MINUTES_PER_HOUR, 'menit');
	return `${formatCount(Math.round(seconds / SECONDS_PER_HOUR))} jam`;
}

const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;
const oneDecimal = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

/**
 * More hours than a day has reads as a mistake until it is said as containers: `3,5 container
 * menyala seharian`. `null` for a day that needs no such help.
 */
export function asWholeDayContainers(seconds: number): string | null {
	return seconds > SECONDS_PER_DAY
		? `${oneDecimal.format(seconds / SECONDS_PER_DAY)} container menyala seharian`
		: null;
}

/** The same steps shortened for an axis, where only whole units are ever ticked: `24 jam`, `10 mnt`. */
export function formatAxisDuration(seconds: number): string {
	if (seconds === 0) return '0';
	if (seconds >= SECONDS_PER_HOUR) return `${formatCount(seconds / SECONDS_PER_HOUR)} jam`;
	if (seconds >= SECONDS_PER_MINUTE) return `${formatCount(seconds / SECONDS_PER_MINUTE)} mnt`;
	return `${formatCount(seconds)} dtk`;
}

/** What the time axis may tick at: whole seconds, minutes, hours, and days written in hours. */
export const DURATION_AXIS_STEPS: readonly number[] = [
	...[1, 5, 10, 30],
	...[1, 2, 5, 10, 20, 30].map((minutes) => minutes * SECONDS_PER_MINUTE),
	...[1, 2, 4, 6, 12, 24, 48, 120, 240, 480, 1_200, 2_400, 4_800, 12_000, 24_000].map(
		(hours) => hours * SECONDS_PER_HOUR
	)
];

/** A WIB day has no time in it, so it is read and written in UTC and never shifts. */
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const shortDay = new Intl.DateTimeFormat('id-ID', {
	day: 'numeric',
	month: 'short',
	timeZone: 'UTC'
});
const longDay = new Intl.DateTimeFormat('id-ID', {
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});
const dayOfMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', timeZone: 'UTC' });

/** `9 Jan`. */
export const formatDay = (day: string) => shortDay.format(asDate(day));
/** `Sabtu, 9 Januari 2027`. */
export const formatLongDay = (day: string) => longDay.format(asDate(day));

const DAY_MS = 24 * 60 * 60 * 1_000;

/** Past this many stretches the days are counted instead of named. */
const MAX_NAMED_STRETCHES = 4;

const listFormat = new Intl.ListFormat('id-ID', { type: 'conjunction' });

/** `9 dan 25 Jan` style lists: `17–18 Jan, 25 Jan, dan 2 Feb`; `12 hari` when there are many. */
export function formatDays(days: readonly string[]): string {
	const stretches: [first: string, last: string][] = [];
	for (const day of [...days].sort()) {
		const current = stretches.at(-1);
		if (current && asDate(day).getTime() - asDate(current[1]).getTime() === DAY_MS) {
			current[1] = day;
		} else {
			stretches.push([day, day]);
		}
	}
	if (stretches.length > MAX_NAMED_STRETCHES) return `${formatCount(days.length)} hari`;
	return listFormat.format(
		stretches.map(([first, last]) => {
			if (first === last) return formatDay(first);
			const sameMonth = first.slice(0, 7) === last.slice(0, 7);
			return `${sameMonth ? dayOfMonth.format(asDate(first)) : formatDay(first)}–${formatDay(last)}`;
		})
	);
}
