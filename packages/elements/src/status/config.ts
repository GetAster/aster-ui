import { STATUS_KINDS, type StatusKind } from "./glyphs.ts";
import type { PresentationTone } from "../grid/appearance.ts";
import { defineMessages } from "../messages/messages.ts";

export const STATUS_TEXT = defineMessages("aster.status", {
  ok: "OK", warning: "Warning", error: "Error", info: "Information", pending: "Pending", unknown: "Unknown",
});

/** The words that name each status. */
export type StatusIconLabels = Readonly<Partial<Record<StatusKind, string>>>;

/** How large the glyph is: `inline` follows the text (1em), `control` is 16px. */
export type StatusIconSize = "inline" | "control";

export const STATUS_LABEL_DEFAULTS: Readonly<Record<StatusKind, string>> = Object.freeze({
  ok: STATUS_TEXT.defaults.ok, warning: STATUS_TEXT.defaults.warning, error: STATUS_TEXT.defaults.error,
  info: STATUS_TEXT.defaults.info, pending: STATUS_TEXT.defaults.pending, unknown: STATUS_TEXT.defaults.unknown,
});

export const STATUS_TONES: Readonly<Record<StatusKind, PresentationTone>> = Object.freeze({
  ok: "positive", warning: "caution", error: "negative", info: "neutral", pending: "neutral", unknown: "neutral",
});

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));

export function validateStatusKind(value: unknown, what = "status"): StatusKind {
  if (typeof value !== "string" || !STATUS_KINDS.includes(value as StatusKind)) throw new TypeError(`${what} must be one of ${STATUS_KINDS.join(", ")}`);
  return value as StatusKind;
}

export function validateStatusIconLabels(value: unknown): StatusIconLabels {
  if (!plain(value)) throw new TypeError("labels must be a plain object");
  for (const [key, text] of Object.entries(value)) {
    validateStatusKind(key, `label '${key}'`);
    if (typeof text !== "string") throw new TypeError(`labels.${key} must be a string`);
  }
  return Object.freeze({ ...value }) as StatusIconLabels;
}

