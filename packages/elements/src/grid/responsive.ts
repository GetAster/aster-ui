/**
 * How a grid adapts to its own width, at the shared breakpoints (see
 * `base/breakpoints.ts`). Plain data; the grid reflects it as attributes and
 * CSS decides, by container query, what applies at the current width.
 */
export type GridNarrowLayout = "cards" | "rows";

export interface GridResponsive {
  /** At the narrow breakpoint and below. */
  readonly narrow?: {
    /** `"cards"` (default) turns each row into a card of labelled values; `"rows"` keeps the table, scrolling sideways. */
    readonly layout?: GridNarrowLayout;
    /** The most columns that stay frozen at this width. Never raises the view's frozen count. */
    readonly frozen?: number;
  };
  /** At the medium breakpoint and below. */
  readonly medium?: {
    /** The most columns that stay frozen at this width. Never raises the view's frozen count. */
    readonly frozen?: number;
  };
}

const KEYS: Readonly<Record<string, readonly string[]>> = {
  "": ["narrow", "medium"],
  narrow: ["layout", "frozen"],
  medium: ["frozen"],
};

function count(value: unknown, where: string): void {
  if (value !== undefined && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) throw new TypeError(`${where} must be a non-negative integer`);
}

function plain(value: unknown, where: string, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(`${where} must be a plain object`);
  for (const key of Object.keys(value)) if (!allowed.includes(key)) throw new TypeError(`${where} has no "${key}" entry`);
  return value as Record<string, unknown>;
}

/** Checks a responsive value: known entries, a layout of cards or rows, non-negative integer frozen counts. */
export function validateResponsive(value: unknown): asserts value is GridResponsive {
  const top = plain(value, "responsive", KEYS[""]!);
  if (top.narrow !== undefined) {
    const narrow = plain(top.narrow, "responsive.narrow", KEYS.narrow!);
    if (narrow.layout !== undefined && narrow.layout !== "cards" && narrow.layout !== "rows") throw new TypeError('responsive.narrow.layout must be "cards" or "rows"');
    count(narrow.frozen, "responsive.narrow.frozen");
  }
  if (top.medium !== undefined) count(plain(top.medium, "responsive.medium", KEYS.medium!).frozen, "responsive.medium.frozen");
}

/** The layout at the narrow breakpoint, cards by default. */
export function narrowLayout(responsive: GridResponsive | undefined): GridNarrowLayout {
  return responsive?.narrow?.layout ?? "cards";
}

/** The widest breakpoint at which column `index` stops being frozen, if any. */
export function frozenRelease(responsive: GridResponsive | undefined, index: number): "narrow" | "medium" | undefined {
  const medium = responsive?.medium?.frozen;
  if (medium !== undefined && index >= medium) return "medium";
  // The narrow cap also honours the medium one: a narrower grid never freezes more.
  const narrow = Math.min(responsive?.narrow?.frozen ?? Infinity, medium ?? Infinity);
  return index >= narrow ? "narrow" : undefined;
}
