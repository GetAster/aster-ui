import { compositeTypes as t } from "@getaster/elements";

/** What the pane draws around its entries. `false` hides the header and the position row. */
export interface ConversationChrome {
  /** The title header. Default `true`. With `false`, Focus launches from the position row. */
  readonly header?: boolean;
  /** The row naming the reading state, with Previous, Next and Latest. Default `true`; Alt+End still goes to the latest. */
  readonly position?: boolean;
  /** `"line"` draws an event as one quiet centred line of text and time. Default `"entry"`. */
  readonly events?: "entry" | "line";
  /** `"tint"` tints the reader's own entries; `"end"` also sets them at the inline end. Needs `selfId`. Default `false`. */
  readonly own?: false | "tint" | "end";
  /**
   * Sets entries on the side each one's `side` names, relative to the reader:
   * `"start"` or `"end"` is where the own side sits, with the other party opposite and
   * neutral entries across the full width. Default `false`: every entry starts at the inline start.
   * Unlike `own`, this follows the team, not the individual: it never changes `data-own`.
   */
  readonly sides?: false | "start" | "end";
}

export interface ResolvedChrome {
  readonly header: boolean;
  readonly position: boolean;
  readonly events: "entry" | "line";
  readonly own: false | "tint" | "end";
  readonly sides: false | "start" | "end";
}

const fields = t.object({
  header: t.optional(t.boolean),
  position: t.optional(t.boolean),
  events: t.optional(t.custom("entry or line", (value): value is "entry" | "line" => value === "entry" || value === "line", { enum: ["entry", "line"] })),
  own: t.optional(t.custom("false, tint or end", (value): value is false | "tint" | "end" => value === false || value === "tint" || value === "end", { enum: [false, "tint", "end"] })),
  sides: t.optional(t.custom("false, start or end", (value): value is false | "start" | "end" => value === false || value === "start" || value === "end", { enum: [false, "start", "end"] })),
});

/** `false` sets `header` and `position` to false; `true` and `undefined` leave every default. */
export const chromeOption = t.optional(t.custom("boolean or conversation chrome", (value): value is boolean | ConversationChrome =>
  typeof value === "boolean" || fields.validate(value), { anyOf: [{ type: "boolean" }, fields.schema!] }));

export function resolveChrome(value: boolean | ConversationChrome | undefined): ResolvedChrome {
  if (typeof value === "boolean") return { header: value, position: value, events: "entry", own: false, sides: false };
  return { header: value?.header ?? true, position: value?.position ?? true, events: value?.events ?? "entry", own: value?.own ?? false, sides: value?.sides ?? false };
}
