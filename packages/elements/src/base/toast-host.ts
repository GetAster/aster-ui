/**
 * Where toasts are drawn while dialogs are open. A modal dialog makes the
 * rest of the page inert and covers it, so an open sheet, which leaves the
 * page above it in view, offers a region inside its own `<dialog>`; each
 * toaster renders its stack into a container of its own there, so the
 * toasts stay visible and usable.
 *
 * Dialogs are tracked in the order they open, since document order says
 * nothing about which open modal is on top.
 */

/** The class of the region an open sheet offers to toasters. */
export const TOAST_HOST_CLASS = "aster-sheet-toasts";

/** Fired on the document whenever the placement may have changed. */
export const TOAST_HOST_CHANGE = "aster-toast-host-change";

/** Open dialogs in the order they opened, oldest first, Aster's and the page's own. */
const opened: HTMLDialogElement[] = [];
let observer: MutationObserver | undefined;

function changed(): void {
  document.dispatchEvent(new Event(TOAST_HOST_CHANGE));
}

function raise(dialog: HTMLDialogElement): void {
  const at = opened.indexOf(dialog);
  if (at >= 0) opened.splice(at, 1);
  opened.push(dialog);
}

function drop(dialog: HTMLDialogElement): boolean {
  const at = opened.indexOf(dialog);
  if (at < 0) return false;
  opened.splice(at, 1);
  return true;
}

/**
 * Follows every `<dialog>` opening and closing, including ones the page opens
 * with its own `showModal()`, so their order and coverage are known. Started
 * by the first Aster dialog to open or the first toaster. Dialogs already
 * open then are placed below the ones whose opening was seen, in document
 * order. Removing a tracked dialog, alone or inside another element, leaves
 * `open` set and ends its modality, so placement is recomputed; a dialog left
 * detached is dropped, and one moved elsewhere stays open but no longer modal.
 */
export function watchDialogs(): void {
  if (observer || typeof MutationObserver === "undefined") return;
  const earlier = [...document.querySelectorAll<HTMLDialogElement>("dialog[open]")].filter((d) => !opened.includes(d));
  opened.unshift(...earlier);
  observer = new MutationObserver((records) => {
    let any = false;
    for (const record of records) {
      if (record.type === "attributes") {
        if (!(record.target instanceof HTMLDialogElement)) continue;
        if (record.target.open) raise(record.target);
        else drop(record.target);
        any = true;
        continue;
      }
      for (const node of record.removedNodes) {
        if (!(node instanceof Element)) continue;
        // A removal leaves `open` set and ends modality, whether or not the
        // dialog was put back elsewhere: recompute, and forget detached ones.
        for (const dialog of opened.filter((d) => d === node || node.contains(d))) {
          if (!dialog.isConnected) drop(dialog);
          any = true;
        }
      }
    }
    if (any) changed();
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
}

/** An Aster dialog has opened, or come to the top again. */
export function dialogOpened(dialog: HTMLDialogElement): void {
  watchDialogs();
  raise(dialog);
  changed();
}

/** An Aster dialog has closed or left the document. */
export function dialogClosed(dialog: HTMLDialogElement): void {
  if (drop(dialog)) changed();
}

/** A registered dialog started or stopped offering a region while open. */
export function toastHostChanged(): void {
  changed();
}

/**
 * The region toasts belong in now, and whether a modal dialog covers that
 * place. An open modal wins over any non-modal dialog: the most recently
 * opened modal decides, giving its sheet region or, without one, covering
 * the page; a modal whose opening was not seen covers the page. With no
 * modal open, the most recently opened non-modal sheet offers its region.
 */
export function toastPlacement(): { host: HTMLElement | null; covered: boolean } {
  const live = opened.filter((d) => d.isConnected && d.open);
  const region = (dialog: HTMLDialogElement) => dialog.querySelector<HTMLElement>(`:scope > .${TOAST_HOST_CLASS}`);
  const modals = live.filter((d) => d.matches(":modal"));
  if ([...document.querySelectorAll<HTMLDialogElement>("dialog:modal")].some((d) => !modals.includes(d))) {
    return { host: null, covered: true };
  }
  const top = modals.at(-1);
  if (top) {
    const host = region(top);
    return host ? { host, covered: false } : { host: null, covered: true };
  }
  for (let i = live.length - 1; i >= 0; i--) {
    const host = region(live[i]!);
    if (host) return { host, covered: false };
  }
  return { host: null, covered: false };
}
