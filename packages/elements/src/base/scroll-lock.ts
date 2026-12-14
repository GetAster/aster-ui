/**
 * Keeps the space a page's scrollbar took when a modal dialog locks the root.
 * CSS locks the root while any `.aster-dialog:modal` is open; this measures the
 * reserved width once, before the first modal opens and again under the lock,
 * and pads the side the content moved from by the difference. Space the lock
 * keeps by itself, such as an author's `scrollbar-gutter: stable`, is not
 * counted twice. Stacked modals reuse the first measurement.
 */

const OPEN_MODAL = ".aster-dialog:modal";
const SIDE = "data-aster-scrollbar";
const PADDING = "--dialog-lock-padding";
/** Whether the root had a style attribute before the lock wrote to it. */
let hadStyle = true;

/** Runs `open` (which shows the first or a stacked modal) and compensates the root. */
export function lockPageScroll(document: Document, open: () => void): void {
  const root = document.documentElement;
  if (document.querySelector(OPEN_MODAL)) return open();
  const view = document.defaultView!;
  const before = { reserved: view.innerWidth - root.clientWidth, left: root.getBoundingClientRect().left };
  const style = view.getComputedStyle(root);
  const padding = { left: parseFloat(style.paddingLeft) || 0, right: parseFloat(style.paddingRight) || 0 };
  open();
  if (!document.querySelector(OPEN_MODAL)) return;
  const lost = before.reserved - (view.innerWidth - root.clientWidth);
  if (lost <= 0) return;
  // A scrollbar on the left moves the root's edge when it disappears.
  const side = root.getBoundingClientRect().left < before.left ? "left" : "right";
  hadStyle = root.hasAttribute("style");
  root.style.setProperty(PADDING, `${padding[side] + lost}px`);
  root.setAttribute(SIDE, side);
}

/** Restores the root once no modal dialog is open. */
export function releasePageScroll(document: Document): void {
  if (document.querySelector(OPEN_MODAL)) return;
  const root = document.documentElement;
  if (!root.hasAttribute(SIDE)) return;
  root.style.removeProperty(PADDING);
  root.removeAttribute(SIDE);
  if (!hadStyle && !root.getAttribute("style")) root.removeAttribute("style");
  hadStyle = true;
}
