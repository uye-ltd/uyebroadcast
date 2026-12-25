import { useNow } from './use-now';

const DAY_MS = 86_400_000;

/** The UTC date of a moment as `YYYY-MM-DD`. */
export const dateOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** The first moment of a UTC date, in milliseconds. */
export const midnightOf = (date: string): number => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number): string =>
  dateOf(midnightOf(date) + days * DAY_MS);

/** How many days `to` is after `from`. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((midnightOf(to) - midnightOf(from)) / DAY_MS);

/** Whether the text is a date that exists, as `YYYY-MM-DD`. */
export function isDate(text: string): boolean {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(text) ? midnightOf(text) : Number.NaN;
  return !Number.isNaN(ms) && dateOf(ms) === text;
}

const words = (weekday: 'long' | 'short', month: 'long' | 'short') =>
  new Intl.DateTimeFormat('en-GB', { weekday, day: 'numeric', month, timeZone: 'UTC' });
const LONG = words('long', 'long');
const SHORT = words('short', 'short');

/** `Friday 25 December`. */
export const formatDate = (date: string): string => LONG.format(midnightOf(date)).replace(',', '');

/** `Fri 25 Dec`. */
export const formatShortDate = (date: string): string =>
  SHORT.format(midnightOf(date)).replace(',', '');

/** The month of a date as `YYYY-MM`. */
export const monthOf = (date: string): string => date.slice(0, 7);

export function addMonths(month: string, months: number): string {
  const moved = new Date(midnightOf(`${month}-01`));
  moved.setUTCMonth(moved.getUTCMonth() + months);
  return monthOf(moved.toISOString());
}

export const lastDayOf = (month: string): string => addDays(`${addMonths(month, 1)}-01`, -1);

/** 0 is Monday. */
export const weekdayOf = (date: string): number => (new Date(midnightOf(date)).getUTCDay() + 6) % 7;

const MONTH = new Intl.DateTimeFormat('en-GB', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `December 2026`. */
export const formatMonth = (month: string): string => MONTH.format(midnightOf(`${month}-01`));

/** Today in UTC. */
export const useToday = (): string => dateOf(useNow());
