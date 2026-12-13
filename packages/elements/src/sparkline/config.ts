import type { PresentationTone } from "../grid/appearance.ts";
import { defineMessages } from "../messages/messages.ts";

export const SPARKLINE_TEXT = defineMessages("aster.sparkline", {
  summary: "from {first} to {last}, low {min}, high {max}",
  single: "{last}",
  reference: "reference {reference}",
  empty: "No data",
  named: "{label}, {summary}",
  withReference: "{summary}, {reference}",
});

/** One point: a number, numeric text (an exact decimal), or `null` for a gap that breaks the line. */
export type SparklineValue = number | string | null;

/** `line` draws the series; `area` also fills beneath it. */
export type SparklineKind = "line" | "area";

/** A fixed tone, or `trend`: positive or negative by whether the last value improved on the first. */
export type SparklineTone = PresentationTone | "trend";

/** Which way `trend` counts as better. */
export type SparklineDirection = "higherIsBetter" | "lowerIsBetter";

/** Which points carry a dot. */
export interface SparklineMarks {
  /** The last value. Default `true`. */
  readonly last?: boolean;
  /** The lowest value. Default `false`. */
  readonly min?: boolean;
  /** The highest value. Default `false`. */
  readonly max?: boolean;
}

/** The words of the accessible name, for localisation. Placeholders are in braces. */
export interface SparklineLabels {
  /** Two or more values. Placeholders: `{first}`, `{last}`, `{min}`, `{max}`, `{count}`. */
  readonly summary?: string;
  /** One value. Placeholder: `{last}`. */
  readonly single?: string;
  /** Appended when a reference is set. Placeholder: `{reference}`. */
  readonly reference?: string;
  /** No values. */
  readonly empty?: string;
}

export const SPARKLINE_LABEL_DEFAULTS: Readonly<Required<SparklineLabels>> = Object.freeze({
  summary: SPARKLINE_TEXT.defaults.summary,
  single: SPARKLINE_TEXT.defaults.single,
  reference: SPARKLINE_TEXT.defaults.reference,
  empty: SPARKLINE_TEXT.defaults.empty,
});

const TONES: readonly string[] = ["neutral", "positive", "caution", "negative", "trend"];

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** The number a point stands for, or `null` for a gap. */
export function sparklineNumber(value: SparklineValue): number | null {
  if (value === null) return null;
  return typeof value === "number" ? value : Number(value);
}

export function validateSparklineValues(value: unknown): readonly SparklineValue[] {
  if (!Array.isArray(value)) throw new TypeError("values must be an array");
  // An indexed loop, because forEach skips the holes of a sparse array.
  for (let i = 0; i < value.length; i++) {
    const point: unknown = value[i];
    if (point === null && Object.hasOwn(value, i)) continue;
    if (typeof point === "number" && Number.isFinite(point)) continue;
    if (typeof point === "string" && DECIMAL.test(point.trim()) && Number.isFinite(Number(point))) continue;
    throw new TypeError(`values[${i}] must be a finite number, numeric text or null`);
  }
  return Object.freeze([...value]) as readonly SparklineValue[];
}

const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/** A decimal as its sign, significant digits and the power of ten of its first digit. */
function exact(value: number | string): { readonly sign: number; readonly digits: string; readonly magnitude: bigint } {
  const [, sign, whole = "", fraction = "", power = "0"] = /^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(String(value).trim())!;
  const all = `${whole}${fraction}`;
  const lead = all.search(/[1-9]/);
  if (lead < 0) return { sign: 0, digits: "", magnitude: 0n };
  // The exponent is a BigInt so a vast one stays exact; it is never raised to a power.
  return { sign: sign === "-" ? -1 : 1, digits: all.slice(lead).replace(/0+$/, ""), magnitude: BigInt(power) + BigInt(whole.length - lead) };
}

/**
 * Compares two points by their exact decimal value, so numeric text past
 * double precision keeps its order. It compares sign, then the power of ten,
 * then digits, so no exponent builds a large number.
 */
export function compareSparklineValues(a: number | string, b: number | string): number {
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
  const x = exact(a);
  const y = exact(b);
  if (x.sign !== y.sign) return x.sign < y.sign ? -1 : 1;
  if (x.sign === 0) return 0;
  const order = x.magnitude !== y.magnitude ? (x.magnitude < y.magnitude ? -1 : 1)
    : x.digits === y.digits ? 0 : (x.digits < y.digits ? -1 : 1);
  return order * x.sign;
}

export function validateSparklineKind(value: unknown): SparklineKind {
  if (value !== "line" && value !== "area") throw new TypeError('kind must be "line" or "area"');
  return value;
}

export function validateSparklineTone(value: unknown): SparklineTone {
  if (typeof value !== "string" || !TONES.includes(value)) throw new TypeError(`tone must be one of ${TONES.join(", ")}`);
  return value as SparklineTone;
}

