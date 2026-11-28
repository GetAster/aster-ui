/**
 * On-screen keyboard measurement. While a dialog or an anchored overlay is
 * open and an editable element inside it has focus, the height the keyboard
 * hides is published as `--aster-measured-keyboard` (see `insets.ts`).
 */
import { claimInset, type InsetClaim } from "./insets.ts";

export interface KeyboardReading {
  innerHeight: number;
  /** `navigator.virtualKeyboard`, when present. */
  virtualKeyboard?: { overlaysContent: boolean; boundingRect: { top: number; bottom: number; height: number } } | undefined;
  visualViewport?: { height: number; offsetTop: number; scale: number } | undefined;
}

/** Tolerance, in pixels, for a rectangle that meets the bottom edge and for a scale of 1. */
const EDGE = 1;

/**
 * The height the on-screen keyboard hides, in layout-viewport pixels. The
 * VirtualKeyboard API wins when it reports overlaid content, counting only a
 * rectangle that meets the bottom edge. Otherwise the visual viewport shows
 * it, but only unzoomed: pinch zoom and panning change the same difference.
 */
export function obscuredHeight(r: KeyboardReading): number {
  const vk = r.virtualKeyboard;
  if (vk?.overlaysContent) {
    const rect = vk.boundingRect;
    return rect.height > 0 && rect.bottom >= r.innerHeight - EDGE ? rect.height : 0;
  }
  const vv = r.visualViewport;
  if (!vv || Math.abs(vv.scale - 1) > 0.001) return 0;
  return Math.max(0, Math.round(r.innerHeight - (vv.height + vv.offsetTop)));
}

function read(): KeyboardReading {
  const nav = navigator as Navigator & { virtualKeyboard?: KeyboardReading["virtualKeyboard"] };
  return { innerHeight: window.innerHeight, virtualKeyboard: nav.virtualKeyboard, visualViewport: window.visualViewport ?? undefined };
}

function editable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled;
  if (!(target instanceof HTMLInputElement)) return false;
  if (target.readOnly || target.disabled) return false;
  return !["button", "checkbox", "radio", "range", "color", "file", "image", "reset", "submit"].includes(target.type);
}

/**
 * Measures the keyboard while `root` is open and an editable element inside it
 * has focus. Returns a function that stops watching and clears the
 * measurement; call it when `root` closes.
 */
export function watchKeyboard(root: HTMLElement): () => void {
  let claim: InsetClaim | undefined;
  const nav = navigator as Navigator & { virtualKeyboard?: EventTarget };
  const sources: EventTarget[] = [window.visualViewport, nav.virtualKeyboard].filter((s): s is EventTarget => !!s);

  const update = () => {
    if (!root.isConnected) return stop();
    claim?.set(obscuredHeight(read()));
  };
  const begin = () => {
    if (claim) return;
    claim = claimInset("--aster-measured-keyboard");
    for (const s of sources) for (const type of ["resize", "scroll", "geometrychange"]) s.addEventListener(type, update);
    window.addEventListener("resize", update);
    update();
  };
  const end = () => {
    if (!claim) return;
    for (const s of sources) for (const type of ["resize", "scroll", "geometrychange"]) s.removeEventListener(type, update);
    window.removeEventListener("resize", update);
    claim.release();
    claim = undefined;
  };
  const focusin = (e: FocusEvent) => (editable(e.target) ? begin() : end());
  const focusout = (e: FocusEvent) => {
    if (!root.contains(e.relatedTarget as Node | null) || !editable(e.relatedTarget)) end();
  };
  function stop() {
    root.removeEventListener("focusin", focusin);
    root.removeEventListener("focusout", focusout);
    end();
  }

  root.addEventListener("focusin", focusin);
  root.addEventListener("focusout", focusout);
  if (editable(document.activeElement) && root.contains(document.activeElement)) begin();
  return stop;
}
