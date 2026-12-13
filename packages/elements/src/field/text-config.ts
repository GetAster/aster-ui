import type { Messages, Value } from "@getaster/data";
import { compositeTypes as t } from "../composition/contracts.ts";
import { defineMessages } from "../messages/messages.ts";

const MASKED_TEXT = defineMessages("aster.textField", {
  required: "This field is required",
  invalid: "This value is not valid",
});

/** A password input, optionally with a keyboard-accessible reveal toggle. */
export type MaskedText = boolean | { readonly reveal?: boolean | undefined };

const reveal = t.object({ reveal: t.optional(t.boolean) });
export const maskedText = t.custom<MaskedText>("boolean or reveal settings",
  (value): value is MaskedText => t.boolean.validate(value) || reveal.validate(value),
  { anyOf: [t.boolean.schema, reveal.schema] });
export const autocompleteToken = t.refine(t.string, "non-blank autocomplete tokens",
  value => value.trim().length > 0, { pattern: "\\S" });

export function maskedValueError(value: Value | undefined, required: boolean, messages?: Messages): string {
  return MASKED_TEXT.in(messages, required && (value == null || value === "") ? "required" : "invalid");
}
