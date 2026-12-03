/** Ids and dates as the mockup writes them (en-GB). */
import { messages } from "../messages";

const WHOLE = 12;
const CUT = 8;

/** An id up to 12 characters whole; a longer one cut to 8 (design §6). */
export function shortId(id: string): string {
  return id.length <= WHOLE ? id : id.slice(0, CUT);
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayMonthYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const storedDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "long" });
const month = new Intl.DateTimeFormat("en-GB", { month: "long" });

/** How long ago a moment was; older than a week, its date. A future moment reads as now. */
export function timeAgo(iso: string, now: Date): string {
  const then = new Date(iso);
  const seconds = (now.getTime() - then.getTime()) / 1000;
  const { time } = messages;
  if (seconds < MINUTE) return time.justNow();
  if (seconds < HOUR) return time.minutesAgo(Math.floor(seconds / MINUTE));
  if (seconds < DAY) return time.hoursAgo(Math.floor(seconds / HOUR));
  if (seconds < 2 * DAY) return time.yesterday();
  if (seconds < 7 * DAY) return time.daysAgo(Math.floor(seconds / DAY));
  return (then.getFullYear() === now.getFullYear() ? dayMonth : dayMonthYear).format(then);
}

/** A stored calendar date (`2026-12-02`) as "2 Dec", whatever the browser's time zone. */
export function formatDay(isoDate: string): string {
  return storedDay.format(new Date(`${isoDate}T00:00:00Z`));
}

/** "Thursday, 3 December". */
export function longDate(date: Date): string {
  return `${weekday.format(date)}, ${date.getDate()} ${month.format(date)}`;
}
