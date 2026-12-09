import "../status/status-icon.ts";
import { formPresentationRecord } from "./presentation-record.ts";
import { presentField, resolveFieldPresentation, type FieldPresentation } from "../field/presentation.ts";
import { autocompleteToken, maskedText, type MaskedText } from "../field/text-config.ts";
import { validateTextSuggestions, type TextSuggestions } from "../field/suggestions.ts";
import type { FieldAction } from "../field/actions.ts";
import type { Collection, EditModel, Value } from "@getaster/data";
import type { PickerOptions } from "../picker/options.ts";
import { TreeChoices } from "../picker/tree-choices.ts";
import { html, type TemplateResult } from "lit-html";
import { styles } from "../base/styles.ts";
import type { View } from "../base/element.ts";
import type { ValueFormat } from "../format.ts";
import type { ControlContext, LabelPosition } from "../field/bound-field.ts";
import "../date/date-field.ts";
import "../field/check.ts";
import { suggestible } from "../field/field.ts";
import "../field/number-field.ts";
import "../picker/picker.ts";
import "../picker/tree-picker.ts";
import "../select/select.ts";
import "../radio/radio-group.ts";
import type { RadioConfig } from "../radio/config.ts";
import "../slider/slider.ts";
import "./custom-field.ts";
import type { ValidateOn } from "./features.ts";

/** The editors the form can be told to use for a field. */
export type FormControlName = "text" | "multiline" | "number" | "slider" | "date" | "check" | "select" | "radio" | "picker";

/** What a custom editor gets: the bound field's context plus a write that respects the field's state. */
export interface FormControlContext extends ControlContext {
  readonly write: (value: Value) => void;
}

/** A JavaScript-only editor renderer; composition catalogs reject it. */
export type FormControlRender = (context: FormControlContext) => View;

/** A typed editor override: a control name, or a renderer for a custom control. */
export type FormControl = FormControlName | FormControlRender;

/** What [[staticMethod:controlFor]] accepts. Only `labelled` is required. */
export interface ControlOptions {
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly presentation?: FieldPresentation;
  /** A foreign key's choices; when given the default control is a picker, or a tree picker for a [[class:TreeChoices]]. */
  readonly options?: Collection | PickerOptions | TreeChoices | undefined;
  readonly labelled: boolean;
  /** Where the label sits. Default "above". Only a checkbox also accepts "end". */
  readonly labelPosition?: LabelPosition | undefined;
  readonly span?: number | undefined;
  readonly sharedReasons?: ReadonlyMap<string, string> | undefined;
  /** A label override; default: the field's metadata title. */
  readonly title?: string | undefined;
  /** Help text under the control. */
  readonly hint?: string | undefined;
  /** Placeholder text, for the controls that have one. */
  readonly placeholder?: string | undefined;
  /** Masks a single-line text field, with an optional reveal button. */
  readonly masked?: MaskedText | undefined;
  /** Browser autocomplete tokens for text fields. */
  readonly autocomplete?: string | undefined;
  /** Optional completions for free text. */
  readonly suggestions?: TextSuggestions | undefined;
  /** Buttons for a text field or tree picker. */
  readonly actions?: readonly FieldAction[] | undefined;
  /** A typed editor override, or a custom renderer (JavaScript only). */
  readonly control?: FormControl | undefined;
  /** Options and appearance for `control: "radio"`; refused with any other control. */
  readonly radio?: RadioConfig | undefined;
  readonly describeValue?: ((value: Value | undefined) => string) | undefined;
  /** An action beside a text or multiline field, drawn after its frame. */
  readonly trailing?: View | undefined;
  /** How a number reads while its input is not focused, for the number control. */
  readonly format?: ValueFormat | undefined;
  /** When to revalidate the field. Default `"submit"`. */
  readonly validateOn?: ValidateOn;
  /** Draw the error under the field. Default `true`. */
  readonly showErrors?: boolean;
}

const NONE: ReadonlyMap<string, string> = new Map();

/**
 * The tree a foreign key points into, when metadata makes its target set a tree. A tree's own parent field is
 * left out: its choices must exclude the record and its subtree, which only the host can say.
 */
function treeOf(model: EditModel, name: string): TreeChoices | undefined {
  const link = model.type.navigations.find((n) => !n.collection && n.keys.length === 1 && n.keys[0]![0] === name);
  if (!link) return undefined;
  const tree = TreeChoices.of(model.ctx, link.target);
  return tree && !(link.target === model.entitySet && tree.spec.parentField === name) ? tree : undefined;
}

/** The control metadata picks for a field, before any override. */
export function metadataControl(model: EditModel, name: string, options: ControlOptions["options"]): FormControlName | "tree-picker" {
  if (options instanceof TreeChoices) return "tree-picker";
  if (options) return "picker";
  if (treeOf(model, name)) return "tree-picker";
  const field = model.type.field(name);
  if (field?.type === "Edm.Boolean") return "check";
  if (field?.allowedValues) return "select";
  switch (field?.type) {
    case "Edm.Date":
      return "date";
    case "Edm.Byte":
    case "Edm.SByte":
    case "Edm.Int16":
    case "Edm.Int32":
    case "Edm.Int64":
    case "Edm.Decimal":
    case "Edm.Single":
    case "Edm.Double":
      return "number";
    default:
      return "text";
  }
}

