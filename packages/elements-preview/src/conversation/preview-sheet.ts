import { effect, signal } from "@preact/signals-core";
import { ProgressState } from "@getaster/data";
import { Dialog, progressPolicyOf, type Choice } from "@getaster/elements";
import { html, nothing, svg, type TemplateResult } from "lit-html";
import { CONVERSATION_TEXT } from "./composer.ts";
import { fileName, fileSize } from "./files-view.ts";
import { PreviewLoader, fileType, type PreviewFile, type PreviewKind, type PreviewSettings, type PreviewState } from "./preview.ts";
import { workbookView } from "./workbook-view.ts";

/** One file the sheet can step to, and how to download it. */
export interface SheetFile extends PreviewFile {
  readonly kind: PreviewKind;
  readonly download: () => void;
  /** Plain text beside the size and type. */
  readonly details?: readonly string[];
  /** The file itself when the preview loads a smaller copy of it. */
  readonly original?: { readonly size?: number | undefined; readonly type?: string | undefined; readonly copy: boolean };
}

const closeIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>`;
const prevIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m10 3.5-4.5 4.5 4.5 4.5"/></svg>`;
const nextIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m6 3.5 4.5 4.5-4.5 4.5"/></svg>`;
const downloadIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8m-3.5-3.5L8 10.5 11.5 7M3 13.5h10"/></svg>`;

/**
 * The attachment preview: a modal Dialog the pane owns but never renders, so
 * nothing in it re-renders the pane or moves its scroll position. The Dialog
 * owns dismissal, scroll containment and returning focus.
 */
export class PreviewSheet {
  readonly #root: HTMLElement;
  readonly #files = signal<readonly SheetFile[]>([]);
  readonly #index = signal(0);
  readonly #wrap = signal(true);
  /** One loader per file while the dialog is open, so each keeps its place. */
  #loaders = new Map<number, PreviewLoader>();
  /** When each loader's progress shows: after the page's progress delay, then for its minimum time. */
  readonly #progress = new WeakMap<PreviewLoader, ProgressState>();
  #returnTo: HTMLElement | undefined;
  #stop: (() => void) | undefined;
  #dialog: Dialog | undefined;
  readonly #titleId = `ac-preview-${Math.random().toString(36).slice(2)}`;

  constructor(readonly host: HTMLElement, root: HTMLElement, readonly settings: () => PreviewSettings | undefined) {
    this.#root = root;
  }

