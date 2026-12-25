import { each, type View } from "@getaster/elements";
import { html, nothing, svg, type TemplateResult } from "lit-html";
import { CONVERSATION_TEXT } from "./composer.ts";
import { attachmentDetails, type ConversationDraftFile, type ConversationDraftFiles } from "./draft-files.ts";
import { isRaster } from "../rich-text/references.ts";
import { fileName, fileSize } from "../files/format.ts";

export { fileName, fileSize };

/** The chip's details, as one run of text with the full text on hover. */
export function detailsView(file: { readonly details?: readonly string[] | undefined }): View {
  const text = attachmentDetails(file).join(" · ");
  return text ? html`<bdi class="ac-attachment-details" title=${text}>${text}</bdi>` : nothing;
}

export const previewIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8Z"/><circle cx="8" cy="8" r="2"/></svg>`;
export const downloadIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8m-3.5-3.5L8 10.5 11.5 7M3 13.5h10"/></svg>`;
export const attachIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 4.5 5.8 9.2a1.4 1.4 0 0 0 2 2l5-5a2.8 2.8 0 0 0-4-4l-5 5a4.2 4.2 0 0 0 6 6l4.2-4.2"/></svg>`;
const closeIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7"/></svg>`;
const retryIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2M12.5 2.5v2.8H9.7"/></svg>`;

const FORMATS: Readonly<Record<string, string>> = {
  "application/pdf": "PDF", "application/json": "JSON", "application/zip": "ZIP", "text/plain": "TXT", "text/csv": "CSV", "text/markdown": "MD", "text/html": "HTML",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX", "application/msword": "DOC", "application/vnd.ms-excel": "XLS", "application/vnd.ms-powerpoint": "PPT",
};

/** The types a conversation takes, as a person names them. Undefined when one has no plain name: a partial list would mislead. */
export function acceptedTypes(host: Element, accept: readonly string[] | undefined): string | undefined {
  const names = new Set<string>();
  for (const pattern of accept ?? []) {
    const p = pattern.trim().toLowerCase();
    const name = p === "image/*" ? CONVERSATION_TEXT.text(host, "fileTypeImages") : p === "video/*" ? CONVERSATION_TEXT.text(host, "fileTypeVideo") : p === "audio/*" ? CONVERSATION_TEXT.text(host, "fileTypeAudio")
      : FORMATS[p] ?? (/^\.([a-z0-9]+)$/u.exec(p) ?? /^image\/(?:x-)?([a-z0-9]+)(?:\+xml)?$/u.exec(p))?.[1]?.toUpperCase().replace(/^JPG$/u, "JPEG");
    if (!name) return undefined;
    names.add(name);
  }
  return names.size ? new Intl.ListFormat(host.closest("[lang]")?.getAttribute("lang") || undefined, { type: "conjunction" }).format(names) : undefined;
}

/** Why a file is shown with a problem, in the person's words; `undefined` while it is fine. */
export function fileProblem(host: Element, files: ConversationDraftFiles, file: ConversationDraftFile): string | undefined {
  const name = file.name;
  switch (file.state) {
    case "failed":
      return CONVERSATION_TEXT.text(host, "fileFailed", { name });
    case "refused":
      switch (file.refusal) {
        case "type": {
          const types = acceptedTypes(host, files.accept);
          return types ? CONVERSATION_TEXT.text(host, "fileTypeAccepted", { name, types }) : CONVERSATION_TEXT.text(host, "fileType", { name });
        }
        case "size": return CONVERSATION_TEXT.text(host, "fileSize", { name, size: fileSize(host, files.maxSize ?? 0) });
        case "count": return CONVERSATION_TEXT.text(host, "fileCount", { count: String(files.maxFiles ?? 0) });
        default: return file.message ?? CONVERSATION_TEXT.text(host, "fileFailed", { name });
      }
    default:
      return undefined;
  }
}

/** The measured fraction as a determinate bar; with none reported the `value` attribute is absent, which is the indeterminate bar. */
function uploadBar(host: Element, file: ConversationDraftFile): View {
  const name = file.name, fraction = file.progress;
  const label = fraction === undefined ? CONVERSATION_TEXT.text(host, "fileUploading", { name })
    : CONVERSATION_TEXT.text(host, "fileUploadingPercent", { name, percent: Math.round(fraction * 100) });
  return html`<progress class="ac-draft-file-progress" max="1" value=${fraction ?? nothing} aria-label=${label}></progress>`;
}

