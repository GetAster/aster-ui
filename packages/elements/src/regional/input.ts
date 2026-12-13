import { iso } from "../date/dates.ts";

/**
 * Paired display and parsing for typed numbers and dates under one locale.
 * Each pair reads back exactly what it writes; text it can't read
 * unambiguously is refused rather than guessed.
 */

/** Characters that only steer bidirectional layout; typed or pasted text may carry them. */
const BIDI_MARKS = /[‎‏؜]/g;
const SPACES = /[   ]/g;

interface NumberSymbols {
  readonly decimal: string;
  readonly group: string;
  /** Group sizes, least significant first: `[3]`, or `[3, 2]` for 12,34,567. */
  readonly grouping: readonly number[];
  /** The locale's digits, zero to nine. */
  readonly digits: readonly string[];
}

const NUMBER_SYMBOLS = new Map<string, NumberSymbols>();

function numberSymbols(locale: string): NumberSymbols {
  let symbols = NUMBER_SYMBOLS.get(locale);
  if (symbols) return symbols;
  const parts = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, useGrouping: true }).formatToParts(1234567.5);
  const decimal = parts.find(p => p.type === "decimal")?.value ?? ".";
  const group = parts.find(p => p.type === "group")?.value ?? ",";
  const integers = parts.filter(p => p.type === "integer").map(p => p.value.length);
  const grouping = integers.length > 2 && integers[integers.length - 2] !== integers[integers.length - 1]
    ? [integers[integers.length - 1]!, integers[integers.length - 2]!]
    : [integers[integers.length - 1] ?? 3];
  const plain = new Intl.NumberFormat(locale, { useGrouping: false });
  const digits = Array.from({ length: 10 }, (_, d) => plain.format(d));
  symbols = { decimal, group: group.replace(SPACES, " "), grouping, digits };
  NUMBER_SYMBOLS.set(locale, symbols);
  return symbols;
}

function asciiDigits(text: string, digits: readonly string[]): string {
  if (digits[0] === "0") return text;
  return [...text].map(c => { const d = digits.indexOf(c); return d < 0 ? c : String(d); }).join("");
}

function groupedCorrectly(groups: readonly string[], grouping: readonly number[]): boolean {
  if (groups.some(g => !/^\d+$/.test(g))) return false;
  const [first = 3, rest = first] = grouping;
  for (let i = groups.length - 1, n = 0; i > 0; i--, n++) {
    if (groups[i]!.length !== (n === 0 ? first : rest)) return false;
  }
  const lead = groups[0]!.length;
  return lead >= 1 && lead <= (groups.length > 1 ? (groups.length === 2 ? first : rest) : Infinity);
}

/**
 * Reads a typed number written the way `locale` writes numbers, with or
 * without grouping, as plain ASCII text such as `"-1234.5"`; `undefined`
 * when its punctuation can't be read one way only (a separator in the wrong
 * place, two decimal marks, an unknown character).
 */
export function readNumber(text: string, locale: string): string | undefined {
  const { decimal, group, grouping, digits } = numberSymbols(locale);
  let t = asciiDigits(text.replace(BIDI_MARKS, "").replace(SPACES, " ").trim(), digits);
  let sign = "";
  const minus = /^[-−]/.exec(t);
  if (minus) { sign = "-"; t = t.slice(minus[0].length).trimStart(); }
  if (!t) return undefined;
  const pieces = t.split(decimal);
  if (pieces.length > 2) return undefined;
  const [whole, fraction] = pieces as [string, string | undefined];
  if (fraction !== undefined && !/^\d*$/.test(fraction)) return undefined;
  const groups = whole.split(group);
  if (whole === "" && !fraction) return undefined;
  if (whole !== "" && !groupedCorrectly(groups, grouping)) return undefined;
  const integer = groups.join("") || "0";
  return `${sign}${integer}${fraction ? `.${fraction}` : ""}`;
}

/** Writes plain ASCII number text (`"-1234.50"`) for editing in `locale`: its digits and decimal mark, no grouping, every digit kept. */
export function writeNumber(text: string, locale: string): string {
  const { decimal, digits } = numberSymbols(locale);
  return [...text].map(c => c === "." ? decimal : /\d/.test(c) ? digits[Number(c)]! : c === "-" ? "-" : c).join("");
}

type DatePart = "day" | "month" | "year";

interface DateSymbols {
  /** The parts' order when the month is a number, and when it is a name; they can differ (`2006-11-23` but `23 nov. 2006`). */
  readonly order: readonly DatePart[];
  readonly namedOrder: readonly DatePart[];
  readonly format: Intl.DateTimeFormat;
  /** Month names and abbreviations, lowercase and without abbreviation marks, by month number. */
  readonly months: ReadonlyMap<string, number>;
  /** Month names of more than one word or with a number ("كانون ٢", "كانون الثاني"), longest first, normalised as by `phraseText`. */
  readonly phrases: readonly (readonly [string, number])[];
  /** Words the locale writes around dates ("de", "г", "thg", "年"), which carry no value. */
  readonly literals: ReadonlySet<string>;
  readonly digits: readonly string[];
}

