import { DataContext } from "@getaster/data";
import { provideScope, scopeOf } from "@getaster/elements";
import { createMockService } from "@getaster/mock";
import { html, render, svg } from "lit-html";
import { language, text } from "./mail-language.js";

const MAX_TEXT = 512 * 1024;
const MAX_FILE = 5 * 1024 * 1024;
const ROWS = 200;
const COLUMNS = 32;
const slideBack = svg`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" data-mirror><path d="m10 4-4 4 4 4"/></svg>`;
const slideForward = svg`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" data-mirror><path d="m6 4 4 4-4 4"/></svg>`;

function csvDelimiter(source) {
  let quoted = false, commas = 0, semicolons = 0;
  for (const char of source) {
    if (char === '"') quoted = !quoted;
    if (quoted) continue;
    if (char === "\r" || char === "\n") break;
    if (char === ",") commas++;
    if (char === ";") semicolons++;
  }
  return semicolons > commas ? ";" : ",";
}

export function readCsv(source) {
  const delimiter = csvDelimiter(source);
  const rows = [];
  let row = [], cell = "", quoted = false, afterQuote = false, clipped = false;
  const field = () => {
    if (row.length < COLUMNS) row.push(cell.slice(0, 2048));
    else clipped = true;
    if (cell.length > 2048) clipped = true;
    cell = "";
    afterQuote = false;
  };
  const record = () => {
    field();
    if (rows.length < ROWS + 1) rows.push(row);
    else clipped = true;
    row = [];
  };
  for (let index = 0; index < source.length; index++) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') { cell += '"'; index++; }
      else { quoted = false; afterQuote = true; }
      continue;
    }
    if (char === delimiter) { field(); continue; }
    switch (char) {
      case '"':
        if (cell || afterQuote) throw new Error("Invalid CSV quote");
        quoted = true;
        break;
      case "\r":
      case "\n":
        if (char === "\r" && source[index + 1] === "\n") index++;
        record();
        break;
      default:
        if (afterQuote) throw new Error("Unexpected text after a CSV quote");
        cell += char;
    }
  }
  if (quoted) throw new Error("Unclosed CSV quote");
  if (cell || row.length || afterQuote) record();
  const headers = rows.shift() ?? [];
  return { headers, rows, clipped, columns: Math.max(headers.length, ...rows.map(row => row.length)) };
}

function rasterType(bytes) {
  const starts = signature => signature.every((byte, index) => bytes[index] === byte);
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "image/avif";
}

