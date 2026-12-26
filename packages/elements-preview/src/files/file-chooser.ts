import { AsterElement, compositeTypes as t, define, each, defineMessages, uid, type View } from "@getaster/elements";
import { effect } from "@preact/signals-core";
import { html, nothing, svg } from "lit-html";
import { fileName, fileSize, typeNames } from "./format.ts";
import { FileUploads, type UploadFile } from "./uploads.ts";

export const FILES_TEXT = defineMessages("aster.files", {
  choose: "Choose files",
  chooseOne: "Choose a file",
  drop: "or drop them here",
  dropOne: "or drop it here",
  limitSize: "Up to {size} each.",
  limitSizeOne: "Up to {size}.",
  limitCount: "Up to {count} files.",
  chosen: "Files added",
  uploading: "Uploading {name}",
  uploadingPercent: "Uploading {name}, {percent}%",
  added: "{name} added.",
  removed: "{name} removed.",
  failed: "{name} couldn’t be uploaded. Retry or remove it.",
  type: "{name} isn’t a type you can add here.",
  typeAccepted: "{name} isn’t a type you can add here. You can add: {types}.",
  typeImages: "images",
  typeVideo: "video",
  typeAudio: "audio",
  size: "{name} is larger than {size}.",
  count: "{name} wasn’t added. You can add up to {count} files.",
  countOne: "{name} wasn’t added. Only one file can be added; remove the other first.",
  cancel: "Cancel upload of {name}",
  retry: "Retry {name}",
  remove: "Remove {name}",
  cancelAction: "Cancel",
  retryAction: "Retry",
  removeAction: "Remove",
});

const fileIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5l3.5 3.5v9.5H4zM9 1.5V5h3.5"/></svg>`;
/** How long an announcement stays to be read before a later one may take its place, in milliseconds. */
const READING_TIME = 5000;
const carriesFiles = (event: DragEvent): boolean => !!event.dataTransfer?.types.includes("Files");

/**
 * Chooses files, takes files dropped on it, and lists each with its progress
 * and what can be done with it. `uploads` checks the files and hands them to
 * the application's own upload; this shows it and never sends anything itself.
 */
export class FileChooser extends AsterElement {
  static readonly tag = "aster-file-chooser";
  static readonly contract = Object.freeze({
    uploads: t.custom("FileUploads", (value): value is FileUploads<any> | undefined => value === undefined || value instanceof FileUploads, { asterType: "FileUploads" }),
    label: t.string,
    hint: t.optional(t.string),
    error: t.optional(t.string),
    disabled: t.optional(t.boolean),
  });

  readonly #uploads = this.prop<FileUploads<any> | undefined>(undefined);
  readonly #label = this.prop("");
  readonly #hint = this.prop("");
  readonly #error = this.prop("");
  readonly #disabled = this.prop(false);
  readonly #note = this.prop<((file: UploadFile<any>) => View | undefined) | undefined>(undefined);
  readonly #dropping = this.prop(false);
  readonly #said = this.prop<readonly { readonly id: number; readonly at: number; readonly text: string }[]>([]);
  readonly #id = uid("aster-file-chooser");
  #depth = 0;
  #announced = 0;
  /** The row that held focus when the view was built. */
  #focused: string | undefined;

