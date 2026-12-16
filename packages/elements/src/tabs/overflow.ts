import { inlineSign } from "../base/direction.ts";

export interface OverflowStripOptions {
  /** The element that scrolls along the inline axis. */
  readonly viewport: HTMLElement;
  /** The strip's content, observed with the viewport so a size change re-measures. */
  readonly content: Element;
  /** The selected item, kept in view; `undefined` when nothing is selected. */
  readonly selected: () => HTMLElement | null | undefined;
  /** The width the content has before any chevrons take space; defaults to the viewport's parent. */
  readonly room?: () => number;
  /** Called with whether the content is wider than the room the viewport has. */
  readonly onOverflow: (overflow: boolean) => void;
}

export interface OverflowStrip {
  /** Scrolls the selected item into view within the strip, never the page. */
  reveal(): void;
  /** Scrolls one viewport width toward the inline end (`1`) or start (`-1`). */
  page(direction: 1 | -1): void;
  /** Scrolls `item` into view within the strip. */
  revealItem(item: HTMLElement): void;
  dispose(): void;
}

/**
 * Overflow behaviour for a row of items that scrolls along the inline axis:
 * it tells you when the row overflows, so chevrons show only then, pages it
 * by a viewport, and keeps the selected item in view on load, resize and
 * when the content changes size or an item takes focus. Tabs and the phone navigation use it.
 */
export function overflowStrip(options: OverflowStripOptions): OverflowStrip {
  const { viewport, content, selected, onOverflow } = options;
  const room = options.room ?? (() => viewport.parentElement!.clientWidth);
  let frame = 0;
  const revealItem = (item: HTMLElement): void => {
    const visible = viewport.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    const left = target.left < visible.left ? target.left - visible.left : Math.max(0, target.right - visible.right);
    if (left) viewport.scrollBy({ left, behavior: "instant" });
  };
  const reveal = (): void => {
    const item = selected();
    if (item) revealItem(item);
  };
  const observer = new ResizeObserver(() => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      onOverflow(viewport.scrollWidth > room() + 1);
      reveal();
    });
  });
  observer.observe(viewport);
  observer.observe(content);
  // The browser scrolls a half-visible focused item no further; keep a focused item whole.
  const focused = (e: Event): void => { if (e.target instanceof HTMLElement) revealItem(e.target); };
  viewport.addEventListener("focusin", focused);
  return {
    reveal,
    revealItem,
    page: (direction) => viewport.scrollBy({ left: direction * viewport.clientWidth * inlineSign(viewport), behavior: "instant" }),
    dispose: () => {
      observer.disconnect();
      viewport.removeEventListener("focusin", focused);
      cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
