import type { EditModel, Field as FieldMeta, FieldState, Value } from "@getaster/data";
import { maskedValueError } from "./masked-error.ts";
import { DEFAULT_STATE } from "@getaster/data";
import { html, nothing } from "lit-html";
import { AsterElement, uid, type View } from "../base/element.ts";
import { formatValue } from "./values.ts";
import { fieldText } from "./presentation.ts";
import { scopeOf } from "../base/scope.ts";
import { defineMessages, messagesOf } from "../messages/messages.ts";

const FIELD_TEXT = defineMessages("aster.field", {
  hidden: "Hidden",
  readOnlyHere: "Read-only in this form.",
  disabledHere: "Disabled in this form.",
  empty: "empty",
  added: "Added in this change",
  changed: "Changed, not saved yet",
  changedWas: "Changed, not saved yet; was {was}",
  changedHere: "Changed in this change",
  changedHereWas: "Changed in this change; was {was}",
  revertSaved: "Revert to the saved value",
  was: "Was {was}",
  revertTo: "Revert {label} to {was}",
  revert: "Revert",
  optional: "Optional",
  suggested: "Suggested value",
});

/**
 * Where a shown label sits: above the control, or before it on the same
 * line. A check also takes `"end"`, after its box.
 */
export type LabelPosition = "above" | "start" | "end";

/** When a bound field revalidates its own value. */
export type ValidateOn = "submit" | "change" | "exit";

/** What a control needs to render itself inside a bound field. */
export interface ControlContext {
  readonly id: string;
  readonly name: string;
  readonly meta: FieldMeta | undefined;
  readonly value: Value | undefined;
  readonly state: FieldState;
  /** `aria-describedby` for the control: its error, hint, reasons and pending note. */
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
  readonly label: string;
}

/**
 * A control bound to one field of an edit model, with what every field
 * shows: its label and required marker, pending styling and a revert, the
 * read-only reason, and the error under it.
 *
 * The field's state (from metadata and page rules) decides: a hidden field
 * renders nothing and a read-only one shows its reason. Most fields are
 * required, so the label marks the optional ones; the control carries
 * `aria-required` either way.
 * Pending is the model's: the value differs from the baseline, or it's forced.
 * A value the server hides on this record shows as a read-only box saying
 * "Hidden", whatever the control, with the reason as its description.
 */
export abstract class BoundField extends AsterElement {
  readonly #hostReadOnly = this.prop(false);
  readonly #hostDisabled = this.prop(false);
  readonly #model = this.prop<EditModel | undefined>(undefined);
  readonly #field = this.prop("");
  readonly #label = this.prop("");
  readonly #labelled = this.prop(false);
  readonly #labelPosition = this.prop<LabelPosition>("above");
  readonly #shared = this.prop<ReadonlyMap<string, string>>(new Map());
  readonly #hint = this.prop("");
  readonly #showErrors = this.prop(true);
  readonly #validateOn = this.prop<ValidateOn>("submit");
  readonly #uid = uid("aster-field");
  /** The message a field with no model shows under its control; its subclass sets and clears it. */
  protected readonly standaloneError = this.prop<string | undefined>(undefined);
  /** Whether the owning form or fieldset disables the control. */
  protected readonly formDisabled = this.prop(false);

