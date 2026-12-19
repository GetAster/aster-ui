import type { Messages, Value } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";

const MASKED_TEXT = defineMessages("aster.textField", {
  required: "This field is required",
  invalid: "This value is not valid",
});

export function maskedValueError(value: Value | undefined, required: boolean, messages?: Messages): string {
  return MASKED_TEXT.in(messages, required && (value == null || value === "") ? "required" : "invalid");
}
