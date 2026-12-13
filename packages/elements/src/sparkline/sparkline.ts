import { html, nothing, svg } from "lit-html";
import { AsterElement, define, scopeOf, type View } from "../base/element.ts";
import { formatFigure, validateValueFormat, type ValueFormat, type ValueFormatter } from "../format.ts";
import {
  SPARKLINE_TEXT, sparklineGeometry, sparklineNumber, sparklineText, sparklineTone,
  validateSparklineDirection, validateSparklineKind, validateSparklineLabels, validateSparklineMarks, validateSparklineReference, validateSparklineTone, validateSparklineValues,
  type SparklineDirection, type SparklineKind, type SparklineLabels, type SparklineMarks, type SparklineTone, type SparklineValue,
} from "./config.ts";

export type { SparklineDirection, SparklineKind, SparklineLabels, SparklineMarks, SparklineTone, SparklineValue } from "./config.ts";

/**
 * A word-sized trend: a line, or a line over a filled area, drawn from an
 * array of numbers. CSS sizes it (6em by 1.5em by default) and the drawing
 * stretches to fit. It is one image whose accessible name states the first,
 * last, lowest and highest values, so the trend never rests on the line's
 * shape or colour alone.
 */
export class Sparkline extends AsterElement {
  readonly #values = this.prop<readonly SparklineValue[]>([]);
  readonly #kind = this.prop<SparklineKind>("line");
  readonly #tone = this.prop<SparklineTone>("neutral");
  readonly #direction = this.prop<SparklineDirection>("higherIsBetter");
  readonly #marks = this.prop<SparklineMarks>({});
  readonly #reference = this.prop<number | undefined>(undefined);
  readonly #label = this.prop("");
  readonly #format = this.prop<ValueFormat | ValueFormatter | undefined>(undefined);
  readonly #labels = this.prop<SparklineLabels>({});

  /** The series, oldest first. `null` is a gap that breaks the line; numeric text keeps exact decimals for the name. */
  get values(): readonly SparklineValue[] { return this.#values.value; }
  set values(v: readonly SparklineValue[]) { this.#values.value = validateSparklineValues(v); }
  /** `line` (default) or `area`. */
  get kind(): SparklineKind { return this.#kind.value; }
  set kind(v: SparklineKind) { this.#kind.value = validateSparklineKind(v); }
  /** `neutral` (default), `positive`, `caution`, `negative`, or `trend`. */
  get tone(): SparklineTone { return this.#tone.value; }
  set tone(v: SparklineTone) { this.#tone.value = validateSparklineTone(v); }
  /** Which way `trend` counts as better. Default `higherIsBetter`. */
  get direction(): SparklineDirection { return this.#direction.value; }
  set direction(v: SparklineDirection) { this.#direction.value = validateSparklineDirection(v); }
  /** Dots on the `last` (default on), `min` and `max` values. */
  get marks(): SparklineMarks { return this.#marks.value; }
  set marks(v: SparklineMarks) { this.#marks.value = validateSparklineMarks(v); }
  /** A dashed level line, such as a target. The vertical range stretches to include it. */
  get reference(): number | undefined { return this.#reference.value; }
  set reference(v: number | undefined) { this.#reference.value = validateSparklineReference(v); }
  /** What the series is, such as "Revenue". It starts the accessible name. */
  get label(): string { return this.#label.value; }
  set label(v: string) { this.#label.value = v ?? ""; }
  /** How the figures in the name read: plain data, or a function (JavaScript only). */
  get format(): ValueFormat | ValueFormatter | undefined { return this.#format.value; }
  set format(v: ValueFormat | ValueFormatter | undefined) { this.#format.value = v === undefined || typeof v === "function" ? v : validateValueFormat(v); }
  /** The words of the accessible name, for localisation. */
  get labels(): SparklineLabels { return this.#labels.value; }
  set labels(v: SparklineLabels) { this.#labels.value = validateSparklineLabels(v); }

  protected render(): View {
    const raw = this.#values.value;
    const numbers = raw.map(sparklineNumber);
    const reference = this.#reference.value;
    const g = sparklineGeometry(raw, reference);
    const tone = sparklineTone(this.#tone.value, raw, this.#direction.value);
    const marks = { last: true, ...this.#marks.value };
    const own = this.#labels.value;
    const word = (key: "summary" | "single" | "reference" | "empty") => own[key] ?? SPARKLINE_TEXT.text(this, key);
    const format = this.#format.value;
    const range = g.min === undefined ? undefined : { min: numbers[g.min]!, max: numbers[g.max!]! };
    const locale = scopeOf(this)?.regional?.value?.locale;
    const say = (v: SparklineValue | number) => formatFigure(v!, format, { range, locale });
    const count = numbers.filter(v => v !== null).length;
    let summary = count === 0 ? word("empty")
      : count === 1 ? sparklineText(word("single"), { last: say(raw[g.last!]!) })
      : sparklineText(word("summary"), { first: say(raw[g.first!]!), last: say(raw[g.last!]!), min: say(raw[g.min!]!), max: say(raw[g.max!]!), count });
    if (reference !== undefined && count > 0) summary = SPARKLINE_TEXT.text(this, "withReference", { summary, reference: sparklineText(word("reference"), { reference: say(reference) }) });
    const label = this.#label.value;
    const dot = (mark: "last" | "min" | "max", index: number | undefined) => {
      const p = index === undefined ? undefined : g.points[index];
      return marks[mark] && p ? svg`<path class="aster-sparkline-mark" data-mark=${mark} d=${`M${p.x} ${p.y}h0`}></path>` : nothing;
    };
    return html`<span class="aster-sparkline" role="img" aria-label=${label ? SPARKLINE_TEXT.text(this, "named", { label, summary }) : summary} data-kind=${this.#kind.value} data-tone=${tone}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        ${this.#kind.value === "area" && g.area ? svg`<path class="aster-sparkline-area" d=${g.area}></path>` : nothing}
        ${g.reference !== undefined ? svg`<path class="aster-sparkline-reference" d=${`M0 ${g.reference}H100`}></path>` : nothing}
        ${g.line ? svg`<path class="aster-sparkline-line" d=${g.line}></path>` : nothing}
        ${g.min === g.max ? dot(marks.min ? "min" : "max", g.min) : [dot("min", g.min), dot("max", g.max)]}
        ${dot("last", g.last)}
      </svg>
    </span>`;
  }
}

define("aster-sparkline", Sparkline);
