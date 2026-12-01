import { Cron } from 'croner';
import cronstrue from 'cronstrue';
// Registers the Indonesian strings with the cronstrue instance above.
import 'cronstrue/locales/id.js';

/*
 * Reading cron expressions the way sakala-api does (SchedulePolicy, dragonmantank/cron-expression):
 * exactly five fields, no `@daily` macros, read in the schedule's timezone, and day-of-month and
 * day-of-week combined with OR as in Vixie cron. croner computes the slots and cronstrue writes the
 * sentence; this module only adds the API's own rules on top. The API stays the authority: it
 * checks the same things again when saving.
 */

/** Fields of an expression: minute, hour, day of month, month, day of week (SchedulePolicy::CRON_FIELDS). */
export const CRON_FIELD_COUNT = 5;

/** Slots the API compares to find the shortest gap (SchedulePolicy::INTERVAL_CHECK_SLOTS). */
export const INTERVAL_CHECK_SLOTS = 1000;

const MS_PER_MINUTE = 60_000;
/** cronstrue's locale and Intl's: Indonesian. */
const LOCALE = 'id';
const CLOCK_WITH_COLON = /\b(\d{2}):(\d{2})\b/g;

export type CronCheck =
	| { valid: true; expression: string }
	| { valid: false; reason: 'empty' | 'fields' | 'macro' | 'value' };

/** Collapses runs of spaces, as the API does before saving. */
export function normalizeCronExpression(expression: string): string {
	return expression.trim().replace(/\s+/g, ' ');
}

function cronOf(expression: string, timezone: string): Cron {
	return new Cron(expression, { timezone, paused: true, mode: '5-part', domAndDow: false });
}

/** Whether the API would accept the expression's shape. Says why not, for the message. */
export function checkCronExpression(expression: string): CronCheck {
	const normalized = normalizeCronExpression(expression);
	if (!normalized) return { valid: false, reason: 'empty' };
	if (normalized.startsWith('@')) return { valid: false, reason: 'macro' };
	if (normalized.split(' ').length !== CRON_FIELD_COUNT) return { valid: false, reason: 'fields' };
	try {
		cronOf(normalized, 'UTC');
	} catch {
		return { valid: false, reason: 'value' };
	}
	return { valid: true, expression: normalized };
}

/** The next `count` slots after `from`, as instants. Empty for an expression that never fires. */
export function nextCronRuns(
	expression: string,
	timezone: string,
	count: number,
	from: Date = new Date()
): Date[] {
	const check = checkCronExpression(expression);
	if (!check.valid) return [];
	try {
		return cronOf(check.expression, timezone).nextRuns(count, from);
	} catch {
		return [];
	}
}

/**
 * The shortest gap between two of the next slots, in minutes, as the API measures it against
 * `min_schedule_interval_minutes`. `null` when fewer than two slots come.
 */
export function shortestCronGapMinutes(
	expression: string,
	timezone: string,
	from: Date = new Date(),
	slots: number = INTERVAL_CHECK_SLOTS
): number | null {
	const runs = nextCronRuns(expression, timezone, slots, from);
	if (runs.length < 2) return null;
	let shortest = Infinity;
	for (let index = 1; index < runs.length; index += 1) {
		shortest = Math.min(shortest, runs[index].getTime() - runs[index - 1].getTime());
	}
	return Math.round(shortest / MS_PER_MINUTE);
}

/*
 * Saying a schedule in Indonesian.
 *
 * Why a layer over cronstrue instead of cronstrue alone: its `id` locale (3.46 here, and 3.53, the
 * newest on 2026-12-01) translates the English sentence word for word, so `3 * * * *` reads "Pada 3
 * menit melewati jam" and `0 8 1 * *` "Pada 08:00, pada hari 1 dalam sebulan". Its options
 * (`verbose`, `use24HourTimeFormat`) do not change those phrases, and a cronstrue locale can only
 * swap phrases, not reorder them into "Setiap hari pukul 02.03". So the shapes the presets offer and
 * most people type are said below from plain numbers, with day names and lists from Intl; anything
 * else (ranges of hours, months, names, uneven steps) still goes to cronstrue. cron.spec.ts pins
 * every shape and the fallback.
 */