const DATE_SYMBOLS = new Map<string, DateSymbols>();
const ENGLISH = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

// Regions whose week starts on Sunday or Saturday, for engines without Intl week data.
const SUNDAY = new Set(["AG", "AS", "BD", "BR", "BS", "BT", "BW", "BZ", "CA", "CN", "CO", "DM", "DO", "ET", "GT", "GU", "HK", "HN", "ID", "IL", "IN", "JM", "JP", "KE", "KH", "KR", "LA", "MH", "MM", "MO", "MT", "MX", "MZ", "NI", "NP", "PA", "PE", "PH", "PK", "PR", "PT", "PY", "SA", "SG", "SV", "TH", "TT", "TW", "UM", "US", "VE", "VI", "WS", "YE", "ZA", "ZW"]);
const SATURDAY = new Set(["AE", "AF", "BH", "DJ", "DZ", "EG", "IQ", "IR", "JO", "KW", "LY", "OM", "QA", "SD", "SY"]);

/** The first day of the week in `locale`: 1 for Monday through 7 for Sunday. */
export function weekStart(locale: string): number {
  const tag = new Intl.Locale(locale);
  const info = (tag as unknown as { getWeekInfo?(): { firstDay: number }; weekInfo?: { firstDay: number } });
  const first = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay;
  if (first) return first;
  const region = tag.maximize().region ?? "";
  return SUNDAY.has(region) ? 7 : SATURDAY.has(region) ? 6 : 1;
}

