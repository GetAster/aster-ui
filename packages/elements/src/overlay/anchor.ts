import { nothing } from "lit-html";
import { ref } from "lit-html/directives/ref.js";
import type { StyleEntries } from "../base/styles.ts";
import { watchKeyboard } from "../base/keyboard.ts";

/** Stops of the keyboard watches on open popovers. */
const watches = new WeakMap<HTMLElement, () => void>();
const listening = new WeakSet<HTMLElement>();

/**
 * Overlays live in the top layer, so no scroll container or section clips
 * them, and are placed against their anchor by CSS anchor positioning,
 * flipping at the viewport's edges (`.aster-popover` in elements.css). JS
 * only names the anchor and opens or closes the popover.
 *
 * Usage: the anchor gets `${styles(anchorName(id))}`; the overlay gets
 * `popover="manual" class="aster-popover" ${styles(anchorPlace(id))} ${openWhen(open)}`.
 * Both are entries for `styles`, so they combine with others:
 * `${styles({ ...anchorPlace(id), "grid-template-columns": tracks })}`.
 */
export function anchorName(id: string): StyleEntries {
  return { "anchor-name": `--${id}` };
}

export function anchorPlace(id: string): StyleEntries {
  return { "position-anchor": `--${id}` };
}

/**
 * Shows or hides the popover it's on to match `open`. A popover rendered
 * fresh isn't in the document yet when this runs, so it syncs once it is.
 */
export function openWhen(open: boolean) {
  return ref((el) => {
    if (!(el instanceof HTMLElement)) return;
    const sync = () => {
      if (!el.isConnected) return;
      const showing = el.matches(":popover-open");
      if (open && !showing) el.showPopover();
      else if (!open && showing) el.hidePopover();
      if (open && !watches.has(el)) {
        watches.set(el, watchKeyboard(el));
        if (!listening.has(el)) {
          listening.add(el);
          el.addEventListener("toggle", () => {
            if (el.matches(":popover-open")) return;
            watches.get(el)?.();
            watches.delete(el);
          });
        }
      } else if (!open) {
        watches.get(el)?.();
        watches.delete(el);
      }
    };
    if (el.isConnected) sync();
    else queueMicrotask(sync);
  });
}

export { nothing };
