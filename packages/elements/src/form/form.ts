import { resolveFieldPresentation, validateFieldPresentations, type FieldPresentations, type FieldPresentation } from "../field/presentation.ts";
import type { FieldAction } from "../field/actions.ts";
import type { Collection, EditModel, Value } from "@getaster/data";
import { effect, type ReadonlySignal } from "@preact/signals-core";
import { html, nothing } from "lit-html";
import { styles } from "../base/styles.ts";
import type { PickerOptions } from "../picker/options.ts";
import type { TreeChoices } from "../picker/tree-choices.ts";
import type { LabelPosition } from "../field/bound-field.ts";
import { AsterElement, define, uid, type View } from "../base/element.ts";
import "../field/field.ts";
import "../section/section.ts";
import "../problems/problems.ts";
import { validatePersonal } from "../problems/config.ts";
import type { ProblemDestination } from "../problems/config.ts";
import { maskedValueError, type MaskedText } from "../field/text-config.ts";
import { controlFor, type FormControl } from "./controls.ts";
import type { TextSuggestions } from "../field/suggestions.ts";
import type { RadioConfig } from "../radio/config.ts";
import {
  savesOnEnter,
  validationOn,
  validateFormFeatures,
  withFormFeature,
  withoutFormFeature,
  type FormFeature,
  type ValidateOn,
} from "./features.ts";
import {
  autoFocusOnError,
  errorSummaryShown,
  formColumns,
  inlineErrorsShown,
  titleOrientation,
  type FormChrome,
  type FormPolicy,
} from "./policy.ts";
import { defineMessages, messagesOf } from "../messages/messages.ts";
import { setDensity, type Density } from "../styles/density.ts";

const FORM_TEXT = defineMessages("aster.form", {
  problem: "There is 1 problem",
  problems: "There are {count} problems",
});

export type { FormFeature } from "./features.ts";
export type { FormChrome, FormPolicy } from "./policy.ts";

/** A field of the model, optionally spanning columns; `options` makes a foreign key a picker. */
export interface FormField {
  readonly field: string;
  readonly span?: number;
  readonly options?: Collection | PickerOptions | TreeChoices;
  /** A label override; default: the field's title from metadata. */
  readonly title?: string;
  /** Help text under the control. */
  readonly hint?: string;
  /** Placeholder text, for the controls that have one. */
  readonly placeholder?: string;
  /** Masks a single-line text field, with an optional reveal button. */
  readonly masked?: MaskedText;
  /** Browser autocomplete tokens for text fields. */
  readonly autocomplete?: string;
  /** Optional completions for free text. */
  readonly suggestions?: TextSuggestions;
  /** Buttons for a text field or tree picker. */
  readonly actions?: readonly FieldAction[];
  /** Restricts this host field to read-only. */
  readonly readOnly?: boolean;
  /** Disables this host field. */
  readonly disabled?: boolean;
  /** A typed editor override, or a renderer for a custom control (JavaScript only). */
  readonly control?: FormControl;
  /** Options and appearance for `control: "radio"`. */
  readonly radio?: RadioConfig;
  /** A custom control's saved value as plain text, for change and revert descriptions. */
  readonly describeValue?: (value: Value | undefined) => string;
  readonly presentation?: FieldPresentation;
  /** Draw the label. Default `true`; `false` keeps it as the control's accessible name only. */
  readonly labelled?: boolean;
  /** Where the label sits. Default "above". Only a checkbox also accepts "end". */
  readonly labelPosition?: LabelPosition;
  /** An action beside a text field, such as an Invite button (JavaScript only). Ignored by other controls. */
  readonly trailing?: View;
}

/** A value shown read-only, such as a figure derived from other fields. */
export interface FormValue {
  readonly title: string;
  readonly value: ReadonlySignal<string>;
  readonly span?: number;
}

export type FormItem = string | FormField | FormValue;

export interface FormSection {
  /** The section's heading; without one the fields are drawn as a plain grid, not collapsible, for example inside an expanded row. */
  readonly title?: string;
  readonly columns?: number;
  /** A titled section starts collapsed when false. */
  readonly open?: boolean;
  readonly items: readonly FormItem[];
}

/** What the cancelable `form-submit` event carries. */
export interface FormSubmitDetail {
  readonly model: EditModel;
}

/**
 * Fields laid out from metadata. The app gives the arrangement
 * (sections, columns, spans) and may override a field's label, hint,
 * placeholder or editor; each field's control, type, allowed values and
 * state still come from the model and its metadata. Host read-only and
 * disabled restrictions narrow controls without changing shared model policy.
 */
