import type { View } from "@getaster/elements";
import { html, nothing, svg } from "lit-html";
import { CONVERSATION_TEXT } from "./composer.ts";
import { attachmentDetails, type ConversationDraftFile, type ConversationDraftFiles } from "./draft-files.ts";
import { isRaster } from "../rich-text/references.ts";

/** A name too wide for its place loses its middle and keeps its extension. */
export function fileName(name: string) {
  const dot = name.lastIndexOf("."), extension = dot > 0 && name.length - dot <= 8 ? name.length - dot : 0;
  const cut = name.length - extension - 4;
  if (cut < 4) return name;
  // The parts are laid out as boxes, which assistive technology reads with a gap between them.
  return html`<span class="ac-sr">${name}</span><span aria-hidden="true">${name.slice(0, cut)}</span><span aria-hidden="true">${name.slice(cut)}</span>`;
}

export function fileSize(host: Element, bytes: number): string {
  const [value, unit] = bytes < 1024 ? [bytes, "byte"] : bytes < 1024 ** 2 ? [bytes / 1024, "kilobyte"] : [bytes / 1024 ** 2, "megabyte"];
  return new Intl.NumberFormat(host.closest("[lang]")?.getAttribute("lang") || undefined, { style: "unit", unit, unitDisplay: unit === "byte" ? "long" : "short", maximumFractionDigits: 1 }).format(value);
}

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

/** Why a file is shown with a problem, in the person's words; `undefined` while it is fine. */
export function fileProblem(host: Element, files: ConversationDraftFiles, file: ConversationDraftFile): string | undefined {
  const name = file.name;
  switch (file.state) {
    case "failed":
      return CONVERSATION_TEXT.text(host, "fileFailed", { name });
    case "refused":
      switch (file.refusal) {
        case "type": return CONVERSATION_TEXT.text(host, "fileType", { name });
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
    const action = file.state === "uploading"
      ? html`<button type="button" class="ac-draft-file-action" aria-label=${CONVERSATION_TEXT.text(host, "cancelUpload", { name })}
          title=${CONVERSATION_TEXT.text(host, "cancelUpload", { name })} @click=${() => files.cancel(file.id)}>${closeIcon}</button>`
      : html`${file.state === "failed" ? html`<button type="button" class="ac-draft-file-action" aria-label=${CONVERSATION_TEXT.text(host, "retryUpload", { name })}
          title=${CONVERSATION_TEXT.text(host, "retryUpload", { name })} @click=${() => files.retry(file.id)}>${retryIcon}</button>` : nothing}
        <button type="button" class="ac-draft-file-action" aria-label=${CONVERSATION_TEXT.text(host, "removeFile", { name })}
          title=${CONVERSATION_TEXT.text(host, "removeFile", { name })} @click=${() => files.remove(file.id)}>${closeIcon}</button>`;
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

/** One announcement per file that became ready, failed or was refused since the last render, for a polite live region. */
export class FileAnnouncer {
  #seen = new Map<string, ConversationDraftFile["state"]>();
  #last = "";
  #files: ConversationDraftFiles | undefined;
  text(host: Element, files: ConversationDraftFiles): string {
    // Another session's files carry no news from the last one; what is already there is not announced.
    if (files !== this.#files) {
      this.#files = files;
      this.#last = "";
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
    if (said.length) this.#last = said.join(" ");
    return this.#last;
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