  /** The files and how they are uploaded. */
  get uploads(): FileUploads<any> | undefined { return this.#uploads.value; }
  set uploads(v: FileUploads<any> | undefined) {
    if (v !== undefined && !(v instanceof FileUploads)) throw new TypeError("uploads must be a FileUploads");
    this.#uploads.value = v;
  }
  /** Names the group: what the files are for. */
  get label(): string { return this.#label.value; }
  set label(v: string) { this.#label.value = v ?? ""; }
  /** What to add, such as the types that are useful. The size and count limits are said after it. */
  get hint(): string { return this.#hint.value; }
  set hint(v: string) { this.#hint.value = v ?? ""; }
  /** The form's own message about the files as a whole, such as one that is required. */
  get error(): string { return this.#error.value; }
  set error(v: string) { this.#error.value = v ?? ""; }
  /** Takes no more files and offers no actions, as while the form is being sent. Default `false`. */
  get disabled(): boolean { return this.#disabled.value; }
  set disabled(v: boolean) { this.#disabled.value = !!v; }
  /** Something to show under a file, such as the result of a scan. */
  get note(): ((file: UploadFile<any>) => View | undefined) | undefined { return this.#note.value; }
  set note(v: ((file: UploadFile<any>) => View | undefined) | undefined) {
    if (v !== undefined && typeof v !== "function") throw new TypeError("note must be a function");
    this.#note.value = v;
  }

  /** Focuses the first file with a problem, or the button that chooses files. */
  override focus(options?: FocusOptions): void {
    (this.querySelector<HTMLElement>("[data-state=failed] button, [data-state=refused] button") ?? this.#chooser())?.focus(options);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    let seen: Map<string, string> | undefined, of: unknown;
    this.onDisconnect(effect(() => {
      const uploads = this.#uploads.value, files = uploads?.files.value ?? [];
      const now = new Map(files.map(file => [file.id, file.state] as const));
      // What is already listed when the uploads are set is not news.
      const said = of === uploads && seen ? files.filter(f => f.state !== "uploading" && seen!.get(f.id) !== f.state).map(f => this.#problem(f) ?? FILES_TEXT.text(this, "added", { name: f.name })) : [];
      seen = now; of = uploads;
      if (said.length) this.#say(said.join(" "));
    }));
  }

  /** Each message is its own element: one never replaces another still being read, and a repeated one is read again. */
  #say(text: string): void {
    const at = Date.now();
    this.#said.value = [...this.#said.peek().filter(s => at - s.at < READING_TIME), { id: ++this.#announced, at, text }];
  }

  /** An upload that ends replaces Cancel; focus that was on it stays on the row. */
  protected override updated(): void {
    const id = this.#focused;
    if (id === undefined || this.querySelector(":focus")) return;
    this.#focused = undefined;
    this.#rowOf(id)?.querySelector<HTMLElement>("button")?.focus();
  }

  #rowOf(id: string): HTMLElement | undefined { return [...this.querySelectorAll<HTMLElement>(".aster-file-row")].find(el => el.dataset.file === id); }
  #chooser(): HTMLElement | null { return this.querySelector<HTMLElement>(".aster-file-choose"); }
  #single(): boolean { return this.#uploads.value?.maxFiles === 1; }

  #problem(file: UploadFile): string | undefined {
    const name = file.name;
    if (file.state === "failed") return FILES_TEXT.text(this, "failed", { name });
    if (file.state !== "refused") return undefined;
    switch (file.refusal) {
      case "type": {
        const types = typeNames(this, this.#uploads.value?.accept, { images: FILES_TEXT.text(this, "typeImages"), video: FILES_TEXT.text(this, "typeVideo"), audio: FILES_TEXT.text(this, "typeAudio") });
        return types ? FILES_TEXT.text(this, "typeAccepted", { name, types }) : FILES_TEXT.text(this, "type", { name });
      }
      case "size": return FILES_TEXT.text(this, "size", { name, size: fileSize(this, this.#uploads.value?.maxSize ?? 0) });
      case "count": return this.#single() ? FILES_TEXT.text(this, "countOne", { name }) : FILES_TEXT.text(this, "count", { name, count: this.#uploads.value?.maxFiles ?? 0 });
      default: return file.message ?? FILES_TEXT.text(this, "failed", { name });
    }
  }

  /** Runs a row's action and keeps focus near it: on the same row, else the next one, else the chooser. */
  #act(file: UploadFile, run: (uploads: FileUploads<any>) => void): void {
    const uploads = this.#uploads.peek();
    if (!uploads || this.#disabled.peek()) return;
    const index = uploads.files.peek().findIndex(f => f.id === file.id);
    run(uploads);
    const rest = uploads.files.peek();
    if (!rest.some(f => f.id === file.id)) this.#say(FILES_TEXT.text(this, "removed", { name: file.name }));
    const next = rest[Math.min(index, rest.length - 1)];
    requestAnimationFrame(() => {
      const row = next && this.#rowOf(next.id);
      (row?.querySelector<HTMLElement>("button") ?? this.#chooser())?.focus();
    });
  }

  #drop(event: DragEvent): void {
    if (!carriesFiles(event)) return;
    // Taken even when nothing may be added: the browser would leave the page to open the file.
    event.preventDefault();
    this.#depth = 0; this.#dropping.value = false;
    const files = [...(event.dataTransfer?.files ?? [])];
    if (!this.#disabled.peek()) this.#uploads.peek()?.add(files);
  }

  #row(file: UploadFile): View {
    const name = file.name, problem = this.#problem(file), disabled = this.#disabled.value;
    const action = (label: "cancel" | "retry" | "remove", run: (uploads: FileUploads<any>) => void) => html`<button type="button" class="aster-button" data-size="sm" data-tone="quiet"
      ?disabled=${disabled} aria-label=${FILES_TEXT.text(this, label, { name })} @click=${() => this.#act(file, run)}>${FILES_TEXT.text(this, `${label}Action`)}</button>`;
    const percent = file.progress === undefined ? undefined : Math.round(file.progress * 100);
    const note = this.#note.value?.(file);
    return html`<li class="aster-file-row" data-file=${file.id} data-state=${file.state}>
      <span class="aster-file-main">${fileIcon}<bdi class="aster-file-name" title=${name}>${fileName(name, "aster-sr-only")}</bdi><bdi class="aster-file-size">${fileSize(this, file.size)}</bdi></span>
      <span class="aster-file-actions">${file.state === "uploading" ? action("cancel", uploads => uploads.cancel(file.id))
        : html`${file.state === "failed" ? action("retry", uploads => uploads.retry(file.id)) : nothing}${action("remove", uploads => uploads.remove(file.id))}`}</span>
      ${file.state === "uploading" ? html`<progress class="aster-file-progress" max="1" value=${file.progress ?? nothing}
        aria-label=${percent === undefined ? FILES_TEXT.text(this, "uploading", { name }) : FILES_TEXT.text(this, "uploadingPercent", { name, percent })}></progress>` : nothing}
      ${problem ? html`<p class="aster-error">${problem}</p>` : nothing}
      ${note ? html`<div class="aster-file-note">${note}</div>` : nothing}
    </li>`;
  }

  protected render(): View {
    const uploads = this.#uploads.value, files = uploads?.files.value ?? [];
    this.#focused = this.querySelector<HTMLElement>(".aster-file-row:has(:focus)")?.dataset.file;
    const disabled = this.#disabled.value || !uploads, single = this.#single();
    const { maxSize, maxFiles } = uploads ?? {};
    const limits = [
      maxSize === undefined ? "" : FILES_TEXT.text(this, single ? "limitSizeOne" : "limitSize", { size: fileSize(this, maxSize) }),
      maxFiles === undefined || single ? "" : FILES_TEXT.text(this, "limitCount", { count: maxFiles }),
    ];
    const hint = [this.#hint.value, ...limits].filter(Boolean).join(" ");
    const error = this.#error.value;
    const described = [error ? `${this.#id}-error` : "", hint ? `${this.#id}-hint` : ""].filter(Boolean).join(" ") || nothing;
    return html`<div class="aster-file-chooser" role="group" aria-labelledby=${`${this.#id}-label`} ?data-dropping=${this.#dropping.value} ?data-disabled=${disabled}
      @dragenter=${(e: DragEvent) => { if (carriesFiles(e) && !disabled) { this.#depth++; this.#dropping.value = true; } }}
      @dragover=${(e: DragEvent) => { if (!carriesFiles(e)) return; e.preventDefault(); e.dataTransfer!.dropEffect = disabled ? "none" : "copy"; }}
      @dragleave=${(e: DragEvent) => { if (carriesFiles(e) && --this.#depth <= 0) { this.#depth = 0; this.#dropping.value = false; } }}
      @drop=${(e: DragEvent) => this.#drop(e)}>
      <span class="aster-field-label" id=${`${this.#id}-label`}>${this.#label.value}</span>
      <div class="aster-file-drop">
        <input type="file" hidden tabindex="-1" aria-hidden="true" ?multiple=${!single} accept=${uploads?.accept?.join(",") ?? nothing}
          @change=${(e: Event) => { const input = e.currentTarget as HTMLInputElement; this.#uploads.peek()?.add([...(input.files ?? [])]); input.value = ""; }}>
        <button type="button" class="aster-button aster-file-choose" ?disabled=${disabled} aria-describedby=${described}
          @click=${() => this.querySelector<HTMLInputElement>("input[type=file]")?.click()}>${FILES_TEXT.text(this, single ? "chooseOne" : "choose")}</button>
        <span class="aster-file-or">${FILES_TEXT.text(this, single ? "dropOne" : "drop")}</span>
      </div>
      ${hint ? html`<p class="aster-hint" id=${`${this.#id}-hint`}>${hint}</p>` : nothing}
      ${error ? html`<p class="aster-error" id=${`${this.#id}-error`} role="alert">${error}</p>` : nothing}
      ${files.length ? html`<ul class="aster-file-list" aria-label=${FILES_TEXT.text(this, "chosen")}>${files.map(file => this.#row(file))}</ul>` : nothing}
      <div class="aster-sr-only" role="status" aria-atomic="false">${each(this.#said.value, s => String(s.id), s => html`<p>${s.text}</p>`)}</div>
    </div>`;
  }
}

define(FileChooser.tag, FileChooser);