  /** Host restrictions only narrow this control; shared policy belongs to the edit session. */
  get hostReadOnly(): boolean { return this.#hostReadOnly.value; }
  set hostReadOnly(value: boolean) {
    if (typeof value !== "boolean") throw new TypeError("hostReadOnly must be a boolean");
    this.#hostReadOnly.value = value;
  }
  get hostDisabled(): boolean { return this.#hostDisabled.value; }
  set hostDisabled(value: boolean) {
    if (typeof value !== "boolean") throw new TypeError("hostDisabled must be a boolean");
    this.#hostDisabled.value = value;
  }

  get model(): EditModel | undefined {
    return this.#model.value;
  }
  set model(v: EditModel | undefined) {
    this.#model.value = v;
  }
  get field(): string {
    return this.#field.value;
  }
  set field(v: string) {
    this.#field.value = v;
  }
  /** The label; defaults to the field's title from metadata. */
  get label(): string {
    return this.#label.value;
  }
  set label(v: string) {
    this.#label.value = v;
  }
  /** Show the label above the control. Otherwise it's the accessible name only. */
  get labelled(): boolean {
    return this.#labelled.value;
  }
  set labelled(v: boolean) {
    this.#labelled.value = v;
  }

  /**
   * Where a shown label sits. Default `"above"`. `"start"` puts the label,
   * its "Optional" marker and Revert before the control, following the text
   * direction; hints, reasons and errors stay below the control.
   */
  get labelPosition(): LabelPosition {
    return this.#labelPosition.value;
  }
  set labelPosition(v: LabelPosition) {
    const allowed = this.labelPositions();
    if (!allowed.includes(v)) throw new TypeError(`${this.localName} labelPosition must be ${allowed.join(", ")}`);
    this.#labelPosition.value = v;
  }

  /**
   * Reasons shown once for several fields, by the id of the element that
   * shows them; such a reason isn't repeated here, only referenced.
   */
  get sharedReasons(): ReadonlyMap<string, string> {
    return this.#shared.value;
  }
  set sharedReasons(v: ReadonlyMap<string, string>) {
    this.#shared.value = v;
  }

  /** Help text under the control, in addition to the label. */
  get hint(): string {
    return this.#hint.value;
  }
  set hint(v: string) {
    this.#hint.value = v;
  }

  /** Whether to draw the error under the control. Default `true`; the control still reports `aria-invalid`. */
  get showErrors(): boolean {
    return this.#showErrors.value;
  }
  set showErrors(v: boolean) {
    this.#showErrors.value = v;
  }

  /**
   * When the field revalidates itself: only when the host validates
   * (`"submit"`, the default), after every edit (`"change"`), or when focus
   * leaves it (`"exit"`).
   */
  get validateOn(): ValidateOn {
    return this.#validateOn.value;
  }
  set validateOn(v: ValidateOn) {
    if (v !== "submit" && v !== "change" && v !== "exit") throw new TypeError('validateOn must be "submit", "change" or "exit"');
    this.#validateOn.value = v;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.listen(this, "focusout", (event) => {
      if (this.#validateOn.peek() !== "exit") return;
      const next = (event as FocusEvent).relatedTarget;
      if (next instanceof Node && this.contains(next)) return;
      const model = this.#model.peek();
      const name = this.#field.peek();
      if (model?.type.field(name)) model.validateField(name);
    });
  }

  protected abstract control(c: ControlContext): View;

  /**
   * A save outcome is announced once, by the summary that presents it, so a
   * field showing one of its messages stays quiet. Validation while typing
   * still alerts.
   */
  #announcedBySummary(model: EditModel | undefined, name: string, message: string | undefined): boolean {
    const outcome = model?.outcome.value;
    if (!outcome || message === undefined || !outcome.problems.some(p => p.target === name && p.message === message)) return false;
    if (this.closest("aster-form, aster-grid")) return true;
    return [...document.querySelectorAll<HTMLElement & { model?: unknown }>("aster-problems")].some(el => el.model === model);
  }

  /** Control-specific validation supplements the model's errors. */
  protected validation(_meta: FieldMeta | undefined, _value: Value | undefined): string | undefined { return undefined; }

  /** The label positions this field accepts. */
  protected labelPositions(): readonly LabelPosition[] { return ["above", "start"]; }

  /** True when the control draws a shown label itself, on its own line, instead of the head above. */
  protected labelBeside(): boolean { return false; }

  /** For a field with no model: `true` is required, `false` is optional and says so, `undefined` is neither. */
  protected standaloneRequired(): boolean | undefined { return undefined; }

  /** Whether the heading can describe this field as optional. */
  protected showsOptional(_meta: FieldMeta): boolean { return true; }

  /** The frame and anything beside it; a subclass can wrap the control. */
  protected row(c: ControlContext): View {
    return this.control(c);
  }

