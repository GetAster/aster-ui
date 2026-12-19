import { effect } from "@preact/signals-core";
import type { EditModel, Value } from "@getaster/data";
import { define, type View } from "../base/element.ts";
import { BoundField, type ControlContext } from "../field/bound-field.ts";
import { STANDALONE_TEXT, firstInvalidOfPass, validateValidationMessages, type FieldValidationMessages } from "../field/standalone.ts";
import { messagesOf } from "../messages/messages.ts";
import { ChoiceState, SELECT_TEXT, choiceView, type Option } from "./choice.ts";

/**
 * A select-only combobox not bound to a form: `options`, a `value`, and a
 * `change` event with the chosen value. Filter rows and toolbars use it.
 *
 * It also takes part in a native `<form>`: with a `name` it submits its
 * value, `required` blocks an empty choice, a failed `requestSubmit()` or
 * `reportValidity()` shows the message under it and focuses the first invalid
 * control, and `form.reset()` returns it to `defaultValue`. A shown label,
 * hint and error follow a bound field's.
 */
export class Choice extends BoundField {
  static readonly formAssociated = true;
  readonly #internals = this.attachInternals();
  readonly #options = this.prop<readonly Option[]>([]);
  readonly #value = this.prop<Value | undefined>(undefined);
  readonly #placeholder = this.prop<string | undefined>(undefined);
  readonly #filter = this.prop(false);
  readonly #clearable = this.prop(false);
  readonly #noResults = this.prop<string | undefined>(undefined);
  readonly #disabled = this.prop(false);
  readonly #name = this.prop("");
  readonly #required = this.prop<boolean | undefined>(undefined);
  readonly #defaultValue = this.prop<Value | undefined>(undefined);
  readonly #validationMessages = this.prop<FieldValidationMessages | undefined>(undefined);
  readonly #state = new ChoiceState();
  #custom = "";

  /** A choice is never bound; `Select` is the bound control. */
  override get model(): EditModel | undefined {
    return undefined;
  }
  override set model(v: EditModel | undefined) {
    if (v !== undefined) throw new TypeError("Choice is not bound to an edit model; use Select for a bound field");
  }