  get open(): boolean { return !!this.#stop; }

  show(files: readonly SheetFile[], index: number, returnTo: HTMLElement): void {
    const settings = this.settings();
    if (!settings || !files[index]) return;
    // An open sheet takes the new files in place: closing it first would let its late `close` event end the new one.
    if (this.#stop) {
      this.#closeLoaders();
      this.#files.value = files;
      this.#index.value = index;
      return;
    }
    this.#returnTo = returnTo;
    this.#files.value = files;
    this.#index.value = index;
    const dialog = this.#sheet();
    this.#stop = effect(() => { dialog.content = this.#view(settings); });
    dialog.show(returnTo);
  }

  /** Closes the dialog; the rest happens when it reports `close`, however it was dismissed. */
  close(): void {
    if (!this.#stop) return;
    if (this.#dialog?.open) this.#dialog.close();
    else this.#closed();
  }

  #sheet(): Dialog {
    if (this.#dialog?.isConnected) return this.#dialog;
    const dialog = new Dialog();
    dialog.className = "ac-preview-dialog";
    dialog.labelledBy = this.#titleId;
    dialog.bodyLayout = "edge-to-edge";
    dialog.initialFocus = () => dialog.querySelector<HTMLElement>(".ac-preview-close");
    dialog.addEventListener("close", () => this.#closed());
    dialog.addEventListener("keydown", this.#keys);
    this.#root.append(dialog);
    this.#dialog = dialog;
    return dialog;
  }

  #closed(): void {
    if (!this.#stop) return;
    this.#stop();
    this.#stop = undefined;
    this.#closeLoaders();
    if (this.#dialog) this.#dialog.content = nothing;
    // The Dialog returns focus to the attachment; if the pane re-rendered it meanwhile, its replacement is not known here, so this only covers a still-connected one the Dialog could not focus.
    const back = this.#returnTo;
    this.#returnTo = undefined;
    const lost = !document.activeElement || document.activeElement === document.body;
    if (lost && back?.isConnected) back.focus({ preventScroll: true });
  }

  #closeLoaders(): void {
    for (const loader of this.#loaders.values()) this.#end(loader);
    this.#loaders = new Map();
  }

  #end(loader: PreviewLoader): void {
    this.#progress.get(loader)?.dispose();
    loader.close();
  }

  #loader(settings: PreviewSettings, index: number): PreviewLoader {
    let loader = this.#loaders.get(index);
    if (!loader) {
      const file = this.#files.peek()[index]!;
      loader = new PreviewLoader(settings);
      this.#loaders.set(index, loader);
      loader.load(file, file.kind);
      const { state } = loader;
      this.#progress.set(loader, new ProgressState(() => ({ busy: state.value.status === "loading" }), () => progressPolicyOf(this.host)));
    }
    return loader;
  }

  #go(step: number): void {
    const files = this.#files.peek(), from = this.#index.peek();
    const to = (from + step + files.length) % files.length;
    // A file still loading stops; it starts again if the person comes back.
    const left = this.#loaders.get(from);
    if (left?.state.peek().status === "loading") { this.#end(left); this.#loaders.delete(from); }
    this.#index.value = to;
  }

  /** Actual size opens on the middle of the image or slide; after that, where the person pans to is theirs. */
  #actual(loader: PreviewLoader): void {
    loader.toggleActual();
    const state = loader.state.peek();
    if ((state.status !== "image" && state.status !== "pages") || !state.actual) return;
    const centre = () => {
      const box = this.#dialog?.querySelector<HTMLElement>(".ac-preview-image[data-actual]");
      const img = box?.querySelector("img");
      if (!box || !img) return;
      if (!img.complete) { img.addEventListener("load", centre, { once: true }); return; }
      // A picture opens on its middle; one much taller than wide, as a long screenshot, reads from its top.
      const top = img.naturalHeight > img.naturalWidth * 2 ? 0 : (box.scrollHeight - box.clientHeight) / 2;
      const rtl = getComputedStyle(box).direction === "rtl";
      box.scrollTo({ left: ((box.scrollWidth - box.clientWidth) / 2) * (rtl ? -1 : 1), top });
    };
    // After the Dialog has drawn the change.
    requestAnimationFrame(() => requestAnimationFrame(centre));
  }

  /** Scrolls the file for a key pressed on the preview's own buttons or frame, which don't use these keys themselves. */
  #scroll(event: KeyboardEvent): boolean {
    const body = this.#dialog?.querySelector<HTMLElement>(".ac-preview-body");
    const target = event.target as Element;
    // Focus is on the dialog itself after a click between the controls.
    if (!body || !(target.localName === "dialog" || target.closest("button")) || target.closest("aster-choice,.ac-preview-body")) return false;
    const page = body.clientHeight * 0.85, sideways = this.#files.peek().length < 2;
    switch (event.key) {
      case "ArrowDown": body.scrollBy({ top: 40 }); return true;
      case "ArrowUp": body.scrollBy({ top: -40 }); return true;
      case "PageDown": body.scrollBy({ top: page }); return true;
      case "PageUp": body.scrollBy({ top: -page }); return true;
      case "Home": body.scrollTo({ top: 0 }); return true;
      case "End": body.scrollTo({ top: body.scrollHeight }); return true;
      // With several files these step between them, once the file has focus.
      case "ArrowLeft": if (sideways) body.scrollBy({ left: -40 }); return sideways;
      case "ArrowRight": if (sideways) body.scrollBy({ left: 40 }); return sideways;
      default: return false;
    }
  }

  #keys = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (this.#scroll(event)) { event.preventDefault(); return; }
    if (this.#files.peek().length < 2) return;
    if ((event.target as Element).closest("button,input,textarea,select,summary,iframe,aster-choice")) return;
    const rtl = getComputedStyle(this.host).direction === "rtl";
    switch (event.key) {
      case "ArrowLeft": event.preventDefault(); this.#go(rtl ? 1 : -1); break;
      case "ArrowRight": event.preventDefault(); this.#go(rtl ? -1 : 1); break;
    }
  };

  #view(settings: PreviewSettings): TemplateResult {
    const t = (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string | number>>) => CONVERSATION_TEXT.text(this.host, key, params);
    const files = this.#files.value, index = this.#index.value, file = files[index]!;
    const loader = this.#loader(settings, index), state = loader.state.value;
    const phase = this.#progress.get(loader)!.phase.value;
    // Progress that has appeared stays for its minimum time, so the file waits for it rather than flashing past.
    const showing = phase === "working" || phase === "complete";
    const loading = state.status === "loading" ? state : showing ? { status: "loading", opening: true } as const : undefined;
    const label = showing && loading ? t(loading.opening ? "previewOpening" : "previewLoading", { name: file.name }) : "";
    const many = files.length > 1;
    const shown = file.original ?? file;
    const type = fileType({ name: file.name, type: shown.type });
    const extra = file.details ?? [];
    const details = [shown.size !== undefined ? fileSize(this.host, shown.size) : undefined, type && t(type.key, { format: type.format })].filter(Boolean).join(" · ");
    return html`<div class="ac-preview" data-kind=${file.kind}>
      <header class="ac-preview-head">
        <div class="ac-preview-title">
          <h2 id=${this.#titleId}><bdi>${fileName(file.name)}</bdi></h2>
          <p>${many ? html`<span>${t("previewPosition", { position: index + 1, count: files.length })}</span>` : nothing}${details ? html`<bdi>${details}</bdi>` : nothing}${extra.map(text => html`<bdi class="ac-preview-detail">${text}</bdi>`)}</p>
        </div>
        <div class="ac-preview-actions">
          ${many ? html`<button type="button" class="ac-preview-icon" aria-label=${t("previewPrevious")} title=${t("previewPrevious")} @click=${() => this.#go(-1)}>${prevIcon}</button>
            <button type="button" class="ac-preview-icon" aria-label=${t("previewNext")} title=${t("previewNext")} @click=${() => this.#go(1)}>${nextIcon}</button>` : nothing}
          <button type="button" class="ac-preview-icon" aria-label=${t("downloadFile", { name: file.name })} title=${t("previewDownload")} @click=${() => file.download()}>${downloadIcon}</button>
          <button type="button" class="ac-preview-icon ac-preview-close" aria-label=${t("previewClose")} title=${t("previewClose")} @click=${() => this.close()}>${closeIcon}</button>
        </div>
      </header>
      ${loading ? this.#waiting(label, "progress" in loading ? loading.progress : undefined) : this.#body(file, loader, state as Exclude<PreviewState, { status: "loading" }>, t)}
      <span class="ac-sr" role="status" aria-live="polite">${label}</span>
    </div>`;
  }

  /** Where the file will appear: empty until progress is due, then a bar. */
  #waiting(label: string, progress: number | undefined): TemplateResult {
    // aster-allow native-progress: aster-progress-status shows words only, and Aster has no element that draws a measured bar
    const bar = html`<progress class="ac-draft-file-progress" max="1" value=${progress ?? nothing} aria-label=${label}></progress>`;
    return html`<div class="ac-preview-body ac-preview-message" aria-busy="true">${label ? html`<div class="ac-preview-loading"><p aria-hidden="true">${label}</p>${bar}</div>` : nothing}</div>`;
  }

  #body(file: SheetFile, loader: PreviewLoader, state: Exclude<PreviewState, { status: "loading" }>, t: (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string | number>>) => string): TemplateResult {
    const size = (bytes: number) => fileSize(this.host, bytes);
    const download = html`<button type="button" class="aster-button" @click=${() => file.download()}>${t("previewDownload")}</button>`;
    switch (state.status) {
      case "image":
        return html`<div class="ac-preview-tools"><aster-button .size=${"sm"} .label=${t("previewActual")} .pressed=${state.actual} @click=${() => this.#actual(loader)}></aster-button>
            ${file.original?.copy ? html`<span class="ac-preview-extent">${t("previewSmallerCopy")}</span>` : nothing}</div>
          <div class="ac-preview-body ac-preview-image" ?data-actual=${state.actual} tabindex="0" role="region" aria-label=${file.name}><img src=${state.url} alt=${file.name}></div>`;
      case "pdf":
        return html`<div class="ac-preview-body ac-preview-pdf"><iframe src=${state.url} title=${file.name}></iframe></div>`;
      case "json":
        return html`<div class="ac-preview-body ac-preview-json" tabindex="0" role="region" aria-label=${file.name}>${jsonTree(state.value, t)}</div>`;
      case "text": {
        const shown = size(state.to - state.from);
        const where = !state.partial && !state.end ? t("previewStartOnly")
          : state.from === 0 && state.end ? t("previewShowingAll")
          : state.total === undefined ? ""
          : state.from === 0 ? t("previewShowingFirst", { shown, total: size(state.total) })
          : state.end ? t("previewShowingLast", { shown, total: size(state.total) })
          : t("previewShowingPart", { shown, total: size(state.total) });
        const lines = state.text.split(/\r\n|\n|\r/u);
        return html`<div class="ac-preview-tools">
            <aster-button .size=${"sm"} .label=${t("previewWrap")} .pressed=${this.#wrap.value} @click=${() => { this.#wrap.value = !this.#wrap.value; }}></aster-button>
            <span class="ac-preview-extent">${where}</span>
            ${state.partial && state.from > 0 ? html`<button type="button" class="ac-preview-link" @click=${() => loader.load(file, file.kind)}>${t("previewShowStart")}</button>` : nothing}
            ${state.partial && !state.end ? html`<button type="button" class="ac-preview-link" @click=${() => loader.showEnd()}>${t("previewShowEnd")}</button>
              <button type="button" class="ac-preview-link" @click=${() => loader.loadMore()}>${t("previewLoadMore")}</button>` : nothing}
            ${!state.partial && !state.end ? download : nothing}
          </div>
          <div class="ac-preview-body ac-preview-text" ?data-wrap=${this.#wrap.value} ?data-numbered=${state.from === 0} tabindex="0" role="region" aria-label=${file.name}>
            <pre><code>${lines.map(line => html`<span class="ac-preview-line">${line}\n</span>`)}</code></pre></div>`;
      }
      case "pages": {
        const slides = state.kind === "slides";
        const name = (page: number) => {
          const title = slides ? state.titles[page - 1] : undefined;
          return title ? t("previewSlideTitled", { page, count: state.count, title }) : t(slides ? "previewSlide" : "previewPage", { page, count: state.count });
        };
        const label = name(state.page + 1);
        const steps = state.count < 2 ? nothing : html`
            <button type="button" class="ac-preview-icon" aria-label=${t(slides ? "previewPreviousSlide" : "previewPreviousPage")} title=${t(slides ? "previewPreviousSlide" : "previewPreviousPage")}
              ?disabled=${state.page === 0} @click=${() => loader.page(state.page - 1)}>${prevIcon}</button>
            <aster-choice class="ac-preview-choice" ?data-wide=${slides} .labelled=${false} .label=${t(slides ? "previewChooseSlide" : "previewChoosePage")}
              .options=${Array.from({ length: state.count }, (_, i) => ({ value: i, label: name(i + 1) }))} .value=${state.page}
              @change=${(e: Event) => loader.page(Number((e.target as Choice).value))}></aster-choice>
            <button type="button" class="ac-preview-icon" aria-label=${t(slides ? "previewNextSlide" : "previewNextPage")} title=${t(slides ? "previewNextSlide" : "previewNextPage")}
              ?disabled=${state.page >= state.count - 1} @click=${() => loader.page(state.page + 1)}>${nextIcon}</button>`;
        const actual = slides ? html`<aster-button .size=${"sm"} .label=${t("previewActual")} .pressed=${state.actual} @click=${() => this.#actual(loader)}></aster-button>` : nothing;
        return html`${steps === nothing && actual === nothing ? nothing : html`<div class="ac-preview-tools">${steps}${actual}</div>`}
          ${state.failed ? html`<div class="ac-preview-body ac-preview-message"><p>${t("previewPageFailed")}</p>${download}</div>`
            : state.url ? html`<div class="ac-preview-body ac-preview-image ac-preview-page" ?data-actual=${state.actual} tabindex="0" role="region" aria-label=${file.name}>
                <img src=${state.url} alt=${label} aria-describedby=${`${this.#titleId}-page`}><span class="ac-sr" id=${`${this.#titleId}-page`}>${state.description}</span></div>`
            : html`<div class="ac-preview-body ac-preview-message" aria-busy="true"><span class="ac-preview-spinner" aria-hidden="true"></span><p>${label}</p></div>`}`;
      }
      case "sheet": {
        const values = state.values;
        const notes = values ? [values.clipped ? t("previewSheetClipped") : "", values.chartsOmitted ? t("previewChartsOmitted") : "", values.formulasOmitted ? t("previewFormulasOmitted") : "", values.objectsOmitted || values.workbookIncomplete ? t("previewObjectsOmitted") : ""].filter(Boolean) : [];
        return html`${state.sheets.length < 2 && !notes.length ? nothing : html`<div class="ac-preview-tools">
            ${state.sheets.length > 1 ? html`<div class="ac-preview-label"><span aria-hidden="true">${t("previewSheet")}</span>
              <aster-choice class="ac-preview-choice" .labelled=${false} .label=${t("previewSheet")}
                .options=${state.sheets.map((label, value) => ({ value, label }))} .value=${state.sheet}
                @change=${(e: Event) => loader.sheet(Number((e.target as Choice).value))}></aster-choice></div>` : nothing}
            ${notes.map(note => html`<span class="ac-preview-extent">${note}</span>`)}
          </div>`}
          ${state.failed ? html`<div class="ac-preview-body ac-preview-message"><p>${t("previewPageFailed")}</p>${download}</div>`
            : values ? html`<div class="ac-preview-body ac-preview-sheet" tabindex="0" role="region" aria-label=${state.sheets[state.sheet] ?? file.name}>${workbookView(values, state.sheets[state.sheet] ?? file.name, { empty: t("previewSheetEmpty"), chart: t("previewChart"), chartData: t("previewChartData"), category: t("previewChartCategory"), icon: (step, count) => t("previewIcon", { step, count }) })}</div>`
            : html`<div class="ac-preview-body ac-preview-message" aria-busy="true"><span class="ac-preview-spinner" aria-hidden="true"></span></div>`}`;
      }
      case "fonts":
        return html`<div class="ac-preview-body ac-preview-message"><p>${t("previewFonts")}</p>${download}</div>`;
      case "no-viewer":
        return html`<div class="ac-preview-body ac-preview-message"><p>${t("previewNoViewer")}</p>${download}</div>`;
      case "too-large":
        return html`<div class="ac-preview-body ac-preview-message"><p>${state.size !== undefined
          ? t("previewTooLarge", { size: size(state.size), limit: size(state.limit) })
          : t("previewTooLargeUnknown", { limit: size(state.limit) })}</p>${download}</div>`;
      case "unreadable": {
        const reason = { protected: "previewProtected", "old-format": "previewOldFormat", damaged: "previewDamaged" } as const;
        return html`<div class="ac-preview-body ac-preview-message"><p>${t(reason[state.reason])}</p>${download}</div>`;
      }
      case "failed":
        return html`<div class="ac-preview-body ac-preview-message"><p>${t("previewFailed")}</p>
          <div class="ac-preview-buttons"><button type="button" class="aster-button" @click=${() => loader.retry()}>${t("previewRetry")}</button>${download}</div></div>`;
    }
  }
}

/** JSON as an indented tree; objects and arrays fold. Values are only ever inserted as text. */
function jsonTree(value: unknown, t: (key: "previewItems", params: Readonly<Record<string, number>>) => string, key?: string): TemplateResult {
  const label = key === undefined ? nothing : html`<span class="ac-json-key">${JSON.stringify(key)}</span>: `;
  if (value !== null && typeof value === "object") {
    const array = Array.isArray(value);
    const items = array ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as Record<string, unknown>);
    const [open, close] = array ? ["[", "]"] : ["{", "}"];
    if (!items.length) return html`<div class="ac-json-row">${label}${open}${close}</div>`;
    return html`<details class="ac-json-node" open><summary>${label}${open}<span class="ac-json-count">${t("previewItems", { count: items.length })}</span></summary>
      ${items.map(([k, v]) => jsonTree(v, t, array ? undefined : k))}<div class="ac-json-row">${close}</div></details>`;
  }
  const kind = value === null ? "null" : typeof value;
  return html`<div class="ac-json-row">${label}<span class="ac-json-${kind}">${JSON.stringify(value)}</span></div>`;
}
