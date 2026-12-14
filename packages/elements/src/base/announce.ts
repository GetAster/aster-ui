/* Polite screen reader announcements, shared by controls that report results without a toast. */
let region: HTMLElement | undefined;

/** Tells screen readers about a background result, with no popup. */
export function announce(text: string): void {
  if (!region?.isConnected) {
    region = document.createElement("p");
    region.className = "aster-sr-only";
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  region.textContent = "";
  const r = region;
  requestAnimationFrame(() => (r.textContent = text));
}
