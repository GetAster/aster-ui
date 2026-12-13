import type { Messages, Value } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";

const OPERATOR_TEXT = defineMessages("aster.operator", {
  eq: "equals",
  ne: "does not equal",
  gt: "greater than",
  ge: "at least",
  lt: "less than",
  le: "at most",
  in: "is one of",
  isnull: "is null",
  notnull: "is not null",
  contains: "contains",
  startswith: "starts with",
  endswith: "ends with",
  and: "All",
  or: "Any",
  not: "Not all",
  any: "Any related record",
  all: "Every related record",
  via: "Related record",
});

/** Metadata labels used by persisted rule clauses. */
export function opLabel(allowed: readonly { readonly value: Value; readonly label?: string }[] | undefined, op: Value | undefined): string {
  return allowed?.find((a) => a.value === op)?.label ?? String(op ?? "");
}

/** Human labels shared by general query condition controls. */
export function filterOperatorLabel(op: string, messages?: Messages): string {
  return Object.hasOwn(OPERATOR_TEXT.defaults, op) ? OPERATOR_TEXT.in(messages, op as keyof typeof OPERATOR_TEXT.defaults) : op;
}