/** Lowercase words and numbers in typed text, with abbreviation marks (a full stop or geresh after a letter or its vowel sign) removed. */
function words(text: string, locale: string): string[] {
  return text.toLocaleLowerCase(locale).replace(/(?<=[\p{L}\p{M}])[.\u05f3']/gu, "").match(/[\p{L}\p{M}]+|\d+/gu) ?? [];
}

/** Text as month phrases are matched: ASCII digits, lowercase, no abbreviation marks, single spaces. */
function phraseText(text: string, locale: string, digits: readonly string[]): string {
  return asciiDigits(text.replace(BIDI_MARKS, ""), digits).toLocaleLowerCase(locale).replace(/(?<=[\p{L}\p{M}])[.\u05f3']/gu, "").replace(/[\s\u00a0\u202f]+/gu, " ").trim();
}

function dateSymbols(locale: string): DateSymbols {
  let symbols = DATE_SYMBOLS.get(locale);
  if (symbols) return symbols;
  const numberingSystem = new Intl.NumberFormat(locale).resolvedOptions().numberingSystem;
  const format = new Intl.DateTimeFormat(locale, { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC", calendar: "gregory", numberingSystem });
  const sample = Date.UTC(2006, 10, 23);
  const partsOf = (writer: Intl.DateTimeFormat) => writer.formatToParts(sample).flatMap(p => p.type === "day" || p.type === "month" || p.type === "year" ? [p.type] : []);
  const order = partsOf(format);
  const named = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC", calendar: "gregory" });
  // A locale with no month names gets formatDate's default "7 Oct 2026", so names read day first.
  const namedOrder = /^\p{Nd}+$/u.test(named.formatToParts(sample).find(p => p.type === "month")?.value ?? "") ? ["day", "month", "year"] as const : partsOf(named);
  const plain = new Intl.NumberFormat(locale, { useGrouping: false });
  const digits = Array.from({ length: 10 }, (_, d) => plain.format(d));
  const names = new Map<string, Set<number>>();
  const phraseMonths = new Map<string, Set<number>>();
  const literals = new Set<string>();
  for (const month of ["long", "short", "numeric"] as const) {
    for (const year of ["numeric", "2-digit"] as const) {
      const writer = new Intl.DateTimeFormat(locale, { day: "numeric", month, year, timeZone: "UTC", calendar: "gregory" });
      for (let m = 0; m < 12; m++) {
        for (const part of writer.formatToParts(Date.UTC(2006, m, 15))) {
          if (part.type === "month" && month !== "numeric") {
            for (const word of words(part.value, locale)) if (!/^\d+$/.test(word)) names.set(word, (names.get(word) ?? new Set()).add(m + 1));
            const phrase = phraseText(part.value, locale, digits);
            if (/\p{L}/u.test(phrase) && /[\s\d]/.test(phrase)) phraseMonths.set(phrase, (phraseMonths.get(phrase) ?? new Set()).add(m + 1));
          }
          if (part.type === "literal") for (const word of words(part.value, locale)) if (!/^\d+$/.test(word)) literals.add(word);
        }
      }
    }
  }
  // A word written with every month ("月", "thg") is a marker, not a name.
  const months = new Map<string, number>();
  for (const [word, found] of names) {
    if (found.size === 1) months.set(word, [...found][0]!);
    else literals.add(word);
  }
  ENGLISH.forEach((name, m) => { if (!months.has(name)) months.set(name, m + 1); if (!months.has(name.slice(0, 3))) months.set(name.slice(0, 3), m + 1); });
  const phrases = [...phraseMonths].flatMap(([phrase, found]) => found.size === 1 ? [[phrase, [...found][0]!] as const] : []).sort((a, b) => b[0].length - a[0].length);
  symbols = { order, namedOrder, format, months, phrases, literals, digits };
  DATE_SYMBOLS.set(locale, symbols);
  return symbols;
}

/** A calendar date (`YYYY-MM-DD`) as `locale` writes it in numbers, for editing: `23/11/2006`, `23.11.2006`, `11/23/2006`. */
export function writeDate(value: string, locale: string): string {
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const time = new Date(0);
  time.setUTCFullYear(y, m - 1, d);
  return dateSymbols(locale).format.format(time).replace(BIDI_MARKS, "");
}

/** A two-digit year is the one with those digits from 80 years before `thisYear` to 19 after. */
function fullYear(text: string, thisYear: number): number {
  if (text.length > 2) return Number(text);
  const year = thisYear - (thisYear % 100) + Number(text);
  return year > thisYear + 19 ? year - 100 : year < thisYear - 80 ? year + 100 : year;
}

/**
 * Reads a typed calendar date under `locale`: ISO `2006-11-23`; numbers in
 * the locale's order with any punctuation between them, the year optional
 * (`thisYear`), and a two-digit year from 80 years before to 19 after it; or a day and a month
 * name in the locale's language or English, which also reads back whatever
 * `formatDate` writes for the locale. A four-digit number is always the
 * year. `undefined` when it isn't a real date read one way only.
 */
export function readDate(text: string, locale: string, thisYear: number): string | undefined {
  const { order, namedOrder, months, phrases, literals, digits } = dateSymbols(locale);
  let plain = asciiDigits(text.replace(BIDI_MARKS, "").trim(), digits);
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(plain);
  if (isoMatch) return iso(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  // A month name of several words or with a number is found whole first, since its parts can belong to other months.
  let phraseMonth: number | undefined;
  plain = phraseText(plain, locale, digits);
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const suffix = literals.size ? `(?:${[...literals].map(escape).join("|")})?` : "";
  for (const [phrase, m] of phrases) {
    const at = new RegExp(`(?<![\\p{L}\\p{M}\\d])${escape(phrase)}(?=${suffix}(?![\\p{L}\\p{M}\\d]))`, "u").exec(plain);
    if (!at) continue;
    phraseMonth = m;
    plain = `${plain.slice(0, at.index)} ${plain.slice(at.index + phrase.length)}`;
    break;
  }
  // A filler word may be written onto either end of the month name (Hebrew "בנוב׳" is "ב" and "נוב׳"; Kurdish "ئازاری" is "ئازار" and "ی").
  const tokens = words(plain, locale).filter(word => !literals.has(word)).map(word => {
    if (months.has(word) || /^\d+$/.test(word)) return word;
    for (const literal of literals) {
      if (word.startsWith(literal) && months.has(word.slice(literal.length))) return word.slice(literal.length);
      if (word.endsWith(literal) && months.has(word.slice(0, -literal.length))) return word.slice(0, -literal.length);
    }
    return word;
  });
  const month = tokens.flatMap((word, i) => months.has(word) ? [i] : []);
  if (month.length + (phraseMonth === undefined ? 0 : 1) > 1 || tokens.some((word, i) => !/^\d+$/.test(word) && i !== month[0])) return undefined;
  const numbers = tokens.filter((_, i) => i !== month[0]);
  const named = phraseMonth ?? (month.length ? months.get(tokens[month[0]!]!) : undefined);
  // The parts the numbers stand for, in the locale's order; a four-digit number is the year wherever it is.
  const parts = named === undefined ? order : namedOrder.filter(part => part !== "month");
  const at: { day?: string | undefined; month?: string | undefined; year?: string | undefined } = {};
  if (named !== undefined) at.month = String(named);
  const four = numbers.findIndex(n => n.length === 4);
  if (numbers.length === parts.length) parts.forEach((part, i) => { at[part] = numbers[i]; });
  else if (numbers.length === parts.length - 1) parts.filter(part => part !== "year").forEach((part, i) => { at[part] = numbers[i]; });
  else return undefined;
  if (four >= 0 && at.year !== numbers[four]) {
    if (numbers.length !== 2 || named === undefined) return undefined;
    at.year = numbers[four];
    at.day = numbers[1 - four];
  }
  const { day, year } = at;
  if (!day || !at.month || day.length > 2 || (year !== undefined && year.length !== 2 && year.length !== 4)) return undefined;
  return iso(year === undefined ? thisYear : fullYear(year, thisYear), Number(at.month), Number(day));
}
