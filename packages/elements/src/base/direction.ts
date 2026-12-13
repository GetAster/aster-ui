/**
 * Reading direction for components. Direction comes only from the page:
 * the nearest `dir` (or CSS `direction`) above an element. Components read it
 * when an event happens and never cache it, so moving an element into a
 * section with the other direction, or changing `dir`, needs no remount.
 */

/** Whether `el` lays out right to left. */
export function isRtl(el: Element): boolean {
  return getComputedStyle(el).direction === "rtl";
}

/** +1 when the inline axis runs left to right at `el`, −1 when right to left. Multiply physical x movement by it. */
export function inlineSign(el: Element): 1 | -1 {
  return isRtl(el) ? -1 : 1;
}

/**
 * ArrowLeft or ArrowRight as a step along the reading direction: +1 toward
 * the inline end (forward), −1 toward the inline start; `0` for other keys.
 */
export function inlineStep(key: string, el: Element): -1 | 0 | 1 {
  if (key !== "ArrowLeft" && key !== "ArrowRight") return 0;
  const right = key === "ArrowRight" ? 1 : -1;
  return (right * inlineSign(el)) as -1 | 1;
}

/**
 * How far `el` is scrolled from its inline-start edge, never negative.
 * Browsers report right-to-left `scrollLeft` as zero at the start and
 * negative toward the end.
 */
export function scrollFromStart(el: Element): number {
  return Math.abs(el.scrollLeft);
}

/** Scrolls `el` to `offset` from its inline-start edge, clamped to what it can scroll. */
export function scrollToStart(el: Element, offset: number, behavior: ScrollBehavior = "instant"): void {
  const room = Math.max(0, el.scrollWidth - el.clientWidth);
  const clamped = Math.min(room, Math.max(0, offset));
  el.scrollTo({ left: isRtl(el) ? -clamped : clamped, behavior });
}

/** Where `inner` starts and ends along `outer`'s inline axis, measured from `outer`'s inline-start edge. */
export function inlineSpan(inner: Pick<DOMRect, "left" | "right">, outer: Pick<DOMRect, "left" | "right">, rtl: boolean): { start: number; end: number } {
  return rtl
    ? { start: outer.right - inner.right, end: outer.right - inner.left }
    : { start: inner.left - outer.left, end: inner.right - outer.left };
}

const RTL_SCRIPTS = new Set(["Arab", "Aran", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg", "Mand", "Samr", "Mend", "Yezi"]);

/** The reading direction of a language tag, for the `dir` an app sets beside `lang`. */
export function languageDirection(language: string): "ltr" | "rtl" {
  let tag: Intl.Locale;
  try { tag = new Intl.Locale(language); } catch { return "ltr"; }
  const script = tag.maximize().script;
  if (script) return RTL_SCRIPTS.has(script) ? "rtl" : "ltr";
  const info = tag as unknown as { getTextInfo?(): { direction?: string }; textInfo?: { direction?: string } };
  return (info.getTextInfo?.().direction ?? info.textInfo?.direction) === "rtl" ? "rtl" : "ltr";
}