export class Form extends AsterElement {
  readonly #fieldPresentation = this.prop<FieldPresentations>({});
  /** Shared display overrides by field and semantic type. */
  /** This container's own density; `undefined` inherits. Reflects to `data-density`. */
  get density(): Density | undefined {
    return (this.getAttribute("data-density") as Density | null) ?? undefined;
  }
  set density(v: Density | undefined) {
    setDensity(this, v);
  }

  get fieldPresentation(): FieldPresentations { return this.#fieldPresentation.value; }
  set fieldPresentation(value: FieldPresentations) {
    validateFieldPresentations(value);
    this.#fieldPresentation.value = value;
  }

  #shared: ReadonlyMap<string, string> = new Map();
  readonly #model = this.prop<EditModel | undefined>(undefined);
  readonly #sections = this.prop<readonly FormSection[]>([]);
  readonly #level = this.prop<2 | 3 | 4>(2);
  readonly #policy = this.prop<FormPolicy>({});
  readonly #chrome = this.prop<FormChrome>({});
  readonly #personal = this.prop<readonly string[] | "all">([]);
  readonly #features = this.prop<readonly FormFeature[]>([]);
  readonly #id = uid("aster-form");

  get model(): EditModel | undefined {
    return this.#model.value;
  }
  set model(v: EditModel | undefined) {
    this.#model.value = v;
  }
  get sections(): readonly FormSection[] {
    return this.#sections.value;
  }
  set sections(v: readonly FormSection[]) {
    for (const [sectionIndex, section] of v.entries()) for (const [itemIndex, item] of section.items.entries()) {
      if (typeof item === "object" && "field" in item && "required" in item) throw new TypeError(`sections[${sectionIndex}].items[${itemIndex}].required belongs to EditModel.applyPolicy or applyRules; move requiredness to the shared edit session`);
    }
    this.#sections.value = v;
  }

  /** The sections' heading level in the page outline. */
  get headingLevel(): 2 | 3 | 4 {
    return this.#level.value;
  }
  set headingLevel(v: 2 | 3 | 4) {
    this.#level.value = v;
  }

  /** Host edit restrictions for the whole form, as [[object:FormPolicy]]. Default `{}`. */
  get policy(): FormPolicy {
    return this.#policy.value;
  }
  set policy(v: FormPolicy) {
    this.#policy.value = v;
  }

  /** Sugar for `policy.readOnly`. Default `false`. */
  get readOnly(): boolean {
    return this.#policy.value.readOnly === true;
  }
  set readOnly(v: boolean) {
    this.#policy.value = { ...this.#policy.peek(), readOnly: v };
  }

  /** Sugar for `policy.disabled`. Default `false`. */
  get disabled(): boolean {
    return this.#policy.value.disabled === true;
  }
  set disabled(v: boolean) {
    this.#policy.value = { ...this.#policy.peek(), disabled: v };
  }

  /** Which presentation surfaces the form shows, as [[object:FormChrome]]. Default `{}`. */
  get chrome(): FormChrome {
    return this.#chrome.value;
  }
  set chrome(v: FormChrome) {
    this.#chrome.value = v;
  }

  /** Sugar for `chrome.columns`: columns for sections that don't set their own. Default `2`. */
  get columns(): number {
    return formColumns(this.#chrome.value);
  }
  set columns(v: number) {
    if (!Number.isSafeInteger(v) || v < 1) throw new TypeError("columns must be a positive integer");
    this.#chrome.value = { ...this.#chrome.peek(), columns: v };
  }

  /** Sugar for `chrome.titleOrientation`: labels above (`"top"`) or beside (`"start"`) their controls. Default `"top"`. */
  get titleOrientation(): "top" | "start" {
    return titleOrientation(this.#chrome.value);
  }
  set titleOrientation(v: "top" | "start") {
    if (v !== "top" && v !== "start") throw new TypeError('titleOrientation must be "top" or "start"');
    this.#chrome.value = { ...this.#chrome.peek(), titleOrientation: v };
  }

  /** Sugar for `chrome.showInlineErrors`. Default `true`. */
  get showInlineErrors(): boolean {
    return inlineErrorsShown(this.#chrome.value);
  }
  set showInlineErrors(v: boolean) {
    this.#chrome.value = { ...this.#chrome.peek(), showInlineErrors: v };
  }

  /** Sugar for `chrome.errorSummary`. Default `false`. */
  get errorSummary(): boolean {
    return errorSummaryShown(this.#chrome.value);
  }
  set errorSummary(v: boolean) {
    this.#chrome.value = { ...this.#chrome.peek(), errorSummary: v };
  }

  /** Sugar for `chrome.autoFocus`. Default `false`. */
  /**
   * Server codes whose messages are written for the person: shown as written
   * when a save fails. Default none, so other server text goes to the console
   * and the person sees wording for the kind of failure. `"all"` shows every
   * server message as written.
   */
  get personal(): readonly string[] | "all" { return this.#personal.value; }
  set personal(v: readonly string[] | "all") { this.#personal.value = validatePersonal(v ?? []); }

  get autoFocus(): boolean {
    return autoFocusOnError(this.#chrome.value);
  }
  set autoFocus(v: boolean) {
    this.#chrome.value = { ...this.#chrome.peek(), autoFocus: v };
  }

  /** How the form behaves, as [[type:FormFeature]] descriptors. Default `[]`. */
  get features(): readonly FormFeature[] {
    return this.#features.value;
  }
  set features(v: readonly FormFeature[]) {
    validateFormFeatures(v);
    this.#features.value = v.map((entry) => ({ ...entry }));
  }

  /** Sugar for a `validation` feature's timing: `"submit"` (default), `"change"` or `"exit"`. */
  get validateOn(): ValidateOn {
    return validationOn(this.#features.value);
  }
  set validateOn(v: ValidateOn) {
    if (v !== "submit" && v !== "change" && v !== "exit") throw new TypeError('validateOn must be "submit", "change" or "exit"');
    this.#features.value = v === "submit"
      ? withoutFormFeature(this.#features.peek(), "validation")
      : withFormFeature(this.#features.peek(), { kind: "validation", on: v });
  }

  /** Sugar for a `save` feature: Enter in a single-line field saves. Default `false`. */
  get saveOnEnter(): boolean {
    return savesOnEnter(this.#features.value);
  }
  set saveOnEnter(v: boolean) {
    if (typeof v !== "boolean") throw new TypeError("saveOnEnter must be a boolean");
    this.#features.value = v ? withFormFeature(this.#features.peek(), { kind: "save" }) : withoutFormFeature(this.#features.peek(), "save");
  }

  override connectedCallback(): void {
    super.connectedCallback();
    let hadErrors = false;
    const stopFocus = effect(() => {
      const model = this.#model.value;
      if (!model || !autoFocusOnError(this.#chrome.value)) {
        hadErrors = false;
        return;
      }
      const any = Object.keys(model.errors.value).length > 0;
      // After a failed save the problems surface moves focus.
      if (any && !hadErrors && !model.outcome.value) requestAnimationFrame(() => this.focusFirst());
      hadErrors = any;
    });
    // A rule over the record that newly fails, with no field at fault, is what a save just showed: with autoFocus, the summary takes focus.
    let hadRule = false;
    const stopRuleFocus = effect(() => {
      const model = this.#model.value;
      const failing = (model?.recordErrors.value.length ?? 0) > 0;
      const alone = failing && Object.keys(model!.errors.value).length === 0;
      if (alone && !hadRule && autoFocusOnError(this.#chrome.value)) requestAnimationFrame(() => this.#focusSummary());
      hadRule = failing;
    });
    this.listen(this, "keydown", (event) => this.#keydown(event));
    this.onDisconnect(() => {
      stopFocus();
      stopRuleFocus();
    });
  }

  /** Focuses the first field with an error, or the first editable field. */
  focusFirst(): void {
    const invalid = [...this.querySelectorAll<HTMLElement>("[aria-invalid='true']")];
    const target = invalid.find(isFocusable) ?? invalid[0] ?? this.#firstFocusable("input, textarea, [role=combobox]");
    target?.focus();
  }

  protected render(): View {
    const model = this.#model.value;
    if (!model) return nothing;
    const chrome = this.#chrome.value;
    this.setAttribute("data-title-orientation", titleOrientation(chrome));
    const showErrors = inlineErrorsShown(chrome);
    this.#shared = this.#sharedReasons(model);
    const labels = this.#fieldLabels(model);
    // Field errors sit on their fields, so their summary is the page's choice; a rule over the whole record has nowhere else to show.
    const outcome = model.outcome.value;
    // A save outcome always has its heading, whatever errorSummary says; errorSummary governs only the list of client checks.
    const problems = outcome ? html`<aster-problems .model=${model} .personal=${this.#personal.value} .autoFocus=${autoFocusOnError(chrome)}
      .destinations=${() => this.#destinations()}></aster-problems>` : nothing;
    const summary = this.#summary(model, labels, errorSummaryShown(chrome), !!outcome);
    const timing = validationOn(this.#features.value);
    return html`${problems}${summary}${[...this.#shared].map(([reason, id]) => html`<p class="aster-hint aster-form-reason" id=${id}>${reason}</p>`)}
      ${this.#sections.value.map((section) => {
      const grid = html`<div class="aster-form-grid" ${styles({ "--columns": section.columns ?? formColumns(chrome) })}>
          ${section.items.map((item) => this.#item(model, item, timing, showErrors))}
        </div>`;
      if (!section.title?.trim()) return grid;
      const changed = section.items.filter(isField).filter((i) => model.pending(nameOf(i)).value).length;
      return html`<aster-section .heading=${section.title} .level=${this.#level.value} .open=${section.open ?? true}
        .summary=${changed ? `${changed} ${changed === 1 ? "change" : "changes"}` : nothing}
        .body=${grid}></aster-section>`;
    })}`;
  }

  #item(model: EditModel, item: FormItem, timing: ValidateOn, showErrors: boolean): View {
    const span = typeof item === "object" ? (item.span ?? 1) : 1;
    if (typeof item === "object" && "value" in item) {
      return html`<aster-field ${styles({ "--span": span })} .labelled=${true} .label=${item.title}
        .value=${item.value.value} .readOnly=${true}></aster-field>`;
    }
    const configured = typeof item === "object" ? item : undefined;
    return controlFor(model, nameOf(item), {
      presentation: resolveFieldPresentation(model.type.field(nameOf(item)), nameOf(item), this.#fieldPresentation.value, configured?.presentation),
      readOnly: this.#policy.value.readOnly === true || configured?.readOnly === true,
      disabled: this.#policy.value.disabled === true || configured?.disabled === true,
      options: configured?.options,
      labelled: configured?.labelled ?? true,
      labelPosition: configured?.labelPosition,
      span,
      sharedReasons: this.#shared,
      title: configured?.title,
      hint: configured?.hint,
      placeholder: configured?.placeholder,
      actions: configured?.actions,
      masked: configured?.masked,
      autocomplete: configured?.autocomplete,
      suggestions: configured?.suggestions,
      control: configured?.control,
      radio: configured?.radio,
      describeValue: configured?.describeValue,
      trailing: configured?.trailing,
      validateOn: timing,
      showErrors,
    });
  }

  /** Reasons shown once for several fields: read-only and disabled reasons repeated across fields. */
  #sharedReasons(model: EditModel): ReadonlyMap<string, string> {
    const counts = new Map<string, number>();
    for (const item of this.#sections.value.flatMap((s) => s.items).filter(isField)) {
      const state = model.state(nameOf(item)).value;
      if (!state.visible) continue;
      for (const reason of [state.readOnly ? state.reasons.readOnly : undefined, state.enabled ? undefined : state.reasons.enabled]) {
        if (reason !== undefined) counts.set(reason, (counts.get(reason) ?? 0) + 1);
      }
    }
    return new Map([...counts].filter(([, n]) => n > 1).map(([reason], i) => [reason, `${this.#id}-reason-${i}`]));
  }

  /** Field names in the layout with the text the summary should use. */
  #fieldLabels(model: EditModel): ReadonlyMap<string, string> {
    const labels = new Map<string, string>();
    for (const item of this.#sections.value.flatMap((s) => s.items).filter(isField)) {
      const name = nameOf(item);
      labels.set(name, (typeof item === "object" ? item.title : undefined) || model.type.field(name)?.title || name);
    }
    return labels;
  }

  /**
   * The errors above the sections, each a button that focuses its field. Errors on fields this
   * form doesn't place or show have nowhere else to appear, so they are listed as text, with no
   * focus target, even when the page leaves the summary off.
   */
  /** Titled sections, as places the problems surface can link into. */
  #destinations(): readonly ProblemDestination[] {
    return this.#sections.peek().flatMap((section, i) => section.title?.trim()
      ? [{ id: `section-${i}`, label: section.title, fields: section.items.filter(isField).map(nameOf) }] : []);
  }

  #summary(model: EditModel, labels: ReadonlyMap<string, string>, fields: boolean, outcome = false): View {
    const masked = new Set(this.#sections.value.flatMap(section => section.items)
      .filter(isField).filter(item => typeof item === "object" && item.masked).map(nameOf));
    const all = Object.entries(model.errors.value).map(([name, messages]) =>
      [name, masked.has(name) && messages.length
        ? [maskedValueError(model.values.value[name], model.state(name).value.required && !model.hidden.value.has(name), messagesOf(this))]
        : messages] as const);
    // With a save outcome the problems surface lists the field errors and words the failure.
    const errors = fields && !outcome ? all.filter(([name]) => labels.has(name) && model.state(name).value.visible) : [];
    const unplaced = outcome ? [] : all.filter(([name]) => !labels.has(name) || !model.state(name).value.visible);
    const formError = fields && !outcome ? model.formError.value : undefined;
    const rules = model.recordErrors.value;
    const problems = errors.length + unplaced.length + rules.length;
    if (!problems && !formError) return nothing;
    return html`<div class="aster-form-summary" role="alert" tabindex="-1">
      ${problems ? html`<p class="aster-form-summary-title">${FORM_TEXT.text(this, problems === 1 ? "problem" : "problems", { count: problems })}</p>` : nothing}
      ${formError ? html`<p class="aster-form-summary-form">${formError}</p>` : nothing}
      ${problems ? html`<ul>${errors.map(([name, messages]) => html`<li>${messages.map((message) =>
        html`<button type="button" @click=${() => this.#focusField(name)}>${labels.get(name)}: ${message}</button>`)}</li>`)}
        ${unplaced.map(([, messages]) => html`<li>${messages.join(" ")}</li>`)}
        ${rules.map((rule) => html`<li>${rule.list
          ? html`<button type="button" @click=${() => this.#focusList(rule.list!)}>${rule.message}</button>`
          : rule.message}</li>`)}</ul>` : nothing}
    </div>`;
  }

  /** Focuses the list editor showing `list`, wherever in the document it is. */
  #focusList(list: object): void {
    const root = this.getRootNode() as Document | ShadowRoot;
    const editors = [...root.querySelectorAll<HTMLElement & { list?: unknown; focusFirst?(): void }>("aster-list-editor")];
    editors.find((editor) => editor.list === list)?.focusFirst?.();
  }

  /** Moves focus to the summary, unless it is in a control being edited: a live change must never take it from a cell. */
  #focusSummary(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches("input:not([type=hidden]), textarea, select, [contenteditable], [role=combobox]")) return;
    this.querySelector<HTMLElement>(".aster-form-summary")?.focus();
  }

  /** Focuses a field by name, opening its collapsed section first and waiting for the field to take focus. */
  #focusField(name: string, frames = 5): void {
    requestAnimationFrame(() => {
      const element = this.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`);
      const section = element?.closest<HTMLElement & { open: boolean }>("aster-section");
      if (section && !section.open) section.open = true;
      element?.focus();
      // Custom editors may not be focusable themselves; hand focus to their
      // editor control, before any row chrome such as a revert button.
      if (element && !(element === document.activeElement || element.contains(document.activeElement))) {
        const editor = [...element.querySelectorAll<HTMLElement>("input:not([type=hidden]), textarea, select, [role=combobox], [contenteditable]")].find(isFocusable)
          ?? [...element.querySelectorAll<HTMLElement>("button, [tabindex]")].find(isFocusable);
        editor?.focus();
      }
      // Succeeded only when the field took focus, not when it stayed on the summary button.
      if (element && (element === document.activeElement || element.contains(document.activeElement))) return;
      if (frames > 0) this.#focusField(name, frames - 1);
    });
  }

  #firstFocusable(selector: string): HTMLElement | undefined {
    return [...this.querySelectorAll<HTMLElement>(selector)].find(isFocusable);
  }

  #keydown(event: KeyboardEvent): void {
    if (!savesOnEnter(this.#features.peek()) || this.#policy.peek().readOnly || this.#policy.peek().disabled) return;
    if (event.defaultPrevented || event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.closest("[data-readonly], [data-disabled]")) return;
    // A textarea takes its own newline; buttons, links and comboboxes have their own Enter.
    if (target.closest("textarea, button, a, [role=button], [role=combobox]:not([data-text-suggestions]), input[type=checkbox], input[type=radio]")) return;
    const model = this.#model.peek();
    if (!model) return;
    if (!this.emit<FormSubmitDetail>("form-submit", { model })) return;
    event.preventDefault();
    void model.save();
  }
}

function isField(item: FormItem): item is string | FormField {
  return typeof item === "string" || "field" in item;
}

function nameOf(item: string | FormField): string {
  return typeof item === "string" ? item : item.field;
}

/** A control that can take focus: not natively disabled, ARIA-disabled or read-only. */
function isFocusable(element: HTMLElement): boolean {
  return !element.hasAttribute("disabled") && element.getAttribute("aria-disabled") !== "true"
    && !element.hasAttribute("readonly") && element.getAttribute("aria-readonly") !== "true";
}

define("aster-form", Form);
