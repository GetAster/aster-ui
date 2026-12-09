import { STATUS_KINDS, type StatusKind } from "./glyphs.ts";
import type { PresentationTone } from "../grid/appearance.ts";

/** The words that name each status. */
export type StatusIconLabels = Readonly<Partial<Record<StatusKind, string>>>;

/** How large the glyph is: `inline` follows the text (1em), `control` is 16px. */
export type StatusIconSize = "inline" | "control";

export const STATUS_LABEL_DEFAULTS: Readonly<Record<StatusKind, string>> = Object.freeze({
  ok: "OK", warning: "Warning", error: "Error", info: "Information", pending: "Pending", unknown: "Unknown",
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