/**
 * The control for one field, chosen from metadata: a foreign key with
 * `options` gives a picker, a Boolean a checkbox, allowed values a select,
 * a Date the date field, anything else a field. `control` replaces that
 * choice with a named editor, or with a renderer that draws its own.
 */
export function controlFor(model: EditModel, name: string, opts: ControlOptions): TemplateResult {
  const style = styles({ "--span": opts.span || undefined });
  const shared = opts.sharedReasons ?? NONE;
  const labelled = opts.labelled;
  const label = opts.title ?? "";
  const hint = opts.hint ?? "";
  const placeholder = opts.placeholder ?? "";
  const showErrors = opts.showErrors ?? true;
  const validateOn = opts.validateOn ?? "submit";
  const control = typeof opts.control === "function" ? opts.control : opts.control ?? metadataControl(model, name, opts.options);
  if (opts.masked !== undefined && !maskedText.validate(opts.masked))
    throw new TypeError(`Field '${name}' needs a boolean or reveal settings for masked`);
  if (opts.masked && (control !== "text" || model.type.field(name)?.type !== "Edm.String"))
    throw new TypeError(`Field '${name}' needs a single-line Edm.String editor to use masked`);
  if (opts.autocomplete !== undefined && (!autocompleteToken.validate(opts.autocomplete) || (control !== "text" && control !== "multiline")))
    throw new TypeError(`Field '${name}' needs text autocomplete tokens on a text or multiline editor`);
  if (opts.suggestions !== undefined) {
    validateTextSuggestions(opts.suggestions, `Field '${name}'.suggestions`);
    if (control !== "text" || opts.masked || opts.options || !suggestible(model.type.field(name))) {
      throw new TypeError(`Field '${name}'.suggestions needs unmasked single-line text`);
    }
  }
  let labelPosition = opts.labelPosition ?? "above";
  if (labelPosition === "end" && control !== "check") {
    console.warn(`Field '${name}' needs a checkbox to use labelPosition: "end". Using "above".`);
    labelPosition = "above";
  }
  const actions = opts.actions ?? [];
  if (actions.length && control !== "text" && control !== "multiline" && control !== "tree-picker")
    throw new TypeError(`Field '${name}' must use a text field or tree picker to show in-field actions`);
  if (opts.radio !== undefined && control !== "radio") throw new TypeError(`Field '${name}' has radio settings but doesn't use control: "radio"`);
  const display = opts.presentation ?? resolveFieldPresentation(model.type.field(name), name);
  if (!opts.masked && (opts.readOnly || model.state(name).value.readOnly) && Object.keys(display).length) {
    const render = (context: FormControlContext): View => {
      const record = formPresentationRecord(model);
      const hidden = new Set([...record.hidden ?? [], ...model.type.fields.filter(field => !model.state(field.name).value.visible).map(field => field.name)]);
      return html`${presentField({ ...record, field: context.meta, name, value: record.entity[name], key: model.key.value ?? "", hidden }, display)}`;
    };
    return html`<aster-custom-field ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
      .label=${label} .labelPosition=${labelPosition === "end" ? "above" : labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .renderControl=${render}
      .describeValue=${opts.describeValue}></aster-custom-field>`;
  }
  if (typeof control === "function") {
    return html`<aster-custom-field ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
      .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .renderControl=${control}
      .describeValue=${opts.describeValue}></aster-custom-field>`;
  }
  switch (control) {
    case "picker":
      return html`<aster-picker ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn}
        .placeholder=${placeholder} .options=${opts.options instanceof TreeChoices ? undefined : opts.options}></aster-picker>`;
    case "tree-picker":
      return html`<aster-tree-picker ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn}
        .placeholder=${placeholder} .options=${opts.options instanceof TreeChoices ? opts.options : treeOf(model, name)} .actions=${actions}></aster-tree-picker>`;
    case "check":
      return html`<aster-check ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn}></aster-check>`;
    case "select":
      return html`<aster-select ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .placeholder=${placeholder}></aster-select>`;
    case "radio":
      return html`<aster-radio-group ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn}
        .choices=${opts.radio?.choices} .choiceDetails=${opts.radio?.choiceDetails} .appearance=${opts.radio?.appearance ?? "list"}></aster-radio-group>`;
    case "date":
      return html`<aster-date ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .placeholder=${placeholder}></aster-date>`;
    case "number":
      return html`<aster-number-field ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .placeholder=${placeholder} .format=${opts.format}></aster-number-field>`;
    case "slider":
      return html`<aster-slider ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn}></aster-slider>`;
    case "multiline":
      return html`<aster-field ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .placeholder=${placeholder} .multiline=${true} .autocomplete=${opts.autocomplete} .trailing=${opts.trailing} .actions=${actions}></aster-field>`;
    case "text":
      return html`<aster-field ${style} .model=${model} .field=${name} .labelled=${labelled} .sharedReasons=${shared} .hostReadOnly=${opts.readOnly ?? false} .hostDisabled=${opts.disabled ?? false}
        .label=${label} .labelPosition=${labelPosition} .hint=${hint} .showErrors=${showErrors} .validateOn=${validateOn} .placeholder=${placeholder} .masked=${opts.masked ?? false} .autocomplete=${opts.autocomplete}
        .suggestions=${opts.suggestions} .trailing=${opts.trailing} .actions=${actions}></aster-field>`;
  }
}
