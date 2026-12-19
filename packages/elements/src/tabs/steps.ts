import { html, nothing } from "lit-html";
import { AsterElement, define, each, read, type Bindable, type View } from "../base/element.ts";
import { defineMessages } from "../messages/messages.ts";
import { problemBadge, problemsPhrase } from "./problem-badge.ts";

const STEPS_TEXT = defineMessages("aster.steps", {
  done: "done",
});

export interface StepItem {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
  /** Shown as done, with a check in place of its number. */
  readonly done?: boolean;
  /** Problems on this step, added to what `problems` counts for it. */
  readonly problems?: number;
}

/** What `aster-problems` offers: problems counted by destination id. */
export interface StepProblems {
  marks(): ReadonlyMap<string, number>;
}

const check = html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3.5 8.5 3 3 6-7"/></svg>`;

/**
 * The steps of a wizard in order, the current one marked, each with the
 * problems a failed save found there. Controlled like Tabs: a press fires
 * `change` and the page decides.
 */
export class Steps extends AsterElement {
  readonly #items = this.prop<Bindable<readonly StepItem[]>>([]);
  readonly #value = this.prop<Bindable<string | undefined>>(undefined);
  readonly #label = this.prop("");
  readonly #problems = this.prop<StepProblems | undefined>(undefined);

  /** The steps in order: an array, or a signal of one, so conditional steps come and go. */
  get items(): Bindable<readonly StepItem[]> { return this.#items.value; }
  set items(v: Bindable<readonly StepItem[]>) { this.#items.value = v; }
  /** The current step's value. */
  get value(): Bindable<string | undefined> { return this.#value.value; }
  set value(v: Bindable<string | undefined>) { this.#value.value = v; }
  /** The navigation's accessible name. */
  get label(): string { return this.#label.value; }
  set label(v: string) { this.#label.value = v; }
  /** An `aster-problems` element (or anything with `marks()`): its counts mark the steps whose ids match. */
  get problems(): StepProblems | undefined { return this.#problems.value; }
  set problems(v: StepProblems | undefined) { this.#problems.value = v; }

  protected render(): View {
    const items = read(this.#items.value);
    const current = read(this.#value.value);
    const marks = this.#problems.value?.marks();
    return html`<nav class="aster-steps-nav" aria-label=${this.#label.value || nothing}><ol class="aster-steps">
      ${each(items, s => s.value, s => {
        const i = items.indexOf(s);
        const count = (s.problems ?? 0) + (marks?.get(s.value) ?? 0);
        const state = s.value === current ? "current" : s.done ? "done" : "upcoming";
        const showsDone = s.done && s.value !== current;
        const extras = [showsDone ? STEPS_TEXT.text(this, "done") : undefined, problemsPhrase(this, count)].filter(Boolean);
        return html`<li class="aster-step" data-state=${state} ?data-problems=${count > 0}>
          <button type="button" data-value=${s.value} aria-label=${extras.length ? [s.label, ...extras].join(", ") : nothing} aria-current=${s.value === current ? "step" : nothing} ?disabled=${s.disabled}
            @click=${() => { if (s.value !== read(this.#value.peek())) this.emit("change", s.value); }}>
            <span class="aster-step-marker" aria-hidden="true">${showsDone ? check : i + 1}</span>
            <span class="aster-step-label">${s.label}</span>${problemBadge(count)}
          </button></li>`;
      })}</ol></nav>`;
  }
}

define("aster-steps", Steps);