export function validateSparklineDirection(value: unknown): SparklineDirection {
  if (value !== "higherIsBetter" && value !== "lowerIsBetter") throw new TypeError('direction must be "higherIsBetter" or "lowerIsBetter"');
  return value;
}

export function validateSparklineMarks(value: unknown): SparklineMarks {
  if (!plain(value)) throw new TypeError("marks must be a plain object");
  for (const [key, on] of Object.entries(value)) {
    if (key !== "last" && key !== "min" && key !== "max") throw new TypeError(`marks.${key} is not a mark; use last, min or max`);
    if (typeof on !== "boolean") throw new TypeError(`marks.${key} must be a boolean`);
  }
  return Object.freeze({ ...value }) as SparklineMarks;
}

export function validateSparklineLabels(value: unknown): SparklineLabels {
  if (!plain(value)) throw new TypeError("labels must be a plain object");
  for (const [key, text] of Object.entries(value)) {
    if (!Object.hasOwn(SPARKLINE_LABEL_DEFAULTS, key)) throw new TypeError(`labels.${key} is not a sparkline label`);
    if (typeof text !== "string") throw new TypeError(`labels.${key} must be a string`);
  }
  return Object.freeze({ ...value }) as SparklineLabels;
}

export function validateSparklineReference(value: unknown): number | undefined {
  if (value !== undefined && (typeof value !== "number" || !Number.isFinite(value))) throw new TypeError("reference must be a finite number");
  return value;
}

/** A point's place in the 100 by 100 drawing box; y grows downward. */
export interface SparklinePoint { readonly x: number; readonly y: number }

export interface SparklineGeometry {
  /** The line: one subpath per run of values between gaps. A lone value is a zero-length subpath, drawn as a dot by its round cap. */
  readonly line: string;
  /** The fill beneath each run of two or more values, down to the bottom of the box. */
  readonly area: string;
  /** Each value's point, `undefined` at a gap. */
  readonly points: readonly (SparklinePoint | undefined)[];
  /** Indices of the first, last, lowest and highest values; absent when there are none. */
  readonly first?: number;
  readonly last?: number;
  readonly min?: number;
  readonly max?: number;
  /** The reference line's height in the box. */
  readonly reference?: number;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Draws the series into a 100 by 100 box that CSS stretches to the element.
 * The vertical domain spans the values and the reference; a flat series sits
 * on the middle line.
 */
export function sparklineGeometry(series: readonly SparklineValue[], reference?: number): SparklineGeometry {
  const values = series.map(sparklineNumber);
  const defined = series.flatMap((v, i) => v === null ? [] : [i]);
  if (!defined.length) return { line: "", area: "", points: values.map(() => undefined) };
  let min = defined[0]!, max = defined[0]!;
  let lo = reference ?? Infinity, hi = reference ?? -Infinity;
  for (const i of defined) {
    if (compareSparklineValues(series[i]!, series[min]!) < 0) min = i;
    if (compareSparklineValues(series[i]!, series[max]!) > 0) max = i;
    lo = Math.min(lo, values[i]!);
    hi = Math.max(hi, values[i]!);
  }
  const n = values.length;
  // The span of two finite values can overflow; only then are both ends halved.
  const scale = Number.isFinite(hi - lo) ? 1 : 0.5;
  const span = hi * scale - lo * scale;
  const y = (v: number) => round(span === 0 ? 50 : (hi * scale - v * scale) / span * 100);
  const points = values.map((v, i) => v === null ? undefined : { x: round(n === 1 ? 50 : i / (n - 1) * 100), y: y(v) });
  const line: string[] = [];
  const area: string[] = [];
  let run: SparklinePoint[] = [];
  const close = () => {
    if (run.length === 1) line.push(`M${run[0]!.x} ${run[0]!.y}h0`);
    else if (run.length > 1) {
      line.push(run.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(""));
      area.push(`M${run[0]!.x} 100${run.map(p => `L${p.x} ${p.y}`).join("")}L${run.at(-1)!.x} 100Z`);
    }
    run = [];
  };
  for (const p of points) { if (p) run.push(p); else close(); }
  close();
  return {
    line: line.join(""), area: area.join(""), points,
    first: defined[0]!, last: defined.at(-1)!, min, max,
    ...(reference !== undefined ? { reference: y(reference) } : {}),
  };
}

/** The tone a sparkline paints: `trend` compares the last value with the first. */
export function sparklineTone(tone: SparklineTone, values: readonly SparklineValue[], direction: SparklineDirection = "higherIsBetter"): PresentationTone {
  if (tone !== "trend") return tone;
  const defined = values.filter((v): v is number | string => v !== null);
  if (defined.length < 2) return "neutral";
  const change = compareSparklineValues(defined.at(-1)!, defined[0]!);
  if (change === 0) return "neutral";
  return (direction === "higherIsBetter" ? change > 0 : change < 0) ? "positive" : "negative";
}

/** Fills `{name}` placeholders; an unknown one is left as written. */
export function sparklineText(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => values[name] === undefined ? whole : String(values[name]));
}
