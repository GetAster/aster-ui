import type { Criteria, Field, Value } from "@getaster/data";
import type { Messages } from "@getaster/data";
import { parseDate, today } from "../date/dates.ts";
import { readDate, readNumber, writeDate, writeNumber } from "../regional/input.ts";
import { defineMessages } from "../messages/messages.ts";

const FILTER_TEXT = defineMessages("aster.gridFilter", {
  hintDate: "a date like 1 Oct 2026",
  hintNumber: "a number",
  bothSides: "Use {hint} on both sides of ..",
  syntax: "Use {hint}, optionally after >, >=, < or <=, or a range a..b",
});

/**
 * A filter typed into a number or date column: `5`, `>5`, `>=5`, `<5`,
 * `<=5`, or a range `1..3`. Returns undefined for empty text, and an error
 * message for text that isn't one of these. With `locale`, dates and numbers
 * are read the way that locale writes them; ISO dates always work.
 */
export function parseRange(field: Field, text: string, messages?: Messages, locale?: string): { criteria?: Criteria; error?: string } {
  const t = text.trim();
  if (t === "") return {};
  const literal = (s: string): Value | undefined => {
    const v = s.trim();
    const thisYear = Number(today().slice(0, 4));
    if (field.type === "Edm.Date") return locale ? readDate(v, locale, thisYear) : parseDate(v, thisYear);
    const plain = locale ? readNumber(v, locale) : /^-?\d+(\.\d+)?$/.test(v) ? v : undefined;
    if (plain === undefined) return undefined;
    return field.type === "Edm.Decimal" || field.type === "Edm.Int64" ? plain : Number(plain);
  };
  const hint = FILTER_TEXT.in(messages, field.type === "Edm.Date" ? "hintDate" : "hintNumber");
  const range = /^(.+?)\.\.(.+)$/.exec(t);
  if (range) {
    const from = literal(range[1]!);
    const to = literal(range[2]!);
    if (from === undefined || to === undefined) return { error: FILTER_TEXT.in(messages, "bothSides", { hint }) };
    return {
      criteria: {
        op: "and",
        args: [
          { op: "ge", field: field.name, value: from },
          { op: "le", field: field.name, value: to },
        ],
      },
    };
  }
  const m = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(t)!;
  const value = literal(m[2]!);
  if (value === undefined) return { error: FILTER_TEXT.in(messages, "syntax", { hint }) };
  const op = ({ ">=": "ge", "<=": "le", ">": "gt", "<": "lt", "=": "eq" } as const)[m[1] as ">="] ?? "eq";
  return { criteria: { op, field: field.name, value } };
}

/**
 * The text a range filter shows for its criteria, so a restored view shows
 * what was typed. With `locale`, dates and numbers are written the way that
 * locale's parser reads them back.
 */
export function rangeText(criteria: Criteria | undefined, locale?: string): string {
  if (!criteria) return "";
  const write = (value: unknown) => {
    const text = String(value);
    if (!locale) return text;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return writeDate(text, locale);
    return /^-?\d+(\.\d+)?$/.test(text) ? writeNumber(text, locale) : text;
  };
  if (criteria.op === "and" && criteria.args.length === 2) {
    const [a, b] = criteria.args;
    if (a && b && "value" in a && "value" in b) return `${write(a.value)}..${write(b.value)}`;
  }
  if ("value" in criteria && criteria.op !== "contains") {
    const sign = { eq: "", gt: ">", ge: ">=", lt: "<", le: "<=" }[criteria.op as "eq"] ?? "";
    return `${sign}${write(criteria.value)}`;
  }
  return "";
}

/** Text contains, ignoring case. */
export function containsText(field: string, text: string): Criteria | undefined {
  return text.trim() === "" ? undefined : { op: "contains", field, value: text.trim(), caseInsensitive: true };
}

/** A filter's text with its date replaced by `date`, keeping an operator typed before it. */
export function withDate(text: string, date: string): string {
  const op = /^\s*(>=|<=|>|<|=)/.exec(text)?.[1] ?? "";
  return `${op}${date}`;
}
