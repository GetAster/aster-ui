/** Presents a preview without adding its URL or loading state to the document value. */
export function imagePreview(container: HTMLElement, alt: string, failed: (state: boolean) => void, draggable = true) {
  const labelledState = (message: string): string => alt ? `${alt} · ${message}` : message;
  let image: HTMLImageElement | undefined;
  container.classList.add("aster-rich-image-preview");

  const text = (state: "loading" | "unavailable" | "label", value: string): void => {
    container.dataset.previewState = state;
    container.textContent = value;
  };
  const fail = (): void => {
    image = undefined;
    text("unavailable", labelledState("Image unavailable"));
    failed(true);
  };
  const reset = (): void => {
    image = undefined;
    text("label", alt || "Image");
    failed(false);
  };

  reset();
  return {
    loading(): void { text("loading", labelledState("Loading image…")); },
    show(url: string): void {
      const next = container.ownerDocument.createElement("img");
      image = next;
      next.alt = alt;
      next.referrerPolicy = "no-referrer";
      if (!draggable) next.draggable = false;
      next.addEventListener("load", () => {
        if (image !== next) return;
        container.dataset.previewState = "ready";
        container.replaceChildren(next);
      });
      next.addEventListener("error", () => { if (image === next) fail(); });
      next.src = url;
    },
    fail,
    reset,
  };
}

export class ImagePreviewFailures {
  readonly #images = new Set<HTMLElement>();
  #timer: ReturnType<typeof setTimeout> | undefined;
  #disposed = false;

  constructor(readonly report: (count: number) => void) {}

  set(image: HTMLElement, failed: boolean): void {
    if (this.#disposed || this.#images.has(image) === failed) return;
    if (failed) this.#images.add(image);
    else this.#images.delete(image);
    clearTimeout(this.#timer);
    // Announce one count for failures that arrive together.
    this.#timer = setTimeout(() => this.report(this.#images.size), 250);
  }

  dispose(): void {
    this.#disposed = true;
    clearTimeout(this.#timer);
    this.#images.clear();
  }
}

export function imageFailureMessage(count: number): string {
  if (!count) return "";
  return count === 1 ? "1 image could not be loaded." : `${count} images could not be loaded.`;
}
