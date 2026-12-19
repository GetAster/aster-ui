/**
 * On-screen keyboard measurement. While a dialog or an anchored overlay is
 * open and an editable element inside it has focus, the part of the layout
 * viewport outside what the person can see is published: below the visible
 * area as `--aster-measured-keyboard`, above it as `--aster-measured-pan`
 * (see `insets.ts`).
 */
import { claimInset, type InsetClaim } from "./insets.ts";

export interface KeyboardReading {
  innerHeight: number;
  /**
   * The layout viewport's height (`documentElement.clientHeight`). iOS Safari
   * shrinks `innerHeight` with the visual viewport when it pans to a focused
   * field, so `innerHeight` alone can't show what is hidden.
   */
  layoutHeight?: number;
  /** `navigator.virtualKeyboard`, when present. */
  virtualKeyboard?: { overlaysContent: boolean; boundingRect: { top: number; bottom: number; height: number } } | undefined;
  visualViewport?: { height: number; offsetTop: number; scale: number } | undefined;
}

/** Tolerance, in pixels, for a rectangle that meets the bottom edge and for a scale of 1. */
const EDGE = 1;

/** How much of the layout viewport lies above and below what the person can see, in CSS pixels. */
export interface HiddenEdges { top: number; bottom: number }

/**
 * The layout viewport outside the visible area. The VirtualKeyboard API wins
 * when it reports overlaid content, counting only a rectangle that meets the
 * bottom edge. Otherwise the visual viewport shows it: the part below it
 * (a keyboard over the page) and the part above it (the browser panning the
 * page up to a focused field). It is the geometry only, whatever caused it.
 * Zoomed, nothing counts: pinch zoom and panning change the same numbers.
 * A reading with no visible height, as mid-rotation, is `undefined`: keep
 * the last one.
 */
export function hiddenEdges(r: KeyboardReading): HiddenEdges | undefined {
  const layout = r.layoutHeight || r.innerHeight;
  const vk = r.virtualKeyboard;
  if (vk?.overlaysContent) {
    const rect = vk.boundingRect;
    return { top: 0, bottom: rect.height > 0 && rect.bottom >= r.innerHeight - EDGE ? rect.height : 0 };
  }
  const vv = r.visualViewport;
  if (!vv) return { top: 0, bottom: 0 };
  if (vv.height <= 0) return undefined;
  if (Math.abs(vv.scale - 1) > 0.001) return { top: 0, bottom: 0 };
  // The visual viewport can only hide what is inside the current layout, never more.
  const top = Math.min(Math.max(0, vv.offsetTop), layout);
  const bottom = Math.min(Math.max(0, layout - (vv.offsetTop + vv.height)), layout - top);
  return { top: Math.round(top), bottom: Math.round(bottom) };
}

/** The height hidden below the visible area; see `hiddenEdges`. */
export function obscuredHeight(r: KeyboardReading): number {
  return hiddenEdges(r)?.bottom ?? 0;
}

function read(): KeyboardReading {
  const nav = navigator as Navigator & { virtualKeyboard?: KeyboardReading["virtualKeyboard"] };
  return { innerHeight: window.innerHeight, layoutHeight: document.documentElement.clientHeight, virtualKeyboard: nav.virtualKeyboard, visualViewport: window.visualViewport ?? undefined };
}

function editable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled;
  if (!(target instanceof HTMLInputElement)) return false;
  if (target.readOnly || target.disabled) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "image", "reset", "submit"].includes(target.type);
}

/** How long after a touch ends its click may still arrive; a tap with no click is over then. */
const TAP_CLICK_MS = 400;

/**
 * Measures the keyboard while `root` is open and an editable element inside it
 * has focus. Returns a function that stops watching and clears the
 * measurement; call it when `root` closes.
 */
export function watchKeyboard(root: HTMLElement): () => void {
  let claim: InsetClaim | undefined;
  let pan: InsetClaim | undefined;
  const nav = navigator as Navigator & { virtualKeyboard?: EventTarget };
  const sources: EventTarget[] = [window.visualViewport, nav.virtualKeyboard].filter((s): s is EventTarget => !!s);

  const update = () => {
    if (!root.isConnected) return stop();
    // A press holding the measurement keeps it as it was until its click lands.
    const edges = !pending && hiddenEdges(read());
    if (!edges) return;
    claim?.set(edges.bottom);
    pan?.set(edges.top);
  };
  // A press that takes focus from a field (a button that focuses itself on pointerdown, or any mouse press) would
  // otherwise move the layout before its click lands. The measurement stays until the press is over; by then the
  // visual viewport readings say whether a keyboard is still up. Safari on iOS moves focus and sends the click after
  // a touch ends, so a tap is over at its click, or shortly after it ends when no click follows.
  let pressed = false, pending = false, timer = 0;
  const done = () => {
    clearTimeout(timer);
    window.removeEventListener("click", done, true);
    pressed = false;
    if (pending) end();
  };
  const down = () => { clearTimeout(timer); pressed = true; };
  const up = (e: PointerEvent) => {
    const tap = e.type == "pointerup" && e.pointerType == "touch";
    if (tap) window.addEventListener("click", done, true);
    clearTimeout(timer);
    timer = window.setTimeout(done, tap ? TAP_CLICK_MS : 0);
  };
  const release = () => { if (pressed && claim) pending = true; else end(); };
  const begin = () => {
    pending = false;
    if (claim) return;
    claim = claimInset("--aster-measured-keyboard");
    pan = claimInset("--aster-measured-pan");
    for (const s of sources) for (const type of ["resize", "scroll", "geometrychange"]) s.addEventListener(type, update);
    window.addEventListener("resize", update);
    update();
  };
  const end = () => {
    pending = false;
    if (!claim) return;
    for (const s of sources) for (const type of ["resize", "scroll", "geometrychange"]) s.removeEventListener(type, update);
    window.removeEventListener("resize", update);
    claim.release();
    pan?.release();
    claim = undefined;
    pan = undefined;
  };
  const focusin = (e: FocusEvent) => (editable(e.target) ? begin() : release());
  const focusout = (e: FocusEvent) => {
    if (!root.contains(e.relatedTarget as Node | null) || !editable(e.relatedTarget)) release();
  };
  function stop() {
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("pointerup", up, true);
    window.removeEventListener("pointercancel", up, true);
    done();
    end();
  }

  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("pointerup", up, true);
  window.addEventListener("pointercancel", up, true);
  if (editable(document.activeElement) && root.contains(document.activeElement)) begin();
  return stop;
}
