import type { Value } from "@getaster/data";
import { compositeTypes as t } from "../composition/contracts.ts";

/** A password input, optionally with a keyboard-accessible reveal toggle. */
export type MaskedText = boolean | { readonly reveal?: boolean | undefined };

const reveal = t.object({ reveal: t.optional(t.boolean) });
export const maskedText = t.custom<MaskedText>("boolean or reveal settings",
  (value): value is MaskedText => t.boolean.validate(value) || reveal.validate(value),
  { anyOf: [t.boolean.schema, reveal.schema] });
export const autocompleteToken = t.refine(t.string, "non-blank autocomplete tokens",
  value => value.trim().length > 0, { pattern: "\\S" });

export function maskedValueError(value: Value | undefined, required: boolean): string {
  return required && (value == null || value === "") ? "This field is required" : "This value is not valid";
}
