import { computed, effect } from "@preact/signals-core";
import type { Value } from "@getaster/data";
import { html, nothing, svg } from "lit-html";
import { inputView } from "./input.ts";
import { define, scopeOf, type View } from "../base/element.ts";
import { BoundField, type ControlContext } from "./bound-field.ts";
import { fieldActionButton, fieldActions, validateFieldActions, type FieldAction } from "./actions.ts";
import { formatValue, inputKind, parseInput } from "./values.ts";
import { absoluteTime } from "../format.ts";
import { autocompleteToken, maskedText, type MaskedText } from "./text-config.ts";
import { SuggestionPopup, validateTextSuggestions, type TextSuggestions } from "./suggestions.ts";
import { PickerOptions } from "../picker/options.ts";
import { defineMessages } from "../messages/messages.ts";
import { STANDALONE_TEXT, firstInvalidOfPass, validateValidationMessages, type FieldValidationMessages } from "./standalone.ts";

const TEXT_FIELD_TEXT = defineMessages("aster.textField", {
  showValue: "Show value",
  hideSuggestions: "Hide suggestions",
  showSuggestions: "Show suggestions",
});

const revealIcon = (revealed: boolean) => svg`<svg viewBox="0 0 16 16" aria-hidden="true">
  <path d="M1.5 8S4 4 8 4s6.5 4 6.5 4S12 12 8 12 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="1.7"/>
  ${revealed ? svg`<path d="M2 2l12 12"/>` : nothing}
</svg>`;
const suggestionsIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>`;

/** The input types a field with no edit model can take. */
export type FieldType = "text" | "email" | "tel" | "url" | "search";
const FIELD_TYPES: readonly string[] = ["text", "email", "tel", "url", "search"];

/**
 * A text field. Bound to an edit model's field, it shows that field's value
 * and writes every keystroke back, parsed by the field's type (numbers,
 * decimals, dates); text that doesn't parse stays as typed, and validation
 * says what's wrong. Without a model it edits `value` on its own, for page
 * state such as a search box: typing updates `value`, and the native `input`
 * and `change` events bubble from the inner input. `readOnly` selects
 * everything on focus.
 *
 * Without a model it also takes part in a native `<form>`: `name`,
 * `required`, `maxLength` and `type` go to the real input, so the browser
 * submits and autofills it; a failed `requestSubmit()` or `reportValidity()`
 * shows the message under the field, as a bound field would, and focuses the
 * first invalid control. `form.reset()` returns it to `defaultValue`.
 *
 * The frame owns the focus ring. `trailing` renders beside the frame (an
 * Invite button), so the error still spans under both.
 */
export class Field extends BoundField {
  static readonly formAssociated = true;
  readonly #internals = this.attachInternals();
  readonly #name = this.prop("");
  readonly #required = this.prop<boolean | undefined>(undefined);
  readonly #maxLength = this.prop<number | undefined>(undefined);
  readonly #type = this.prop<FieldType>("text");
  readonly #defaultValue = this.prop("");
  readonly #validationMessages = this.prop<FieldValidationMessages | undefined>(undefined);
  #custom = "";
  readonly #value = this.prop("");
  readonly #placeholder = this.prop("");
  readonly #readonly = this.prop(false);
  readonly #trailing = this.prop<View>(nothing);
  readonly #keyboard = this.prop("");
  readonly #inputDirection = this.prop<"auto" | "ltr" | "rtl" | undefined>(undefined);
  readonly #multiline = this.prop(false);
  readonly #rows = this.prop<number | undefined>(undefined);
  readonly #masked = this.prop<MaskedText>(false);
  readonly #revealed = this.prop(false);
  #maskWarning: string | undefined;
  readonly #autocomplete = this.prop<string | undefined>(undefined);
  readonly #actions = this.prop<readonly FieldAction[]>([]);
  readonly #suggestions = this.prop<TextSuggestions | undefined>(undefined);
  readonly #suggestionPopup = new SuggestionPopup();
  #suggestionDraft: Value | undefined;
  #pickingSuggestion = false;

  get value(): string {
    return this.#value.value;
  }
  set value(v: string) {
    this.#value.value = v;
    // A form reads the real input before the next render.
    const input = this.model ? null : this.#input();
    if (input && input.value !== v) input.value = v;
    if (input) this.#sync(input);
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
  /** The name the real input submits under. Standalone only. Default `""`: not submitted. */
  get name(): string {
    return this.#name.value;
  }
  set name(v: string) {
    if (typeof v !== "string") throw new TypeError("name must be text");
    this.#name.value = v.trim();
  }
  /** Standalone only. `true` blocks an empty value and `false` shows "Optional" beside a shown label. Default `undefined`: neither. */
  get required(): boolean | undefined {
    return this.#required.value;
  }
  set required(v: boolean | undefined) {
    if (v !== undefined && typeof v !== "boolean") throw new TypeError("required must be a boolean or undefined");
    this.#required.value = v;
  }
  /** Standalone only: the most characters the input accepts. Default `undefined`. */
  get maxLength(): number | undefined {
    return this.#maxLength.value;
  }
  set maxLength(v: number | undefined) {
    if (v !== undefined && (!Number.isSafeInteger(v) || v < 1)) throw new TypeError("maxLength must be a whole number of at least 1, or undefined");
    this.#maxLength.value = v;
  }
  /** Standalone only: the real input's type, which sets its keyboard and validity. Default `"text"`. */
  get type(): FieldType {
    return this.#type.value;
  }
  set type(v: FieldType) {
    if (!FIELD_TYPES.includes(v)) throw new TypeError(`type must be ${FIELD_TYPES.join(", ")}`);
    this.#type.value = v;
  }
  /** Standalone only: what `form.reset()` restores. Default `""`. */
  get defaultValue(): string {
    return this.#defaultValue.value;
  }
  set defaultValue(v: string) {
    if (typeof v !== "string") throw new TypeError("defaultValue must be text");
    this.#defaultValue.value = v;
  }
  /** Standalone only: replaces the built-in messages for this field. Default `undefined`. */
  get validationMessages(): FieldValidationMessages | undefined {
    return this.#validationMessages.value;
  }
  set validationMessages(v: FieldValidationMessages | undefined) {
    validateValidationMessages(v, "Field");
    this.#validationMessages.value = v === undefined ? undefined : { ...v };
  }
  /** The `<form>` that owns this field, or `null`. */
  get form(): HTMLFormElement | null {
    return this.#internals.form;
  }
  /** Standalone only: the message shown now, or `""`. */
  get validationMessage(): string {
    const input = this.#input();
    return input ? this.#problem(input) ?? "" : "";
  }
  /** Sets a message that makes the field invalid until it is edited or cleared with `""`. Shown by `reportValidity()` or the next failed submit. */
  setCustomValidity(message: string): void {
    this.#custom = message;
    const input = this.#input();
    if (!input) return;
    this.#sync(input);
    if (this.standaloneError.peek() !== undefined) this.standaloneError.value = this.#problem(input);
  }
  /** Whether the value satisfies every constraint. Shows nothing and fires no event. */
  checkValidity(): boolean {
    const input = this.#input();
    return input ? input.validity.valid : true;
  }
  /** Like `checkValidity()`, and shows the message and focuses the field when it fails. */
  reportValidity(): boolean {
    const input = this.#input();
    return input ? input.reportValidity() : true;
  }

  formResetCallback(): void {
    if (this.model) return;
    this.#custom = "";
    this.standaloneError.value = undefined;
    this.#value.value = this.#defaultValue.peek();
    const input = this.#input();
    if (input) {
      // The input resets to its own default right after this callback.
      input.defaultValue = this.#defaultValue.peek();
      input.value = this.#defaultValue.peek();
      this.#sync(input);
    }
  }

  formDisabledCallback(disabled: boolean): void {
    this.formDisabled.value = disabled;
  }

  protected override standaloneRequired(): boolean | undefined {
    return this.#required.value;
  }

  #input(): HTMLInputElement | HTMLTextAreaElement | null {
    return this.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea");
  }

  #text(key: "required" | "tooLong" | "invalidType", input?: HTMLInputElement | HTMLTextAreaElement): string {
    return this.#validationMessages.peek()?.[key]?.replace("{max}", String(this.#maxLength.peek() ?? "")).replace("{length}", String(input?.value.length ?? ""))
      ?? STANDALONE_TEXT.text(this, key, { max: this.#maxLength.peek() ?? "", length: input?.value.length ?? 0 });
  }

  /** Keeps the input's native validity in step with a custom message, and with text that is only blanks. */
  #sync(input: HTMLInputElement | HTMLTextAreaElement): void {
    let message = this.#custom;
    if (!message && this.#required.peek() === true && input.value !== "" && input.value.trim() === "") message = this.#text("required");
    input.setCustomValidity(message);
  }

  #problem(input: HTMLInputElement | HTMLTextAreaElement): string | undefined {
    const v = input.validity;
    if (v.valid) return undefined;
    if (v.customError) return input.validationMessage;
    if (v.valueMissing) return this.#text("required");
    if (v.tooLong) return this.#text("tooLong", input);
    return this.#text("invalidType");
  }

  /** The browser's `invalid` event: replace its bubble with the field's own message, and focus the first one. */
  #invalid(event: Event): void {
    const input = this.#input();
    if (this.model || !input || event.target !== input) return;
    event.preventDefault();
    this.standaloneError.value = this.#problem(input);
    if (firstInvalidOfPass(input.form)) input.focus();
  }

  #edited(): void {
    const input = this.#input();
    if (this.model || !input) return;
    this.#custom = "";
    this.#sync(input);
    if (this.standaloneError.peek() !== undefined || this.validateOn === "change") this.standaloneError.value = this.#problem(input);
  }

  get inputDirection() { return this.#inputDirection.value; }
  set inputDirection(value: "auto" | "ltr" | "rtl" | undefined) {
    if (value !== undefined && value !== "auto" && value !== "ltr" && value !== "rtl") {
      throw new TypeError("Field inputDirection must be auto, ltr, rtl or undefined.");
    }
    this.#inputDirection.value = value;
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
  /** Optional completions for unmasked single-line text. The value remains free text. */
  get suggestions(): TextSuggestions | undefined {
    return this.#suggestions.value;
  }
  set suggestions(value: TextSuggestions | undefined) {
    if (value !== undefined) validateTextSuggestions(value, "Field.suggestions");
    this.#suggestions.value = value;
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
    // Assigning another list refreshes an open popup in place; another record,
    // field or source closes it.
    const suggestionSource = computed(() => {
      const source = this.suggestions;
      return source === undefined || source instanceof PickerOptions ? source : "list";
    });
    this.onDisconnect(effect(() => {
      if (suggestionSource.value !== undefined) {
        this.model?.key.value;
        this.field;
      }
      this.#suggestionPopup.close();
    }));
    this.onDisconnect(effect(() => {
      if (this.suggestions === undefined) return;
      const model = this.model;
      const name = this.field;
      const meta = model?.type.field(name);
      const state = model && meta ? model.state(name).value : undefined;
      const value = model ? model.values.value[name] : this.value;
      const restricted = this.readOnly || this.hostReadOnly || this.hostDisabled
        || this.masked || this.multiline || this.rows !== undefined || (model && !suggestible(meta))
        || (state && (state.readOnly || !state.enabled || !state.visible)) || model?.hidden.value.has(name);
      if (restricted || value !== this.#suggestionDraft) {
        this.#suggestionPopup.close();
      }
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
    this.listen(this, "invalid", (event) => this.#invalid(event), { capture: true });
    this.listen(this, "input", () => this.#edited());
    this.listen(this, "focusout", (event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (!this.model && this.validateOn === "exit" && !(next instanceof Node && this.contains(next))) {
        const input = this.#input();
        if (input) {
          this.#sync(input);
          this.standaloneError.value = this.#problem(input);
        }
      }
      if (!(next instanceof Node && this.contains(next))) {
        this.#revealed.value = false;
        this.#suggestionPopup.close();
      }
    });
    this.onDisconnect(() => {
      this.#revealed.value = false;
      this.#suggestionPopup.close();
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
    if (!warning && this.suggestions !== undefined
      && (this.masked || this.multiline || this.rows !== undefined || this.model && !suggestible(this.model.type.field(this.field)))) {
      warning = "Field.suggestions needs unmasked single-line text.";
    }
    const input = this.#input();
    if (!this.model && input) {
      if (input.defaultValue !== this.#defaultValue.peek()) input.defaultValue = this.#defaultValue.peek();
      this.#sync(input);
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
    const multiline = this.#rows.value !== undefined || this.#multiline.value || isProse(c.meta);
    let text = this.#value.value;
    if (bound) {
      // While typing, a Decimal shows exactly what was typed, not padded to its scale.
      text = typeof c.value === "string" && c.meta?.type === "Edm.Decimal" ? c.value : formatValue(c.meta, c.value);
      if (readOnly && c.meta?.type === "Edm.DateTimeOffset" && typeof c.value === "string") text = absoluteTime(c.value, undefined, { formats: scopeOf(this)?.regional?.value });
    }
    const kind = inputKind(c.meta);
    const revealed = this.#revealed.value && !readOnly && c.state.enabled;
    const type = masked ? (revealed ? "text" : "password") : bound ? kind.type : this.#type.value;
    if (masked && readOnly && text) text = "••••••••";
    const actions = fieldActions(this.#actions.value, !c.state.enabled, (opener) => {
      const text = this.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")?.value ?? "";
      const model = this.model;
      return { value: model ? model.values.peek()[this.field] : text, text, opener };
    });
    if (typeof masked === "object" && masked.reveal === true && !readOnly) {
      actions.unshift(fieldActionButton({
        label: TEXT_FIELD_TEXT.text(this, "showValue"), icon: revealIcon(revealed), disabled: !c.state.enabled, pressed: revealed,
        // Some browsers blur the input on mousedown without focusing the button.
        mouseDown: event => {
          if (this.ownerDocument.activeElement === this.querySelector("input")) event.preventDefault();
        },
        run: (opener) => this.#toggleReveal(opener),
      }));
    }
    const source = this.#suggestions.value;
    const suggestions = source !== undefined && !readOnly && c.state.enabled && !masked && !multiline && (!bound || suggestible(c.meta))
      ? this.#suggestionPopup.view(source, this, c.id, c.label, value => this.#chooseSuggestion(value)) : undefined;
    if (suggestions) actions.push(fieldActionButton({
      label: TEXT_FIELD_TEXT.text(this, suggestions.combobox.open ? "hideSuggestions" : "showSuggestions"),
      icon: suggestionsIcon, controls: suggestions.combobox.listId, expanded: suggestions.combobox.open, tabIndex: -1,
      run: () => {
        this.#suggestionDraft = bound ? c.value : text;
        this.focus();
        suggestions.toggle();
      },
    }));
    const input = inputView({ id: c.id, value: text, type, keyboard: masked ? "" : this.#keyboard.value || kind.inputmode || "",
      direction: this.#inputDirection.value,
      autocomplete: this.#autocomplete.value,
      ...(this.labelled ? {} : { label: c.label }), placeholder: this.#placeholder.value, readOnly, required: c.state.required,
      disabled: !c.state.enabled, invalid: c.invalid, ...(c.describedBy ? { describedBy: c.describedBy } : {}), ...(!masked && multiline ? { rows: this.#rows.value ?? 2 } : {}),
      ...(bound ? {} : { form: { name: this.#name.value, required: this.#required.value === true && !readOnly, maxLength: this.#maxLength.value } }),
      actions, combobox: suggestions?.combobox,
      input: (text, event) => {
        const value = bound ? parseInput(c.meta, text) : text;
        this.#suggestionDraft = value;
        if (bound) this.write(value);
        else this.#value.value = text;
        if (!this.#pickingSuggestion) suggestions?.input(event);
      } });
    return suggestions ? html`${input}${suggestions.popup}` : input;
  }

  #chooseSuggestion(value: string): void {
    const input = this.querySelector("input");
    if (!input || input.disabled || input.readOnly || input.value === value) return;
    this.#pickingSuggestion = true;
    try {
      input.value = value;
      input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertReplacementText", data: value }));
    } finally {
      this.#pickingSuggestion = false;
    }
  }
}

export function suggestible(field: ControlContext["meta"]): boolean {
  return field?.type === "Edm.String" && !field.allowedValues && !isProse(field);
}

/** Long text (over 500 characters allowed) edits in a textarea that grows with it. */
function isProse(field: ControlContext["meta"]): boolean {
  return field?.type === "Edm.String" && !field.allowedValues && (field.maxLength ?? 0) > 500;
}

define("aster-field", Field);
