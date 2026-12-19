// Calendar days in a named time zone, from Intl alone (no Temporal needed).

const DAY = 86_400_000;
const PARTS = new Map<string, Intl.DateTimeFormat>();

function parts(zone: string): Intl.DateTimeFormat {
  let f = PARTS.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone, hourCycle: "h23", calendar: "gregory", numberingSystem: "latn",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    PARTS.set(zone, f);
  }
  return f;
}

/** The wall-clock fields of `at` in `zone`. */
function wall(at: number, zone: string): { y: number; m: number; d: number; h: number; mi: number; s: number } {
  const out: Record<string, number> = {};
  for (const p of parts(zone).formatToParts(at)) if (p.type !== "literal" && p.type !== "era") out[p.type] = Number(p.value);
  // Years before 1 come back as positive years with an era; Edm values here are AD.
  return { y: out.year!, m: out.month!, d: out.day!, h: out.hour!, mi: out.minute!, s: out.second! };
}

/** `zone`'s offset from UTC at `at`, in milliseconds (east positive). */
export function zoneOffset(at: number, zone: string): number {
  if (zone === "UTC") return 0;
  const w = wall(at, zone);
  const asUtc = Date.UTC(w.y, w.m - 1, w.d, w.h, w.mi, w.s);
  return asUtc - (at - (((at % 1000) + 1000) % 1000));
}

/** The calendar day (`YYYY-MM-DD`) that `at` falls on in `zone`. */
export function dayOf(at: number, zone: string): string {
  if (zone === "UTC") return new Date(at).toISOString().slice(0, 10);
  const w = wall(at, zone);
  return `${String(w.y).padStart(4, "0")}-${String(w.m).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

/**
 * The first instant of `day` in `zone`: its midnight, or, where the clocks
 * skip midnight, the first moment that exists that day.
 */
export function startOfDay(day: string, zone: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const midnight = Date.UTC(y, m - 1, d);
  if (zone === "UTC") return midnight;
  // Two passes settle the offset in force at local midnight; a third covers a change in between.
  let at = midnight - zoneOffset(midnight, zone);
  for (let i = 0; i < 2; i++) at = midnight - zoneOffset(at, zone);
  if (dayOf(at, zone) === day && dayOf(at - 1, zone) !== day) return at;
  // Midnight doesn't exist (or the guess landed wrong): search the day's first instant by the hour, then bisect.
  let lo = midnight - 15 * 3_600_000, hi = midnight + 15 * 3_600_000;
  while (dayOf(lo, zone) >= day) lo -= 3_600_000;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayOf(mid, zone) < day) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** Throws a `RangeError` unless `zone` is `"UTC"` or a time zone the runtime knows. */
export function checkZone(zone: string): string {
  if (zone !== "UTC") parts(zone);
  return zone;
}

/** `at` as wall-clock time in `zone`, expressed as milliseconds of a UTC date with the same fields. */
export function toWall(at: number, zone: string): number {
  return at + zoneOffset(at, zone);
}

/**
 * The instant showing wall time `wall` in `zone`. A time that occurs twice
 * (clocks going back) is its earlier occurrence; a time that doesn't exist
 * (clocks going forward) moves later by the length of the gap.
 */
export function fromWall(wall: number, zone: string): number {
  if (zone === "UTC") return wall;
  const before = zoneOffset(wall - DAY, zone), after = zoneOffset(wall + DAY, zone);
  const fits = [wall - before, wall - after].filter((t) => zoneOffset(t, zone) === wall - t);
  if (fits.length) return Math.min(...fits);
  return wall - before;
}

/** `day` moved by whole calendar days. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) + days * DAY).toISOString().slice(0, 10);
}
