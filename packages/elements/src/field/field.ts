import { html, nothing } from "lit-html";
import { inputView } from "./input.ts";
import { define, type View } from "../base/element.ts";
import { BoundField, type ControlContext } from "./bound-field.ts";
import { fieldActions, validateFieldActions, type FieldAction } from "./actions.ts";
import { formatValue, inputKind, parseInput } from "./values.ts";
import { absoluteTime } from "../format.ts";

/**
 * A text field. Bound to an edit model's field, it shows that field's value
 * and writes every keystroke back, parsed by the field's type (numbers,
 * decimals, dates); text that doesn't parse stays as typed, and validation
 * says what's wrong. Without a model it edits `value` on its own, for page
 * state such as a search box: typing updates `value`, and the native `input`
 * and `change` events bubble from the inner input. `readOnly` selects
 * everything on focus.
 *
 * The frame owns the focus ring. `trailing` renders beside the frame (an
 * Invite button), so the error still spans under both.
 */
export class Field extends BoundField {
  readonly #value = this.prop("");
  readonly #placeholder = this.prop("");
  readonly #readonly = this.prop(false);
  readonly #trailing = this.prop<View>(nothing);
  readonly #keyboard = this.prop("");
  readonly #multiline = this.prop(false);
  readonly #rows = this.prop<number | undefined>(undefined);
  readonly #actions = this.prop<readonly FieldAction[]>([]);

  get value(): string {
    return this.#value.value;
  }
  set value(v: string) {
    this.#value.value = v;
  }
  get placeholder(): string {
    return this.#placeholder.value;
  }
  set placeholder(v: string) {
    this.#placeholder.value = v;
  }
  get readOnly(): boolean {
    return this.#readonly.value;
  }
  set readOnly(v: boolean) {
    this.#readonly.value = v;
  }
  /** Edits in a textarea that grows with the text, whatever the field's length. Long text (over 500 characters allowed) always does. */
  get multiline(): boolean {
    return this.#multiline.value;
  }
  set multiline(v: boolean) {
    this.#multiline.value = v;
  }
  /** The lines a multiline field shows when empty, such as 8 for a message body; it grows from there. Setting it makes the field multiline. Default `undefined`: two lines. */
  get rows(): number | undefined {
    return this.#rows.value;
  }
  set rows(v: number | undefined) {
    if (v !== undefined && (!Number.isInteger(v) || v < 1)) throw new TypeError("rows must be a whole number of at least 1, or undefined");
    this.#rows.value = v;
  }
  /** The `inputmode` to offer, when the field's type doesn't say (a number kept as text). */
  get keyboard(): string {
    return this.#keyboard.value;
  }
  set keyboard(v: string) {
    this.#keyboard.value = v;
  }
  get trailing(): View {
    return this.#trailing.value;
  }
  set trailing(v: View) {
    this.#trailing.value = v;
  }
  get actions(): readonly FieldAction[] {
    return this.#actions.value;
  }
  set actions(v: readonly FieldAction[]) {
    validateFieldActions(v);
    this.#actions.value = v;
  }

  override focus(options?: FocusOptions): void {
    this.querySelector<HTMLElement>("input, textarea")?.focus(options);
  }

  protected override row(c: ControlContext): View {
    return html`<div class="aster-field-row">${this.control(c)}${this.#trailing.value}</div>`;
  }

  protected control(c: ControlContext): View {
    const bound = this.model !== undefined;
    const readOnly = this.#readonly.value || c.state.readOnly;
    let text = this.#value.value;
    if (bound) {
      // While typing, a Decimal shows exactly what was typed, not padded to its scale.
      text = typeof c.value === "string" && c.meta?.type === "Edm.Decimal" ? c.value : formatValue(c.meta, c.value);
      if (readOnly && c.meta?.type === "Edm.DateTimeOffset" && typeof c.value === "string") text = absoluteTime(c.value);
    }
    const kind = inputKind(c.meta);
    return inputView({ id: c.id, value: text, type: kind.type, keyboard: this.#keyboard.value || kind.inputmode || "",
      ...(this.labelled ? {} : { label: c.label }), placeholder: this.#placeholder.value, readOnly, required: c.state.required,
      disabled: !c.state.enabled, invalid: c.invalid, ...(c.describedBy ? { describedBy: c.describedBy } : {}), ...(this.#rows.value || this.#multiline.value || isProse(c.meta) ? { rows: this.#rows.value ?? 2 } : {}),
      actions: fieldActions(this.#actions.value, !c.state.enabled, (opener) => {
        const text = this.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")?.value ?? "";
        const model = this.model;
        return { value: model ? model.values.peek()[this.field] : text, text, opener };
      }),
      input: (text) => { if (bound) this.write(parseInput(c.meta, text)); else this.#value.value = text; } });
  }
}

/** Long text (over 500 characters allowed) edits in a textarea that grows with it. */
function isProse(field: ControlContext["meta"]): boolean {
  return field?.type === "Edm.String" && !field.allowedValues && (field.maxLength ?? 0) > 500;
}

define("aster-field", Field);