async function gridFor(values, label, signal) {
  if (!values.columns) return { element: document.createTextNode(text("No cells to display.")), dispose() {} };
  const fields = Array.from({ length: values.columns }, (_, index) => "c" + index);
  const metadata = { $Version: "4.01", $EntityContainer: "Preview.Container", Preview: {
    Row: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" },
      ...Object.fromEntries(fields.map(field => [field, {}])) },
    Container: { $Kind: "EntityContainer", Rows: { $Collection: true, $Type: "Preview.Row" } },
  } };
  const data = { Rows: values.rows.map((row, index) => ({
    id: index + 1, ...Object.fromEntries(fields.map((field, column) => [field, row[column] ?? ""])),
  })) };
  const mock = await createMockService({ metadata, data, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const ctx = await DataContext.connect(mock.transport);
  if (signal.aborted) { ctx.dispose(); signal.throwIfAborted(); }
  const result = document.createElement("aster-grid");
  result.className = "mail-preview-grid";
  result.ctx = ctx;
  result.set = "Rows";
  result.label = label;
  result.view = { columns: fields.map(field => ({ field, width: 145 })), sort: [{ field: "id" }], filters: {}, frozen: 0 };
  result.presentation = { columns: Object.fromEntries(fields.map((field, index) => [field, {
    title: values.headers?.[index] || (index < 26 ? String.fromCharCode(65 + index) : "A" + String.fromCharCode(39 + index)),
  }])) };
  result.policy = { editable: false };
  result.chrome = { toolbar: false };
  return { element: result, dispose: () => ctx.dispose() };
}

export function openAttachmentPreview({ file, kind, opener, resolve, downloadControl, loadWorkbook, loadPdfRenderer, loadPresentation, loadDocument }) {
  const controller = new AbortController();
  const { signal } = controller;
  const root = document.createElement("div");
  root.className = "mail-preview";
  const dialog = document.createElement("aster-dialog");
  const scope = scopeOf(opener);
  if (scope) provideScope(dialog, scope);
  dialog.title = text("Preview {name}", { name: file.name });
  dialog.showCloseButton = true;
  dialog.className = "mail-attachment-preview";
  dialog.content = root;
  const status = document.createElement("p");
  status.role = "status";
  status.textContent = text("Loading preview…");
  const body = document.createElement("div");
  body.className = "mail-preview-body";
  let url, workbook, renderedPdf, renderedGrid;
  dialog.addEventListener("close", () => {
    controller.abort();
    void renderedPdf?.close();
    workbook?.close();
    renderedGrid?.dispose();
    if (url) URL.revokeObjectURL(url);
    dialog.remove();
  }, { once: true });
  const toolbar = document.createElement("div");
  toolbar.className = "mail-preview-toolbar";
  const download = document.createElement("div");
  toolbar.append(download);
  render(downloadControl(), download);
  // Fades in after a moment, so a file that opens quickly shows no bar.
  // aster-allow native-progress: aster-progress-status shows words only, and Aster has no element that draws a measured bar
  const bar = document.createElement("progress");
  bar.className = "mail-preview-progress";
  bar.ariaLabel = status.textContent;
  const onProgress = ({ loaded, total }) => {
    if (total && loaded < total) bar.value = loaded / total;
    else bar.removeAttribute("value");
  };
  root.append(toolbar, status, bar, body);
  document.body.append(dialog);
  queueMicrotask(() => dialog.show(opener));
  void show().catch(error => {
    if (signal.aborted) return;
    status.textContent = text(error?.code !== "fonts-unavailable" ? "This attachment could not be previewed. You can still download it."
      : kind === "document" ? "This document needs fonts that are not available. You can still download it."
      : "This presentation needs fonts that are not available. You can still download it.");
  }).finally(() => bar.remove());

  async function show() {
    const blob = await resolve(signal);
    signal.throwIfAborted();
    render(downloadControl(blob), download);
    if (blob.size > MAX_FILE) throw new Error("Attachment exceeds preview limit");
    if (kind === "text" || kind === "csv") {
      if (blob.size > MAX_TEXT) throw new Error("Text exceeds preview limit");
      const source = new TextDecoder("utf-8", { fatal: true }).decode(await blob.arrayBuffer());
      signal.throwIfAborted();
      if (source.includes("\0")) throw new Error("Binary content");
      if (kind === "text") {
        const pre = document.createElement("pre");
        pre.dir = "auto";
        pre.textContent = source;
        body.replaceChildren(pre);
        status.textContent = "";
      } else {
        await showGrid(readCsv(source));
      }
      return;
    }
    if (kind === "sheet") {
      const provider = await loadWorkbook();
      signal.throwIfAborted();
      const opened = await provider.openWorkbook(blob, { signal, onProgress });
      if (signal.aborted) { opened.close(); return; }
      workbook = opened;
      const choice = document.createElement("aster-choice");
      choice.label = text("Sheet");
      choice.value = 0;
      choice.options = workbook.sheets.map((label, value) => ({ label, value }));
      choice.addEventListener("change", () => void showSheet(choice.value).catch(() => {
        if (!signal.aborted) status.textContent = text("This attachment could not be previewed. You can still download it.");
      }));
      if (choice.options.length > 1) toolbar.prepend(choice);
      await showSheet(0);
      return;
    }
    if (kind === "slides") {
      const provider = await loadPresentation();
      signal.throwIfAborted();
      const presentation = await provider.openPresentation(blob, { signal, onProgress });
      signal.throwIfAborted();
      await showPages({
        count: presentation.slides,
        titles: presentation.titles,
        render: index => presentation.render(index),
        labels: {
          previous: text("Previous slide"), next: text("Next slide"), choose: text("Choose slide"),
          none: text("No matching slides"),
          option: (page, title) => title ? text("{page} · {title}", { page, title }) : text("Slide {page}", { page }),
          name: (position, title) => title ? text("Slide {page} of {count}: {title}", { ...position, title })
            : text("Slide {page} of {count}", position),
          failed: text("This slide could not be previewed. You can still download the presentation."),
        },
      });
      return;
    }
    if (kind === "document") {
      const provider = await loadDocument();
      signal.throwIfAborted();
      const session = await provider.openDocument(blob, { signal, onProgress });
      signal.throwIfAborted();
      await showPages({
        count: session.pages,
        titles: [],
        render: index => session.render(index, Math.min(4096, Math.round(body.clientWidth * devicePixelRatio)) || 800),
        labels: {
          previous: text("Previous page"), next: text("Next page"), choose: text("Choose page"),
          none: text("No matching pages"),
          option: page => text("Page {page}", { page }),
          name: position => text("Page {page} of {count}", position),
          failed: text("This page could not be previewed. You can still download the document."),
        },
        fit: true,
      });
      return;
    }
    if (kind === "pdf") {
      if (await blob.slice(0, 5).text() !== "%PDF-") throw new Error("Invalid PDF");
      signal.throwIfAborted();
      if (loadPdfRenderer) {
        const button = document.createElement("aster-button");
        button.size = "sm";
        button.label = text("Render PDF here");
        const start = async () => {
          button.busy = true;
          status.textContent = text("Loading preview…");
          try {
            const provider = await loadPdfRenderer();
            signal.throwIfAborted();
            renderedPdf = await provider.openRenderedPdf(blob, signal);
            signal.throwIfAborted();
            const navigation = document.createElement("div");
            navigation.className = "mail-preview-toolbar";
            const viewer = document.createElement("div");
            viewer.className = "mail-preview-rendered-pdf";
            let current = 1, busy = false;
            async function page(number) {
              if (busy || number < 1 || number > renderedPdf.pages) return;
              busy = true;
              try {
                const { sheet, canvas } = await renderedPdf.render(number);
                signal.throwIfAborted();
                const label = text("Page {page} of {count}", { page: number, count: renderedPdf.pages });
                canvas.role = "img";
                canvas.setAttribute("aria-label", label);
                viewer.replaceChildren(sheet);
                current = number;
                if (renderedPdf.pages > 1) render(html`
                  <aster-button .size=${"sm"} .label=${text("Previous page")} .disabled=${number === 1}
                    @click=${() => navigate(current - 1)}></aster-button>
                  <span role="status">${label}</span>
                  <aster-button .size=${"sm"} .label=${text("Next page")} .disabled=${number === renderedPdf.pages}
                    @click=${() => navigate(current + 1)}></aster-button>`, navigation);
              } finally { busy = false; }
            }
            const navigate = number => void page(number).catch(reportPreviewError);
            await page(1);
            body.replaceChildren(navigation, viewer);
            status.textContent = "";
            if (document.activeElement === button || button.contains(document.activeElement)) {
              viewer.tabIndex = -1;
              viewer.focus({ preventScroll: true });
            }
            button.remove();
          } catch {
            void renderedPdf?.close();
            renderedPdf = undefined;
            reportPreviewError();
          } finally { button.busy = false; }
        };
        button.addEventListener("click", start);
        toolbar.append(button);
        if (!navigator.pdfViewerEnabled) {
          void start();
          return;
        }
      }
      if (!navigator.pdfViewerEnabled) {
        reportPreviewError();
        return;
      }
      url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
      const frame = document.createElement("iframe");
      frame.className = "mail-preview-pdf";
      frame.title = dialog.title;
      frame.referrerPolicy = "no-referrer";
      frame.src = url + "#toolbar=0&navpanes=0&view=FitH";
      body.replaceChildren(frame);
      status.textContent = "";
      return;
    }
    const mime = rasterType(new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
    signal.throwIfAborted();
    if (!mime) throw new Error("Unsupported image");
    url = URL.createObjectURL(new Blob([blob], { type: mime }));
    const image = new Image();
    image.alt = file.name;
    image.src = url;
    await image.decode();
    signal.throwIfAborted();
    body.replaceChildren(image);
    status.textContent = "";
  }

  function reportPreviewError() {
    if (!signal.aborted) status.textContent = text("This attachment could not be previewed. You can still download it.");
  }
  /** Pages and slides arrive as images; each keeps a text transcript for assistive technology. */
  async function showPages({ count, titles, render: renderPage, labels, fit = false }) {
    const canvas = document.createElement("canvas");
    canvas.className = fit ? "mail-slide mail-page" : "mail-slide";
    canvas.role = "img";
    const transcript = document.createElement("div");
    transcript.id = "mail-slide-text-" + crypto.randomUUID();
    transcript.className = "aster-sr-only";
    canvas.setAttribute("aria-describedby", transcript.id);
    const previous = document.createElement("aster-button");
    const next = document.createElement("aster-button");
    previous.size = next.size = "sm";
    previous.labelled = next.labelled = false;
    previous.label = labels.previous;
    next.label = labels.next;
    previous.icon = slideBack;
    next.icon = slideForward;
    previous.disabled = next.disabled = true;
    const numbers = new Intl.NumberFormat(language.peek(), { useGrouping: false });
    const choice = document.createElement("aster-choice");
    choice.label = labels.choose;
    choice.placeholder = choice.title = choice.label;
    choice.filter = true;
    choice.noResults = labels.none;
    choice.options = Array.from({ length: count }, (_, value) => ({ value, label: labels.option(numbers.format(value + 1), titles[value]) }));
    const announce = document.createElement("span");
    announce.role = "status";
    announce.className = "aster-sr-only";
    const navigation = document.createElement("div");
    navigation.className = "mail-slide-navigation";
    navigation.append(previous, choice, next);
    toolbar.classList.add("mail-slide-toolbar");
    toolbar.prepend(navigation, announce);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("No canvas renderer available");
    let current = -1, requested = -1, rendering = false;

    async function page(index) {
      if (index < 0 || index >= count || signal.aborted) return;
      requested = index;
      choice.value = current < 0 ? undefined : current;
      if (rendering || requested === current) return;
      rendering = true;
      navigation.setAttribute("aria-busy", "true");
      try {
        while (requested !== current) {
          const target = requested;
          try {
            const { image, description } = await renderPage(target);
            if (signal.aborted) return;
            if (target !== requested) continue;
            display(target, image, description);
          } catch {
            if (signal.aborted) return;
            if (target !== requested) continue;
            requested = current;
            status.textContent = labels.failed;
          }
        }
      } finally {
        navigation.removeAttribute("aria-busy");
        rendering = false;
      }
    }

    function display(index, image, description) {
      canvas.width = image.width;
      canvas.height = image.height;
      context.putImageData(image, 0, 0);
      const position = { page: numbers.format(index + 1), count: numbers.format(count) };
      const label = labels.name(position, titles[index]);
      canvas.setAttribute("aria-label", label);
      transcript.replaceChildren(...description.split("\n").filter(line => line.trim()).map(line => {
        const paragraph = document.createElement("p");
        paragraph.dir = "auto";
        paragraph.textContent = line;
        return paragraph;
      }));
      if (!canvas.isConnected) body.replaceChildren(canvas, transcript);
      announce.textContent = label;
      current = index;
      choice.value = index;
      choice.title = choice.options[index].label;
      previous.disabled = index === 0;
      next.disabled = index === count - 1;
      if (previous.disabled && previous.contains(document.activeElement)) next.focus();
      if (next.disabled && next.contains(document.activeElement)) previous.focus();
      status.textContent = "";
    }
    previous.addEventListener("click", () => void page(requested - 1));
    next.addEventListener("click", () => void page(requested + 1));
    choice.addEventListener("change", event => void page(event.detail));
    await page(0);
  }

  let generation = 0;
  async function showSheet(index) {
    const current = ++generation;
    status.textContent = text("Loading preview…");
    const values = await workbook.values(index);
    if (!values.styles) return showGrid(values, current);
    const { workbookView } = await import("@getaster/elements-preview");
    if (current !== generation || signal.aborted) return;
    const view = document.createElement("div");
    view.className = "mail-sheet-preview";
    view.tabIndex = 0;
    view.setAttribute("role", "region");
    view.setAttribute("aria-label", workbook.sheets[index]);
    view.append(workbookView(values, workbook.sheets[index], {
      empty: text("No cells to display."), chart: text("Workbook chart"), chartData: text("Chart data"), category: text("Category"),
      icon: (step, count) => text("Icon {step} of {count}", { step, count }),
    }));
    body.replaceChildren(view);
    status.textContent = values.clipped ? text("Showing a limited range of rows and columns.") : "";
    if (values.chartsOmitted) status.textContent += " " + text("Some charts exceed the preview limits.");
    if (values.formulasOmitted) status.textContent += " " + text("Some formula results are unavailable in this preview. Download the workbook and open it in Excel to recalculate.");
    if (values.objectsOmitted || values.workbookIncomplete) status.textContent += " " + text("Some pictures, shapes or formatting are missing or simplified.");
  }
  async function showGrid(values, current = generation) {
    const grid = await gridFor(values, dialog.title, signal);
    if (current !== generation || signal.aborted) { grid.dispose(); return; }
    const previous = renderedGrid;
    renderedGrid = grid;
    body.replaceChildren(grid.element);
    previous?.dispose();
    status.textContent = values.clipped ? text("Showing a limited range of rows and columns.") : "";
  }
}
