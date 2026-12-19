import { defineMessages } from "../messages/messages.ts";

export const STANDALONE_TEXT = defineMessages("aster.field", {
  required: "Enter a value.",
  tooLong: "Use at most {max} characters; this is {length}.",
  invalidType: "Enter a valid value.",
});

/** Replacements for a standalone control's built-in validation messages. `tooLong` may use `{max}` and `{length}`. */
export interface FieldValidationMessages {
  readonly required?: string;
  readonly tooLong?: string;
  readonly invalidType?: string;
}

const KEYS: readonly string[] = ["required", "tooLong", "invalidType"];

export function validateValidationMessages(value: unknown, owner: string): void {
  if (value === undefined) return;
  if (typeof value !== "object" || value === null) throw new TypeError(`${owner}.validationMessages must be an object or undefined`);
  for (const [key, text] of Object.entries(value)) {
    if (!KEYS.includes(key)) throw new TypeError(`${owner}.validationMessages.${key} is not a message; use ${KEYS.join(", ")}`);
    if (typeof text !== "string" || !text.trim()) throw new TypeError(`${owner}.validationMessages.${key} must be non-blank text`);
  }
}

const passes = new WeakSet<HTMLFormElement>();

/**
 * True for the first invalid control of one validation pass in a form. The
 * `invalid` events of a pass are dispatched in tree order within one task.
 */
export function firstInvalidOfPass(form: HTMLFormElement | null): boolean {
  if (!form) return true;
  if (passes.has(form)) return false;
  passes.add(form);
  setTimeout(() => passes.delete(form), 0);
  return true;
}