/** The draft's files as chips in the composer's flow, each with what can be done with it. */
export function draftFilesView(host: Element, files: ConversationDraftFiles,
  preview?: (file: ConversationDraftFile, opener: HTMLElement) => void, previewable?: (file: ConversationDraftFile) => boolean): View {
  const list = files.files.value;
  if (!list.length) return nothing;
  return html`<ul class="ac-draft-files" aria-label=${CONVERSATION_TEXT.text(host, "draftFiles")}>${list.map(file => {
    const problem = fileProblem(host, files, file);
    const name = file.name;
    const act = (label: "cancelUpload" | "retryUpload" | "removeFile", icon: TemplateResult, run: (event: MouseEvent) => void) => html`<aster-button class="ac-draft-file-button"
      .size=${"sm"} .tone=${"quiet"} .labelled=${false} .label=${CONVERSATION_TEXT.text(host, label, { name })} .icon=${icon} @click=${run}></aster-button>`;
    const remove = (event: MouseEvent) => {
      const button = event.currentTarget as HTMLElement, composer = button.closest(".ac-composer");
      files.remove(file.id);
      // The next file takes this one's place. After the last one, focus goes to the file before it, then to Attach files.
      requestAnimationFrame(() => {
        if (button.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
        const rest = composer?.querySelectorAll<HTMLElement>(".ac-draft-file-button button");
        (rest?.[rest.length - 1] ?? composer?.querySelector<HTMLElement>(".ac-compose-attach button"))?.focus();
      });
    };
    // One template for the first action in every state, so the button a person is on stays when an upload starts or ends.
    const first = file.state === "uploading" ? act("cancelUpload", closeIcon, remove)
      : file.state === "failed" ? act("retryUpload", retryIcon, () => files.retry(file.id)) : act("removeFile", closeIcon, remove);
    const action = html`${first}${file.state === "failed" ? act("removeFile", closeIcon, remove) : nothing}`;
    return html`<li class="ac-draft-file" data-state=${file.state}>
      <span class="ac-draft-file-body">${preview && file.state === "ready" && previewable?.(file)
        ? html`<button type="button" class="ac-draft-file-open" aria-haspopup="dialog" aria-label=${CONVERSATION_TEXT.text(host, "previewFile", { name })}
            title=${CONVERSATION_TEXT.text(host, "previewFile", { name })} @click=${(event: MouseEvent) => preview(file, event.currentTarget as HTMLElement)}>${attachIcon}<bdi class="ac-attachment-name">${fileName(name)}</bdi></button>`
        : html`${attachIcon}<bdi class="ac-attachment-name">${fileName(name)}</bdi>`}<bdi class="ac-attachment-size">${fileSize(host, file.size)}</bdi>${detailsView(file.attachment ?? {})}${action}</span>
      ${file.state === "uploading" ? uploadBar(host, file) : nothing}
      ${problem ? html`<span class="ac-draft-file-problem">${problem}</span>` : nothing}
    </li>`;
  })}</ul>`;
}

/** How long an announcement stays to be read before a later one may take its place, in milliseconds. */
const READING_TIME = 5000;

/** What became of each file since the last render, for a polite live region. Each message is its own element: one never replaces another still being read, and a repeated one is read again. */
export class FileAnnouncer {
  #seen = new Map<string, ConversationDraftFile["state"]>();
  #said: readonly { readonly id: number; readonly at: number; readonly text: string }[] = [];
  #count = 0;
  #files: ConversationDraftFiles | undefined;
  view(host: Element, files: ConversationDraftFiles): View {
    // Another session's files carry no news from the last one; what is already there is not announced.
    if (files !== this.#files) {
      this.#files = files;
      this.#said = [];
      this.#seen = new Map(files.files.value.map(file => [file.id, file.state]));
    }
    const said: string[] = [];
    const now = new Map<string, ConversationDraftFile["state"]>();
    for (const file of files.files.value) {
      now.set(file.id, file.state);
      if (this.#seen.get(file.id) === file.state || file.state === "uploading") continue;
      said.push(file.state === "ready" ? CONVERSATION_TEXT.text(host, "fileAdded", { name: file.name }) : fileProblem(host, files, file)!);
    }
    this.#seen = now;
    if (said.length) {
      const at = Date.now();
      this.#said = [...this.#said.filter(s => at - s.at < READING_TIME), ...said.map(text => ({ id: ++this.#count, at, text }))];
    }
    return html`${each(this.#said, s => String(s.id), s => html`<p>${s.text}</p>`)}`;
  }
}

/**
 * Takes files dropped or pasted on the composer, in the capture phase so a
 * rich editor never sees them too. Raster images going into a rich editor that
 * uploads inline images (`image` among its formats) stay with the editor.
 */
export function takeFiles(event: DragEvent | ClipboardEvent, files: ConversationDraftFiles, inline: { readonly upload: boolean; readonly images: boolean }): boolean {
  const transfer = event instanceof DragEvent ? event.dataTransfer : event.clipboardData;
  const list = [...(transfer?.files ?? [])];
  if (!list.length) return false;
  const intoEditor = !!(event.target as Element | null)?.closest?.("aster-rich-text");
  if (intoEditor && inline.upload && inline.images && list.every(isRaster)) return false;
  event.preventDefault();
  event.stopPropagation();
  files.add(list);
  return true;
}

/** Whether a drag carries files, so the drop target shows. */
export const carriesFiles = (event: DragEvent): boolean => !!event.dataTransfer?.types.includes("Files");
