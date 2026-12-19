// Calendar dates as `YYYY-MM-DD`, with no time zone: what Edm.Date holds.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function iso(year: number, month: number, day: number): string | undefined {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return undefined;
  return d.toISOString().slice(0, 10);
}

/** How a date is written in a field's input. */
export type DateFormat = "medium" | "short" | "iso";

/**
 * A date as written: "7 Oct 2026" (`medium`, the default), "7 Oct 26"
 * (`short`) or `2026-10-07` (`iso`). Other text unchanged. Month names are
 * ours, the same in every engine.
 *
 * With `regional`, `short` and `medium` follow that locale's order and month
 * name for the stored day, in any time zone. A locale that writes its months
 * only as numbers keeps the default style, so day and month never read
 * ambiguously. `iso` is unchanged.
 */
export function formatDate(value: string, format: DateFormat = "medium", regional?: { readonly locale: string }): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return value;
  if (format !== "iso" && regional) {
    const text = regionalDate(Number(m[1]), Number(m[2]), Number(m[3]), format, regional.locale);
    if (text !== undefined) return text;
  }
  switch (format) {
    case "iso":
      return value;
    case "short":
      return `${Number(m[3])} ${SHORT[Number(m[2]) - 1]} ${m[1]!.slice(2)}`;
    case "medium":
      return `${Number(m[3])} ${SHORT[Number(m[2]) - 1]} ${m[1]}`;
  }
}

const REGIONAL = new Map<string, Intl.DateTimeFormat | null>();

/** The day in `locale`'s words, or `undefined` when its month is only a number. */
function regionalDate(year: number, month: number, day: number, format: "short" | "medium", locale: string): string | undefined {
  const key = `${locale}|${format}`;
  let writer = REGIONAL.get(key);
  if (writer === undefined) {
    try {
      writer = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: format === "short" ? "2-digit" : "numeric", timeZone: "UTC", calendar: "gregory" });
      // A month written only as digits is acceptable when a month marker such as 月 follows it.
      const parts = writer.formatToParts(Date.UTC(2026, 8, 7));
      const at = parts.findIndex((p) => p.type === "month");
      if (/^\p{Nd}+$/u.test(parts[at]?.value ?? "") && !/\p{L}/u.test(parts[at + 1]?.value ?? "")) writer = null;
    } catch {
      writer = null;
    }
    REGIONAL.set(key, writer);
  }
  if (!writer) return undefined;
  const time = new Date(0);
  time.setUTCFullYear(year, month - 1, day);
  return writer.format(time);
}

/** Whether text is a real `YYYY-MM-DD` calendar date. */
export function isIsoDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split("-").map(Number) as [number, number, number];
  return iso(y, m, d) === text;
}

/**
 * A typed date: `2026-10-07`, `7/10/2026` (day first), `7 Oct 2026`,
 * `Oct 7 2026`, or `7 Oct` (this year). `undefined` when it isn't one.
 */
export function parseDate(text: string, thisYear: number): string | undefined {
  const t = text.trim().toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ");
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t);
  if (m) return iso(year(m[3]!), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2}) ([a-z]+)\.?(?: (\d{2}|\d{4}))?$/.exec(t);
  if (m) return byName(m[2]!, Number(m[1]), m[3] ? year(m[3]) : thisYear);
  m = /^([a-z]+)\.? (\d{1,2})(?: (\d{2}|\d{4}))?$/.exec(t);
  if (m) return byName(m[1]!, Number(m[2]), m[3] ? year(m[3]) : thisYear);
  return undefined;
}

function year(text: string): number {
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

function byName(name: string, day: number, y: number): string | undefined {
  const month = MONTHS.indexOf(name.slice(0, 3));
  return month < 0 ? undefined : iso(y, month + 1, day);
}

/** Adds days, months (clamped to the month's end) or years. */
export function shift(value: string, by: { days?: number; months?: number; years?: number }): string {
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  if (by.days) return new Date(Date.UTC(y, m - 1, d + by.days)).toISOString().slice(0, 10);
  const months = (by.months ?? 0) + (by.years ?? 0) * 12;
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(first.getUTCFullYear(), first.getUTCMonth() + 1, Math.min(d, last))!;
}

/** The first and last day of `value`'s week, for a week starting on `weekStart` (1 Monday to 7 Sunday). */
export function weekBounds(value: string, weekStart = 1): [string, string] {
  const day = (new Date(`${value}T12:00:00Z`).getUTCDay() + 7 - (weekStart % 7)) % 7;
  return [shift(value, { days: -day }), shift(value, { days: 6 - day })];
}

/** The weeks of `value`'s month from `weekStart` (1 Monday to 7 Sunday), padded with the days of the months either side (the calendar leaves those blank). */
export function monthWeeks(value: string, weekStart = 1): string[][] {
  const first = `${value.slice(0, 7)}-01`;
  let day = weekBounds(first, weekStart)[0];
  const weeks: string[][] = [];
  do {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(day);
      day = shift(day, { days: 1 });
    }
    weeks.push(week);
  } while (day.slice(0, 7) === value.slice(0, 7));
  return weeks;
}

let now = () => Date.now();

/** Sets where "today" comes from without a data context: an app with its own clock (frozen in tests) passes it here. */
export function setClock(clock: () => number): void {
  now = clock;
}

/**
 * Today as `YYYY-MM-DD`: in the context's day zone when there is a context,
 * the same day its relative dates mean, otherwise in UTC by `setClock`.
 */
export function today(ctx?: { readonly dayChanged: { readonly value: string } }): string {
  return ctx ? ctx.dayChanged.value : new Date(now()).toISOString().slice(0, 10);
}
