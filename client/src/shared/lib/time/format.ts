/** Minutes in a day; also the end of a day, written `24:00`. */
export const MINUTES_IN_DAY = 1440;

const pad = (value: number): string => String(value).padStart(2, '0');

/** Formats minutes from midnight as `HH:MM`. */
export function formatTimeOfDay(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Reads `9`, `930`, `0930`, or `9:30` as minutes from midnight; `null` if it is not a time. */
export function parseTimeOfDay(text: string): number | null {
  const match = /^(\d{1,2})(?:[:. ]?(\d{2}))?$/.exec(text.trim());
  if (match === null) {
    return null;
  }
  const hours = Number(match[1]);
  const rest = Number(match[2] ?? 0);
  const minutes = hours * 60 + rest;
  return rest < 60 && minutes <= MINUTES_IN_DAY ? minutes : null;
}

/** Formats a length in milliseconds as `M:SS`, or `H:MM:SS` from an hour. */
export function formatDuration(ms: number): string {
  const total = Math.round(Math.abs(ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = pad(total % 60);
  return hours > 0
    ? `${String(hours)}:${pad(minutes)}:${seconds}`
    : `${String(minutes)}:${seconds}`;
}
