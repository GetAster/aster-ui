/**
 * Measured viewport insets. A feature that measures part of the viewport it
 * cannot use (the on-screen keyboard, a title bar) writes one input property
 * on the root element; `base.css` composes the final `--aster-inset-*` edges
 * from those inputs, the safe area and the host's overrides. Several claims
 * can share one input: it holds the largest value any live claim has set,
 * and is removed when no live claim has a value.
 */

export type MeasuredInset = "--aster-measured-keyboard" | "--aster-measured-pan" | "--aster-measured-title-bar";

/** Each input's live claims and the value each last set (`undefined` before its first `set`). */
const claims = new Map<MeasuredInset, Map<object, number | undefined>>();

/** A claim on one measured input. */
export interface InsetClaim {
  /** Sets this claim's value in CSS pixels; the input is the largest live value. Ignored after `release()`. */
  set(px: number): void;
  /** Gives the claim up, so its value stops counting. Safe to call twice. */
  release(): void;
}

export function claimInset(property: MeasuredInset): InsetClaim {
  const live = claims.get(property) ?? new Map<object, number | undefined>();
  claims.set(property, live);
  const key = {};
  live.set(key, undefined);
  return {
    set(px) {
      if (!live.has(key)) return;
      live.set(key, Math.max(0, Math.round(px)));
      write(property, live);
    },
    release() {
      if (!live.delete(key)) return;
      if (live.size === 0) claims.delete(property);
      write(property, live);
    },
  };
}

function write(property: MeasuredInset, live: Map<object, number | undefined>): void {
  const values = [...live.values()].filter((v): v is number => v !== undefined);
  if (values.length === 0) document.documentElement.style.removeProperty(property);
  else document.documentElement.style.setProperty(property, `${Math.max(...values)}px`);
}

/** The composed usable-rectangle edges in CSS pixels, read from the root's computed style. */
export function readInsets(): { top: number; right: number; bottom: number; left: number } {
  const style = getComputedStyle(document.documentElement);
  const read = (edge: string): number => {
    const n = Number.parseFloat(style.getPropertyValue(`--aster-inset-${edge}`));
    return Number.isFinite(n) ? n : 0;
  };
  return { top: read("top"), right: read("right"), bottom: read("bottom"), left: read("left") };
}
