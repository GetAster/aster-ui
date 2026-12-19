/** The entry a conversation waits on the person to answer, and how the strip above the composer describes it. */
export interface ConversationAwaiting {
  readonly entryId: string;
  /** Shown while the entry is not loaded, and in place of the entry's own opening text. */
  readonly excerpt?: string;
  /** Replaces "Waiting for your reply". */
  readonly label?: string;
}

/** Where `reveal` puts the entry: at the top, so its end sits against the composer, or only as far as needed. */
export type ConversationRevealBlock = "start" | "end" | "nearest";
export interface ConversationRevealOptions { readonly block?: ConversationRevealBlock }

export const isAwaiting = (value: unknown): value is string | ConversationAwaiting => {
  if (typeof value === "string") return value !== "";
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { entryId, excerpt, label, ...rest } = value as Record<string, unknown>;
  return typeof entryId === "string" && entryId !== "" && Object.keys(rest).length === 0
    && (excerpt === undefined || typeof excerpt === "string") && (label === undefined || typeof label === "string");
};

/** The structured form of a valid `awaiting`; throws for anything else. `undefined` and `null` clear it. */
export function normalizeAwaiting(value: unknown): ConversationAwaiting | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isAwaiting(value)) throw new TypeError("awaiting must be an entry id or { entryId, excerpt?, label? }");
  return typeof value === "string" ? { entryId: value } : { ...value };
}

export const sameAwaiting = (a: ConversationAwaiting | undefined, b: ConversationAwaiting | undefined): boolean =>
  a?.entryId === b?.entryId && a?.excerpt === b?.excerpt && a?.label === b?.label;

/**
 * Whether the strip is unnecessary: the entry lies wholly inside the scroller, or covers all of it
 * but the margin `reveal` leaves above an entry placed at the start.
 */
export function inScroller(box: { top: number; bottom: number }, root: { top: number; bottom: number }): boolean {
  const slack = 1, margin = 16;
  return (box.top >= root.top - slack && box.bottom <= root.bottom + slack) || (box.top <= root.top + margin && box.bottom >= root.bottom - margin);
}
