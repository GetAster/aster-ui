import { AnnotationMode, GlobalWorkerOptions, TextLayer, getDocument } from "./mail-pdfjs/legacy/build/pdf.min.mjs";

const local = path => new URL("./mail-pdfjs/" + path, import.meta.url).href;
GlobalWorkerOptions.workerSrc = local("legacy/build/pdf.worker.min.mjs");
const maxPages = 100;

export async function openRenderedPdf(blob, signal) {
  const data = new Uint8Array(await blob.arrayBuffer());
  signal.throwIfAborted();
  const loading = getDocument({
    data,
    enableXfa: false,
    isEvalSupported: false,
    maxImageSize: 12_000_000,
    canvasMaxAreaInBytes: 48_000_000,
    standardFontDataUrl: local("standard_fonts/"),
    cMapUrl: local("cmaps/"),
    cMapPacked: true,
    iccUrl: local("iccs/"),
    wasmUrl: local("wasm/"),
  });
  let task, textLayer, observer, closing;
  function close() {
    if (closing) return closing;
    signal.removeEventListener("abort", close);
    task?.cancel();
    textLayer?.cancel();
    observer?.disconnect();
    closing = loading.destroy().catch(() => {});
    return closing;
  }
  signal.addEventListener("abort", close, { once: true });
  try {
    const pdf = await loading.promise;
    signal.throwIfAborted();
    if (pdf.numPages > maxPages) throw new Error("PDF exceeds the rendered preview page limit");
    return {
      pages: pdf.numPages,
      async render(number) {
        signal.throwIfAborted();
        const page = await pdf.getPage(number);
        signal.throwIfAborted();
        const full = page.getViewport({ scale: 1 });
        const scale = Math.min(1280 / full.width, 1800 / full.height);
        if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid PDF page dimensions");
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        const sheet = document.createElement("div");
        sheet.className = "mail-pdf-sheet";
        const textRoot = document.createElement("div");
        textRoot.className = "mail-pdf-text-layer";
        sheet.append(canvas, textRoot);
        const syncScale = width => {
          textRoot.style.setProperty("--total-scale-factor", String(width / full.width * viewport.userUnit));
        };
        syncScale(viewport.width);
        task = page.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE, background: "#fff" });
        textLayer = new TextLayer({ textContentSource: page.streamTextContent(), container: textRoot, viewport });
        try {
          await Promise.all([task.promise, textLayer.render()]);
          signal.throwIfAborted();
          observer?.disconnect();
          observer = new ResizeObserver(entries => syncScale(entries[0].contentRect.width));
          observer.observe(sheet);
          return { sheet, canvas };
        } finally {
          task?.cancel();
          textLayer?.cancel();
          task = undefined;
          textLayer = undefined;
          page.cleanup();
        }
      },
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}