  /** The combobox's accessible name, shown above it when `labelled`. Default `""`. */
  override get label(): string {
    return super.label;
  }
  override set label(v: string) {
    super.label = v;
  }
  get options(): readonly Option[] {
    return this.#options.value;
  }
  set options(v: readonly Option[]) {
    this.#options.value = v;
  }
  get value(): Value | undefined {
    return this.#value.value;
  }
  set value(v: Value | undefined) {
    this.#value.value = v;
  }
  get placeholder(): string {
    return this.#placeholder.value ?? SELECT_TEXT.text(this, "choose");
  }
  set placeholder(v: string) {
    this.#placeholder.value = v;
  }
  /** Filters the list as the person types. Default `false`. */
  get filter(): boolean {
    return this.#filter.value;
  }
  set filter(v: boolean) {
    this.#filter.value = v;
  }
  /** Shows a clear button while a value is chosen. Default `false`. */
  get clearable(): boolean {
    return this.#clearable.value;
  }
  set clearable(v: boolean) {
    this.#clearable.value = v;
  }
  /** What the filtered list says when nothing matches. Default "No matches". */
  get noResults(): string {
    return this.#noResults.value ?? SELECT_TEXT.text(this, "noResults");
  }
  set noResults(v: string) {
    this.#noResults.value = v;
  }
  /** Removes the choice from the tab order and stops it opening. Default `false`. */
  get disabled(): boolean {
    return this.#disabled.value;
  }
  set disabled(v: boolean) {
    this.#disabled.value = v;
  }
  /** The name the value is submitted under in a `<form>`. Default `""`: not submitted. */
  get name(): string {
    return this.#name.value;
  }
  set name(v: string) {
    if (typeof v !== "string") throw new TypeError("name must be text");
    this.#name.value = v.trim();
    // A form-associated element submits under its `name` attribute.
    if (this.#name.value) this.setAttribute("name", this.#name.value);
    else this.removeAttribute("name");
  }
  /** `true` blocks an empty choice and `false` shows "Optional" beside a shown label. Default `undefined`: neither. */
  get required(): boolean | undefined {
    return this.#required.value;
  }
  set required(v: boolean | undefined) {
    if (v !== undefined && typeof v !== "boolean") throw new TypeError("required must be a boolean or undefined");
    this.#required.value = v;
  }
  /** What `form.reset()` restores. Default `undefined`: no choice. */
  get defaultValue(): Value | undefined {
    return this.#defaultValue.value;
  }
  set defaultValue(v: Value | undefined) {
    this.#defaultValue.value = v;
  }
  /** Replaces the built-in `required` message for this choice. Default `undefined`. */
  get validationMessages(): FieldValidationMessages | undefined {
    return this.#validationMessages.value;
  }
  set validationMessages(v: FieldValidationMessages | undefined) {
    validateValidationMessages(v, "Choice");
    this.#validationMessages.value = v === undefined ? undefined : { ...v };
  }
  /** The `<form>` that owns this choice, or `null`. */
  get form(): HTMLFormElement | null {
    return this.#internals.form;
  }
  /** The message shown now, or `""`. */
  get validationMessage(): string {
    return this.#internals.validationMessage;
  }
  /** Sets a message that makes the choice invalid until another is chosen or it is cleared with `""`. */
  setCustomValidity(message: string): void {
    this.#custom = message;
    this.#publish();
    if (this.standaloneError.peek() !== undefined) this.standaloneError.value = this.#internals.validationMessage || undefined;
  }
  /** Whether the choice satisfies its constraints. Shows nothing and fires no event. */
  checkValidity(): boolean {
    return this.#internals.validity.valid;
  }
  /** Like `checkValidity()`, and shows the message and focuses the choice when it fails. */
  reportValidity(): boolean {
    return this.#internals.reportValidity();
  }

  formResetCallback(): void {
    this.#custom = "";
    this.standaloneError.value = undefined;
    this.#value.value = this.#defaultValue.peek();
    this.#publish();
  }

  formDisabledCallback(disabled: boolean): void {
    this.formDisabled.value = disabled;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // The form association follows these at once, not at the next commit.
    this.onDisconnect(effect(() => {
      this.#value.value;
      this.#name.value;
      this.#required.value;
      this.#validationMessages.value;
      this.#disabled.value;
      this.hostDisabled;
      this.formDisabled.value;
      this.#publish();
    }));
    this.listen(this, "invalid", (event) => {
      if (event.target !== this) return;
      event.preventDefault();
      this.standaloneError.value = this.#internals.validationMessage || undefined;
      if (firstInvalidOfPass(this.form)) this.focus();
    });
    this.listen(this, "focusout", (event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (this.validateOn === "exit" && !(next instanceof Node && this.contains(next))) this.standaloneError.value = this.#internals.validationMessage || undefined;
    });
  }

  override focus(options?: FocusOptions): void {
    this.querySelector<HTMLElement>("[role=combobox]")?.focus(options);
  }

  protected override standaloneRequired(): boolean | undefined {
    return this.#required.value;
  }

  protected override updated(): void {
    this.#publish();
  }

  /** Mirrors the value and its constraints onto the form association. */
  #publish(): void {
    // A disabled choice submits nothing and is barred from validation.
    if (this.#disabled.peek() || this.hostDisabled || this.formDisabled.peek()) {
      this.#internals.setFormValue(null);
      this.#internals.setValidity({});
      return;
    }
    const value = this.#value.peek();
    this.#internals.setFormValue(this.#name.peek() && value !== null && value !== undefined ? String(value) : null);
    const missing = this.#required.peek() === true && (value === null || value === undefined || value === "");
    const anchor = this.querySelector<HTMLElement>("[role=combobox]") ?? undefined;
    if (this.#custom) this.#internals.setValidity({ customError: true }, this.#custom, anchor);
    else if (missing) {
      this.#internals.setValidity({ valueMissing: true }, this.#validationMessages.peek()?.required ?? STANDALONE_TEXT.text(this, "required"), anchor);
    } else this.#internals.setValidity({});
  }

  protected control(c: ControlContext): View {
    const disabled = this.#disabled.value || !c.state.enabled;
    return choiceView(this.#state, {
      id: c.id,
      options: this.#options.value,
      value: this.#value.value,
      placeholder: this.placeholder,
      ...(this.labelled ? { labelledBy: `${c.id}-label` } : { label: c.label }),
      filter: this.#filter.value,
      clearable: this.#clearable.value,
      noResults: this.noResults,
      messages: messagesOf(this),
      disabled,
      required: c.state.required,
      invalid: c.invalid,
      ...(c.describedBy ? { describedBy: c.describedBy } : {}),
      choose: (v) => {
        this.#custom = "";
        this.#value.value = v;
        this.emit("change", v);
        if (this.standaloneError.peek() !== undefined || this.validateOn === "change") {
          this.#publish();
          this.standaloneError.value = this.#internals.validationMessage || undefined;
        }
      },
    });
  }
}

define("aster-choice", Choice);
