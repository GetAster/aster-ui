import { html, nothing, type TemplateResult } from "lit-html";
import type { Field } from "@getaster/data";
import { define, type View } from "../base/element.ts";
import { BoundField, type ControlContext, type LabelPosition } from "./bound-field.ts";

/** Where a check's shown label sits: above, as on other fields, or beside the box. */
export type CheckLabelPosition = LabelPosition;

/**
 * A Boolean field as a checkbox. A null shows as mixed until set. Read-only
 * keeps it focusable, so its reason can be reached: it's `aria-readonly`
 * and a click doesn't change it. With `labelled`, `labelPosition` puts the
 * label above the box or beside it, inside the checkbox's own label.
 *
 * Without a model it's a standalone checkbox for page state: `checked`
 * holds its state, and a click changes it and fires the native `change`.
 */
export class Check extends BoundField {
  readonly #checked = this.prop(false);

  /** The state when there's no model. Default `false`. A click updates it. */
  get checked(): boolean {
    return this.#checked.value;
  }
  set checked(v: boolean) {
    this.#checked.value = v;
  }

  /** Beside the box, the label is part of the checkbox's own label. */
  protected override labelPositions(): readonly LabelPosition[] { return ["above", "start", "end"]; }

  protected override labelBeside(): boolean { return this.labelPosition !== "above"; }

  protected override showsOptional(meta: Field): boolean { return meta.type !== "Edm.Boolean" || meta.nullable; }

  override focus(options?: FocusOptions): void {
    this.querySelector("input")?.focus(options);
  }

  protected control(c: ControlContext): View {
    const side = this.labelled ? this.labelPosition : "above";
    const bound = this.model !== undefined;
    const value = bound ? c.value : this.#checked.value;
    const text: TemplateResult | typeof nothing = side === "above" ? nothing : html`<span class="aster-check-label">${c.label}</span>`;
    return html`<label class="aster-check">${side === "start" ? text : nothing}
      <input id=${c.id} type="checkbox" .checked=${value === true} .indeterminate=${value === null || value === undefined}
        aria-label=${this.labelled ? nothing : c.label}
        aria-readonly=${c.state.readOnly ? "true" : nothing}
        aria-required=${c.state.required ? "true" : nothing}
        ?disabled=${!c.state.enabled}
        @click=${(e: MouseEvent) => c.state.readOnly && e.preventDefault()}
        aria-invalid=${c.invalid ? "true" : nothing}
        aria-describedby=${c.describedBy ?? nothing}
        @change=${(e: Event) => {
          const checked = (e.target as HTMLInputElement).checked;
          if (bound) this.write(checked); else this.#checked.value = checked;
        }}>${side === "end" ? text : nothing}
    </label>`;
  }
}

define("aster-check", Check);