  protected concealsValue(): boolean { return false; }

  /** A value as words, for the revert's label; a picker names the record. */
  /** A value in words, such as the saved value a change can revert to; under a region, the region's way. */
  protected describe(meta: FieldMeta | undefined, value: Value | undefined): string {
    const regional = scopeOf(this)?.regional?.value;
    return regional && value !== null && value !== undefined ? fieldText(meta, value, undefined, regional, messagesOf(this)) : formatValue(meta, value);
  }

  #hiddenValue(c: ControlContext): View {
    return html`<label class="aster-field aster-field-hidden" data-ring-owner>
      <input id=${c.id} type="text" readonly .value=${""} placeholder=${FIELD_TEXT.text(this, "hidden")}
        aria-label=${this.#labelled.value ? nothing : c.label}
        aria-describedby=${c.describedBy ?? nothing}>
    </label>`;
  }

  /** Writes the bound field; `unread` marks text the control couldn't read (see `EditModel.set`). */
  protected write(value: Value, options: { readonly unread?: boolean } = {}): void {
    const model = this.#model.peek();
    if (!model) return;
    const name = this.#field.peek();
    if (!this.#writable()) return;
    model.set(name, value, options);
    if (this.#validateOn.peek() === "change") model.validateField(name);
  }

  #writable(): boolean {
    const model = this.#model.peek();
    const name = this.#field.peek();
    if (!model || !model.type.field(name) || this.#hostReadOnly.peek() || this.#hostDisabled.peek() || model.hidden.peek().has(name)) return false;
    const state = model.state(name).peek();
    return state.visible && state.enabled && !state.readOnly;
  }

  protected render(): View {
    const model = this.#model.value;
    const name = this.#field.value;
    const meta = model?.type.field(name);
    const sharedState = model && meta ? model.state(name).value : DEFAULT_STATE;
    const standalone = model === undefined;
    const requested = standalone ? this.standaloneRequired() : undefined;
    const state = {
      ...sharedState,
      ...(standalone ? { required: requested === true } : {}),
      readOnly: sharedState.readOnly || this.#hostReadOnly.value,
      enabled: sharedState.enabled && !this.#hostDisabled.value && !(standalone && this.formDisabled.value),
      reasons: {
        ...sharedState.reasons,
        ...(this.#hostReadOnly.value ? { readOnly: sharedState.reasons.readOnly ?? FIELD_TEXT.text(this, "readOnlyHere") } : {}),
        ...(this.#hostDisabled.value ? { enabled: sharedState.reasons.enabled ?? FIELD_TEXT.text(this, "disabledHere") } : {}),
      },
    };
    this.hidden = !state.visible;
    if (!state.visible) return nothing;
    const hidden = model?.hidden.value.has(name) ?? false;
    const concealed = this.concealsValue();
    const value = model?.values.value[name];
    const message = model?.errors.value[name]?.[0] ?? this.validation(meta, value) ?? (standalone ? this.standaloneError.value : undefined);
    const error = concealed && message !== undefined ? maskedValueError(value, state.required && !hidden, messagesOf(this)) : message;
    const pending = model && meta ? model.pending(name).value : false;
    const hint = this.#hint.value;
    const showErrors = this.#showErrors.value;
    const reason = state.readOnly ? state.reasons.readOnly : undefined;
    const disabledReason = state.enabled ? undefined : state.reasons.enabled;
    const sharedId = (text: string | undefined) => (text === undefined ? undefined : this.#shared.value.get(text));
    const hintId = hint ? `${this.#uid}-hint` : undefined;
    const errorId = showErrors && error ? `${this.#uid}-error` : undefined;
    const reasonShared = sharedId(reason);
    const disabledShared = sharedId(disabledReason);
    const reasonId = reason ? reasonShared ?? `${this.#uid}-reason` : undefined;
    const disabledId = disabledReason ? disabledShared ?? `${this.#uid}-disabled` : undefined;
    const pendingId = `${this.#uid}-pending`;
    const suggestedId = `${this.#uid}-suggested`;
    const suggested = !hidden && !state.readOnly && (model?.derived(name).value ?? false);
    // A new record's fields aren't "changed"; a new list row says it's new in its first cell. A replay says what its change did.
    const replay = model?.replaying ?? false;
    const changed = pending && (replay || !model?.isNew.value);
    const label = this.#label.value || meta?.title || name;
    const c: ControlContext = {
      id: this.#uid,
      name,
      meta,
      value,
      state,
      describedBy: [errorId ?? "", hintId ?? "", reasonId ?? "", disabledId ?? "", changed ? pendingId : "", suggested ? suggestedId : ""].filter(Boolean).join(" ") || undefined,
      invalid: error !== undefined,
      label,
    };
    this.setAttribute("data-field", name);
    this.toggleAttribute("data-pending", pending);
    this.toggleAttribute("data-readonly", state.readOnly);
    this.toggleAttribute("data-disabled", !state.enabled);
    this.toggleAttribute("data-value-hidden", hidden);
    this.toggleAttribute("data-suggested", suggested);
    const was = concealed ? undefined : this.describe(meta, model?.baseline.value[name]) || FIELD_TEXT.text(this, "empty");
    // Pending is drawn as a dot and an edge; this says it in words.
    const added = replay && (model?.baseline.value[name] ?? null) === null && model?.values.value[name] !== undefined && Object.keys(model.baseline.value).length === 0;
    const pendingText = added ? FIELD_TEXT.text(this, "added")
      : was === undefined ? FIELD_TEXT.text(this, replay ? "changedHere" : "changed")
      : FIELD_TEXT.text(this, replay ? "changedHereWas" : "changedWas", { was });
    const revert =
      pending && !state.readOnly && state.enabled && !model?.isNew.value
        ? html`<button type="button" class="aster-revert" title=${concealed ? FIELD_TEXT.text(this, "revertSaved") : FIELD_TEXT.text(this, "was", { was: was! })}
            aria-label=${concealed ? FIELD_TEXT.text(this, "revertSaved") : FIELD_TEXT.text(this, "revertTo", { label, was: was! })}
            @click=${() => { if (this.#writable()) model?.revert(name); }}>${FIELD_TEXT.text(this, "revert")}</button>`
        : nothing;
    const beside = this.#labelled.value && this.labelBeside();
    // CSS puts the head in a column before the control.
    if (this.#labelled.value && !beside && this.#labelPosition.value === "start") this.setAttribute("data-label-position", "start");
    else this.removeAttribute("data-label-position");
    const row = hidden ? this.#hiddenValue(c) : this.row(c);
    return html`${this.#labelled.value && !beside
        ? html`<div class="aster-field-head">
            <label class="aster-field-label" id=${`${this.#uid}-label`} for=${this.#uid}>${label}</label>
            ${(meta ? this.showsOptional(meta) && !state.required : requested === false) && !state.readOnly ? html`<span class="aster-optional">${FIELD_TEXT.text(this, "optional")}</span>` : nothing}
            ${revert}
          </div>`
        : nothing}
      ${beside ? html`<div class="aster-field-line">${row}${revert}</div>` : row}
      ${hint && hintId ? html`<p class="aster-hint" id=${hintId}>${hint}</p>` : nothing}
      ${suggested ? html`<p class="aster-hint" id=${suggestedId}>${FIELD_TEXT.text(this, "suggested")}</p>` : nothing}
      ${changed ? html`<span class="aster-sr-only" id=${pendingId}>${pendingText}</span>` : nothing}
      ${reason && reasonId && !reasonShared ? html`<p class="aster-hint" id=${reasonId}>${reason}</p>` : nothing}
      ${disabledReason && disabledId && !disabledShared ? html`<p class="aster-hint" id=${disabledId}>${disabledReason}</p>` : nothing}
      ${showErrors && error && errorId ? html`<p class="aster-error" id=${errorId} role=${this.#announcedBySummary(model, name, message) ? nothing : "alert"}>${error}</p>` : nothing}`;
  }
}
