import type { Value } from "@getaster/data";
import { html, nothing } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { inlineStep } from "../base/direction.ts";
import { define, type View } from "../base/element.ts";
import { messagesOf } from "../messages/messages.ts";
import { BoundField, type ControlContext } from "../field/bound-field.ts";
import {
  RADIO_TEXT, radioOptions, validateRadioAppearance, validateRadioChoiceDetails, validateRadioChoices,
  type RadioAppearance, type RadioChoice, type RadioChoiceDetails, type RadioOption,
} from "./config.ts";

/** The step an arrow key takes; left and right follow the reading direction, as native radios do. */
function stepOf(e: KeyboardEvent): 1 | -1 | 0 {
  if (e.key === "ArrowDown") return 1;
  if (e.key === "ArrowUp") return -1;
  return inlineStep(e.key, e.currentTarget as Element);
}

/**
 * One of a few values as native radio buttons, each with a label and an
 * optional description. The options are the field's allowed values, as a
 * select's are, and a nullable field also offers "None". `choiceDetails`
 * changes some of them (a description, a label, disabled); `choices` replaces
 * them. A value that matches no option still shows, checked and disabled.
 *
 * Tab reaches the checked option, or the first. The arrow keys move to the
 * next or previous enabled option and choose it, wrapping at the ends; the
 * group moves them itself because browsers differ at a disabled option.
 * Read-only keeps the options focusable and refuses changes; disabled takes
 * them out of the tab order.
 */
export class RadioGroup extends BoundField {
  readonly #choices = this.prop<readonly RadioChoice[] | undefined>(undefined);
  readonly #details = this.prop<RadioChoiceDetails | undefined>(undefined);
  readonly #appearance = this.prop<RadioAppearance>("list");

  /** Replaces the field's allowed values. Not with `choiceDetails`. */
  get choices(): readonly RadioChoice[] | undefined {
    return this.#choices.value;
  }
  set choices(v: readonly RadioChoice[] | undefined) {
    if (v !== undefined) validateRadioChoices(v);
    this.#choices.value = v;
  }
  /** Changes some of the field's allowed values, keyed by raw value as text. Not with `choices`. */
  get choiceDetails(): RadioChoiceDetails | undefined {
    return this.#details.value;
  }
  set choiceDetails(v: RadioChoiceDetails | undefined) {
    if (v !== undefined) validateRadioChoiceDetails(v);
    this.#details.value = v;
  }
  /** `"list"` (default), one option per line; or `"cards"`, bordered options in columns that wrap. */
  get appearance(): RadioAppearance {
    return this.#appearance.value;
  }
  set appearance(v: RadioAppearance) {
    validateRadioAppearance(v);
    this.#appearance.value = v;
  }

  override focus(options?: FocusOptions): void {
    const inputs = [...this.querySelectorAll<HTMLInputElement>("input[type=radio]")];
    (inputs.find((i) => i.checked && !i.disabled) ?? inputs.find((i) => !i.disabled))?.focus(options);
  }

  protected override describe(meta: ControlContext["meta"], value: Value | undefined): string {
    const option = this.#options(meta, this.field).find((o) => o.value === (value ?? null));
    return option ? option.label : super.describe(meta, value);
  }

  #options(meta: ControlContext["meta"], name: string): readonly RadioOption[] {
    return radioOptions(name, meta?.allowedValues, meta?.nullable === true, this.#choices.value, this.#details.value, messagesOf(this));
  }

  protected control(c: ControlContext): View {
    const listed = this.#options(c.meta, c.name);
    const current = c.value ?? null;
    const unlisted = current !== null && !listed.some((o) => o.value === current);
    const options: readonly RadioOption[] = unlisted ? [...listed, { value: current, label: String(current), description: RADIO_TEXT.text(this, "notAChoice"), disabled: true, unlisted: true }] : listed;
    const readOnly = c.state.readOnly;
    const locked = !c.state.enabled;
    return html`<div id=${c.id} class="aster-radio-group" role="radiogroup" data-appearance=${this.#appearance.value}
      aria-labelledby=${this.labelled ? `${c.id}-label` : nothing}
      aria-label=${this.labelled ? nothing : c.label}
      aria-describedby=${c.describedBy ?? nothing}
      aria-required=${c.state.required ? "true" : nothing}
      aria-invalid=${c.invalid ? "true" : nothing}
      aria-readonly=${readOnly ? "true" : nothing}
      aria-disabled=${locked ? "true" : nothing}
      @keydown=${(e: KeyboardEvent) => {
        const step = stepOf(e);
        if (readOnly && (step || e.key === " ")) return e.preventDefault();
        if (!step || e.altKey || e.ctrlKey || e.metaKey) return;
        const inputs = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLInputElement>("input[type=radio]")];
        const from = inputs.indexOf(e.target as HTMLInputElement);
        if (from < 0) return;
        e.preventDefault();
        for (let n = 1; n <= inputs.length; n++) {
          const i = (from + step * n + inputs.length * n) % inputs.length;
          if (inputs[i]!.disabled) continue;
          inputs[i]!.focus();
          this.write(options[i]!.value);
          return;
        }
      }}>
      ${options.map((o, i) => {
        const id = `${c.id}-option-${i}`;
        const described = o.description ? `${id}-description` : undefined;
        return html`<label class="aster-radio" ?data-unlisted=${o.unlisted === true}>
          <input id=${id} type="radio" name=${c.id}
            .checked=${live(o.unlisted === true || (!unlisted && o.value === current))}
            ?disabled=${locked || o.disabled === true}
            aria-labelledby=${`${id}-label`}
            aria-describedby=${described ?? nothing}
            @click=${(e: MouseEvent) => { if (readOnly) e.preventDefault(); }}
            @change=${() => this.write(o.value)}>
          <span class="aster-radio-text">
            <span class="aster-radio-label" id=${`${id}-label`}>${o.label}</span>
            ${o.description ? html`<span class="aster-radio-description" id=${described}>${o.description}</span>` : nothing}
          </span>
        </label>`;
      })}
    </div>`;
  }
}

define("aster-radio-group", RadioGroup);
