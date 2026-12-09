import { effect } from "@preact/signals-core";
import { html, nothing, svg } from "lit-html";
import { inputView } from "./input.ts";
import { define, type View } from "../base/element.ts";
import { BoundField, type ControlContext } from "./bound-field.ts";
import { fieldActionButton, fieldActions, validateFieldActions, type FieldAction } from "./actions.ts";
import { formatValue, inputKind, parseInput } from "./values.ts";
import { absoluteTime } from "../format.ts";
import { autocompleteToken, maskedText, type MaskedText } from "./text-config.ts";

const revealIcon = (revealed: boolean) => svg`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path d="M1.5 8S4 4 8 4s6.5 4 6.5 4S12 12 8 12 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.7"/>
  ${revealed ? svg`<path d="M2 2l12 12"/>` : nothing}
</svg>`;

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
  readonly #masked = this.prop<MaskedText>(false);
  readonly #revealed = this.prop(false);
  #maskWarning: string | undefined;
  readonly #autocomplete = this.prop<string | undefined>(undefined);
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
  /** A native password input. Set `{ reveal: true }` to add a reveal button. */
  get masked(): MaskedText {
    return this.#masked.value;
  }
  set masked(v: MaskedText) {
    if (!maskedText.validate(v)) throw new TypeError("masked must be a boolean or reveal settings");
    this.#masked.value = v;
  }
  /** Browser autocomplete tokens. Single-line inputs default to "off". */
  get autocomplete(): string {
    return this.#autocomplete.value ?? "off";
  }
  set autocomplete(v: string | undefined) {
    if (v !== undefined && !autocompleteToken.validate(v)) throw new TypeError("autocomplete must be a non-blank string");
    this.#autocomplete.value = v?.trim();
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

  override connectedCallback(): void {
    super.connectedCallback();
    this.onDisconnect(effect(() => {
      // Reveal belongs to this binding and configuration.
      const model = this.model;
      model?.key.value;
      this.field;
      this.masked;
      this.#revealed.value = false;
    }));
    this.onDisconnect(effect(() => {
      const model = this.model;
      const name = this.field;
      const state = model?.type.field(name) ? model.state(name).value : undefined;
      if (this.readOnly || this.hostReadOnly || this.hostDisabled ||
        (state && (state.readOnly || !state.enabled || !state.visible)) || model?.hidden.value.has(name)) {
        this.#revealed.value = false;
      }
    }));
    this.listen(this, "focusout", (event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (!(next instanceof Node && this.contains(next))) this.#revealed.value = false;
    });
    this.onDisconnect(() => {
      this.#revealed.value = false;
      // The detached element still owns its last rendered input.
      if (this.concealsValue() && !this.hasAttribute("data-value-hidden")) {
        const input = this.querySelector("input");
        if (input?.type === "text") input.type = "password";
      }
    });
  }

  protected override concealsValue(): boolean {
    return Boolean(this.#masked.value);
  }

  #toggleReveal(opener: HTMLButtonElement): void {
    const input = this.querySelector("input");
    if (!input || input.readOnly || input.disabled) return;
    if (this.ownerDocument.activeElement !== input) opener.focus();
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const direction = input.selectionDirection ?? undefined;
    this.#revealed.value = !this.#revealed.peek();
    queueMicrotask(() => {
      if (start !== null && end !== null) input.setSelectionRange(start, end, direction);
    });
  }

  override focus(options?: FocusOptions): void {
    this.querySelector<HTMLElement>("input, textarea")?.focus(options);
  }

  protected override updated(): void {
    let warning: string | undefined;
    if (this.masked) {
      if (this.model && this.model.type.field(this.field)?.type !== "Edm.String") {
        warning = "Masked Field expects an Edm.String binding. The input remains masked.";
      } else if (this.multiline || this.rows !== undefined || this.keyboard) {
        warning = "Masked Field ignores multiline, rows and keyboard.";
      }
    }
    if (warning && warning !== this.#maskWarning) console.warn(warning);
    this.#maskWarning = warning;
  }

  protected override row(c: ControlContext): View {
    return html`<div class="aster-field-row">${this.control(c)}${this.#trailing.value}</div>`;
  }

  protected control(c: ControlContext): View {
    const bound = this.model !== undefined;
    const readOnly = this.#readonly.value || c.state.readOnly;
    const masked = this.#masked.value;
    let text = this.#value.value;
    if (bound) {
      // While typing, a Decimal shows exactly what was typed, not padded to its scale.
      text = typeof c.value === "string" && c.meta?.type === "Edm.Decimal" ? c.value : formatValue(c.meta, c.value);
      if (readOnly && c.meta?.type === "Edm.DateTimeOffset" && typeof c.value === "string") text = absoluteTime(c.value);
    }
    const kind = inputKind(c.meta);
    const revealed = this.#revealed.value && !readOnly && c.state.enabled;
    const type = masked ? (revealed ? "text" : "password") : kind.type;
    if (masked && readOnly && text) text = "••••••••";
    const actions = fieldActions(this.#actions.value, !c.state.enabled, (opener) => {
      const text = this.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")?.value ?? "";
      const model = this.model;
      return { value: model ? model.values.peek()[this.field] : text, text, opener };
    });
    if (typeof masked === "object" && masked.reveal === true && !readOnly) {
      actions.unshift(fieldActionButton({
        label: "Show value", icon: revealIcon(revealed), disabled: !c.state.enabled, pressed: revealed,
        // Some browsers blur the input on mousedown without focusing the button.
        mouseDown: event => {
          if (this.ownerDocument.activeElement === this.querySelector("input")) event.preventDefault();
        },
        run: (opener) => this.#toggleReveal(opener),
      }));
    }
    return inputView({ id: c.id, value: text, type, keyboard: masked ? "" : this.#keyboard.value || kind.inputmode || "",
      autocomplete: this.#autocomplete.value,
      ...(this.labelled ? {} : { label: c.label }), placeholder: this.#placeholder.value, readOnly, required: c.state.required,
      disabled: !c.state.enabled, invalid: c.invalid, ...(c.describedBy ? { describedBy: c.describedBy } : {}), ...(!masked && (this.#rows.value || this.#multiline.value || isProse(c.meta)) ? { rows: this.#rows.value ?? 2 } : {}),
      actions,
      input: (text) => { if (bound) this.write(parseInput(c.meta, text)); else this.#value.value = text; } });
  }
}

/** Long text (over 500 characters allowed) edits in a textarea that grows with it. */
function isProse(field: ControlContext["meta"]): boolean {
  return field?.type === "Edm.String" && !field.allowedValues && (field.maxLength ?? 0) > 500;
}

define("aster-field", Field);
