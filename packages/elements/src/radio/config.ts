import type { AllowedValue, Messages, Value } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";

export const RADIO_TEXT = defineMessages("aster.radio", {
  none: "None",
  notAChoice: "Not one of the choices",
});

/** One radio option: a value, its label, and optionally a description under the label and a disabled state. */
export interface RadioChoice {
  readonly value: Value;
  readonly label: string;
  /** Shorter than a hint: a line under the label, read as the option's description. */
  readonly description?: string;
  readonly disabled?: boolean;
}

/** Changes to one of the field's allowed values: a new label, a description, or disabled. */
export interface RadioChoiceDetail {
  /** Replaces the label from metadata. */
  readonly label?: string;
  /** A line under the label, read as the option's description. */
  readonly description?: string;
  /** Makes the option unavailable; the arrow keys skip it. */
  readonly disabled?: boolean;
}

/** Details keyed by an allowed value's raw value as text, as a value map is. */
export type RadioChoiceDetails = Readonly<Record<string, RadioChoiceDetail>>;

/** How the options are drawn: a plain vertical list, or cards in columns that wrap. */
export type RadioAppearance = "list" | "cards";

/** A form field's radio settings, for `control: "radio"`. */
export interface RadioConfig {
  /** Replaces the field's allowed values. Not with `choiceDetails`. */
  readonly choices?: readonly RadioChoice[];
  /** Changes some of the field's allowed values. Not with `choices`. */
  readonly choiceDetails?: RadioChoiceDetails;
  /** Default `"list"`. */
  readonly appearance?: RadioAppearance;
}

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const isValue = (value: unknown): boolean => value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value);
const optionalText = (entry: Record<string, unknown>, key: string, at: string) => {
  if (entry[key] !== undefined && typeof entry[key] !== "string") throw new TypeError(`${at}.${key} must be text`);
};
const optionalFlag = (entry: Record<string, unknown>, key: string, at: string) => {
  if (entry[key] !== undefined && typeof entry[key] !== "boolean") throw new TypeError(`${at}.${key} must be true or false`);
};

/** Checks a full list of radio options. */
export function validateRadioChoices(value: unknown, at = "choices"): asserts value is readonly RadioChoice[] {
  if (!Array.isArray(value)) throw new TypeError(`${at} must be a list of options`);
  for (let i = 0; i < value.length; i++) {
    const here = `${at}[${i}]`;
    if (!(i in value)) throw new TypeError(`${here} is missing; a list of options can't have holes`);
    const entry: unknown = value[i];
    if (!object(entry)) throw new TypeError(`${here} must be an option with a value and a label`);
    for (const key of Object.keys(entry)) if (!["value", "label", "description", "disabled"].includes(key)) throw new TypeError(`${here}.${key} is not an option setting; use value, label, description or disabled`);
    if (!("value" in entry) || !isValue(entry.value)) throw new TypeError(`${here}.value must be text, a finite number, true, false or null`);
    if (typeof entry.label !== "string") throw new TypeError(`${here}.label must be text`);
    optionalText(entry, "description", here);
    optionalFlag(entry, "disabled", here);
    // One option per value, so a bound value checks at most one radio.
    const first = value.findIndex((other: unknown) => object(other) && other.value === entry.value);
    if (first < i) throw new TypeError(`${here}.value repeats ${at}[${first}].value`);
  }
}

/** Checks details for allowed values; which values exist is checked against the field when it draws. */
export function validateRadioChoiceDetails(value: unknown, at = "choiceDetails"): asserts value is RadioChoiceDetails {
  if (!object(value)) throw new TypeError(`${at} must map raw values to option details`);
  for (const [raw, entry] of Object.entries(value)) {
    const here = `${at}[${JSON.stringify(raw)}]`;
    if (!object(entry)) throw new TypeError(`${here} must be option details`);
    for (const key of Object.keys(entry)) if (!["label", "description", "disabled"].includes(key)) throw new TypeError(`${here}.${key} is not an option detail; use label, description or disabled`);
    optionalText(entry, "label", here);
    optionalText(entry, "description", here);
    optionalFlag(entry, "disabled", here);
  }
}

export function validateRadioAppearance(value: unknown, at = "appearance"): asserts value is RadioAppearance {
  if (value !== "list" && value !== "cards") throw new TypeError(`${at} must be "list" or "cards"`);
}

/** Checks a form field's `radio` settings. */
export function validateRadioConfig(value: unknown, at = "radio"): asserts value is RadioConfig {
  if (!object(value)) throw new TypeError(`${at} must be radio settings`);
  for (const key of Object.keys(value)) if (!["choices", "choiceDetails", "appearance"].includes(key)) throw new TypeError(`${at}.${key} is not a radio setting; use choices, choiceDetails or appearance`);
  if (value.choices !== undefined && value.choiceDetails !== undefined) throw new TypeError(`${at} takes choices or choiceDetails, not both`);
  if (value.choices !== undefined) validateRadioChoices(value.choices, `${at}.choices`);
  if (value.choiceDetails !== undefined) validateRadioChoiceDetails(value.choiceDetails, `${at}.choiceDetails`);
  if (value.appearance !== undefined) validateRadioAppearance(value.appearance, `${at}.appearance`);
}

/** An option as drawn: `none` marks the generated "None", which no detail key reaches. */
export interface RadioOption extends RadioChoice {
  readonly none?: boolean;
  /** The current value, when it matches no option: shown checked and disabled so it doesn't vanish. */
  readonly unlisted?: boolean;
}

/**
 * The options for a field. `choices` replaces the allowed values outright.
 * Otherwise a nullable field starts with "None", then each allowed value,
 * labelled from metadata, with its detail applied. A detail key that matches
 * no allowed value is refused by name.
 */
export function radioOptions(
  field: string,
  allowed: readonly AllowedValue[] | undefined,
  nullable: boolean,
  choices: readonly RadioChoice[] | undefined,
  details: RadioChoiceDetails | undefined,
  messages?: Messages,
): readonly RadioOption[] {
  if (choices && details) throw new TypeError(`${field} takes choices or choiceDetails, not both`);
  if (choices) return choices;
  if (!allowed) throw new TypeError(`${field} has no allowed values; give the radio group its choices`);
  const listed = allowed.map((a): RadioOption => {
    const detail = details && Object.hasOwn(details, String(a.value)) ? details[String(a.value)]! : undefined;
    return {
      value: a.value,
      label: detail?.label ?? a.label ?? String(a.value),
      ...(detail?.description !== undefined ? { description: detail.description } : {}),
      ...(detail?.disabled !== undefined ? { disabled: detail.disabled } : {}),
    };
  });
  for (const raw of Object.keys(details ?? {})) {
    if (!allowed.some((a) => String(a.value) === raw)) throw new TypeError(`choiceDetails[${JSON.stringify(raw)}] matches no option of ${field}`);
  }
  return nullable ? [{ value: null, label: RADIO_TEXT.in(messages, "none"), none: true }, ...listed] : listed;
}