const HOURS_PER_DAY = 24;
const MINUTES_PER_HOUR = 60;
const DAYS_PER_WEEK = 7;
const MS_PER_DAY = 86_400_000;
/** A Sunday (2023-01-01), cron's day of week 0, to name the days from. */
const A_SUNDAY = Date.UTC(2023, 0, 1);
const WHOLE_NUMBER = /^\d+$/;
const STEP = /^\*\/(\d+)$/;
const RANGE = /^(\d+)-(\d+)$/;
/** cronstrue's `id` locale writes "diantara"; the standard spelling is two words. */
const DIANTARA = /\bdiantara\b/g;

const weekdayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' });
const listFormat = new Intl.ListFormat(LOCALE, { type: 'conjunction' });

const twoDigits = (value: string | number) => String(Number(value)).padStart(2, '0');

/** `Senin`; 0 and 7 are both Sunday. */
function weekdayName(day: number): string {
	return weekdayFormat.format(new Date(A_SUNDAY + (day % DAYS_PER_WEEK) * MS_PER_DAY));
}

/** `Senin`, `Senin sampai Jumat`, `Senin dan Kamis`; null for names, steps, or a range that wraps. */
function weekdays(field: string): string | null {
	const parts: string[] = [];
	for (const item of field.split(',')) {
		const range = RANGE.exec(item);
		if (range) {
			const [from, to] = [Number(range[1]), Number(range[2])];
			if (from >= to) return null;
			parts.push(`${weekdayName(from)} sampai ${weekdayName(to)}`);
		} else if (WHOLE_NUMBER.test(item)) {
			parts.push(weekdayName(Number(item)));
		} else {
			return null;
		}
	}
	return listFormat.format(parts);
}

/** `1`, `1 dan 15`; null for anything but plain dates. */
function monthDays(field: string): string | null {
	const days = field.split(',');
	return days.every((day) => WHOLE_NUMBER.test(day))
		? listFormat.format(days.map((day) => String(Number(day))))
		: null;
}

/** A step that repeats evenly, so "setiap N" is true across the hour or the day boundary. */
function evenStep(field: string, period: number): number | null {
	const step = STEP.exec(field);
	if (!step) return null;
	const every = Number(step[1]);
	return every > 0 && period % every === 0 ? every : null;
}

/** The common shapes in plain Indonesian; null hands the expression to cronstrue. */
function commonShape(expression: string): string | null {
	const [minute, hour, dayOfMonth, month, dayOfWeek] = expression.split(' ');
	if (month !== '*') return null;
	const everyDay = dayOfMonth === '*' && dayOfWeek === '*';

	if (hour === '*' && everyDay) {
		if (minute === '*') return 'Setiap menit';
		const everyMinutes = evenStep(minute, MINUTES_PER_HOUR);
		if (everyMinutes !== null) {
			return everyMinutes === 1 ? 'Setiap menit' : `Setiap ${everyMinutes} menit`;
		}
		return WHOLE_NUMBER.test(minute) ? `Setiap jam, pada menit ke-${twoDigits(minute)}` : null;
	}
	if (!WHOLE_NUMBER.test(minute)) return null;

	const everyHours = evenStep(hour, HOURS_PER_DAY);
	if (everyHours !== null && everyDay) {
		const every = everyHours === 1 ? 'Setiap jam' : `Setiap ${everyHours} jam`;
		return `${every}, pada menit ke-${twoDigits(minute)}`;
	}
	if (!WHOLE_NUMBER.test(hour)) return null;

	const time = `pukul ${twoDigits(hour)}.${twoDigits(minute)}`;
	if (everyDay) return `Setiap hari ${time}`;
	// Both day fields set means either one (Vixie cron's OR); cronstrue already says "dan pada".
	if (dayOfMonth === '*') {
		const days = weekdays(dayOfWeek);
		return days ? `Setiap ${days} ${time}` : null;
	}
	if (dayOfWeek === '*') {
		const days = monthDays(dayOfMonth);
		return days ? `Setiap bulan tanggal ${days} ${time}` : null;
	}
	return null;
}

/**
 * `Setiap hari pukul 02.30`, `Setiap jam, pada menit ke-03`. Other shapes in cronstrue's words,
 * with its `02:30` written `02.30` like every other time on the page. `null` when neither can read it.
 */
export function describeCron(expression: string): string | null {
	const check = checkCronExpression(expression);
	if (!check.valid) return null;
	const common = commonShape(check.expression);
	if (common) return common;
	try {
		return cronstrue
			.toString(check.expression, {
				locale: LOCALE,
				use24HourTimeFormat: true,
				throwExceptionOnParseError: true
			})
			.replace(CLOCK_WITH_COLON, '$1.$2')
			.replace(DIANTARA, 'di antara');
	} catch {
		return null;
	}
}
