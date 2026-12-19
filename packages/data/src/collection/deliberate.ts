let depth = 0;

/** How long a deliberate change waits for its result before it is shown without motion. */
export const DELIBERATE_LIMIT_MS = 400;

/** A deliberate query change waiting for, or showing, its own result. */
export interface DeliberateChange {
  /** The load the change started; a newer load replaces it. */
  readonly id: number;
  /** The result of that load has been published to `keys`. */
  readonly ready: boolean;
}

/**
 * Marks the query changes `change` makes as deliberate: a person asked for
 * them, so a view may animate from the old arrangement to the result. Only
 * the render of each change's own load counts. The mark is dropped, and the
 * result appears without motion, when a newer load starts, the load is
 * aborted or fails, or 400 ms pass first. Returns what `change` returns.
 */
export function deliberate<T>(change: () => T): T {
  depth++;
  try { return change(); } finally { depth--; }
}

/** Inside a `deliberate` call. */
export function isDeliberate(): boolean {
  return depth > 0;
}
