import { FileUploads, type FileRefusal, type FileUploadOptions, type FileUploadRequest, type UploadFile } from "../files/uploads.ts";

/** A file sent with an entry. */
export interface ConversationAttachment {
  /**
   * A public `https:` URL, or a reference in a scheme the composer's
   * `attachments.referenceSchemes` allows, resolved by `attachments.resolve`.
   */
  readonly reference: string;
  readonly name: string;
  /** In bytes. */
  readonly size?: number;
  readonly type?: string;
  /**
   * Plain text shown after the size in the chip and in the preview, such as a
   * pre-formatted size, a page count or a scan result. Shown as text, never
   * markup; blank and non-string values are ignored and long ones are
   * shortened in the chip. Leave `size` out to show only this text.
   */
  readonly details?: readonly string[];
  /**
   * A smaller copy for the preview to show, such as a reduced image of a large
   * capture, referred to the same way as `reference`. The preview decides
   * whether it can show the file from this copy's type and size; Download
   * always fetches the original.
   */
  readonly preview?: { readonly reference: string; readonly type?: string; readonly size?: number };
}

/** How a conversation's drafts take files. The application uploads; the session tracks each file until it is sent. */
export interface ConversationFileOptions extends Omit<FileUploadOptions<ConversationAttachment>, "upload"> {
  /**
   * Stores one file and returns what an entry refers to it by. Report
   * progress as a fraction from 0 to 1 when it is known. Reject when
   * `signal` aborts: the person cancelled, removed the file or closed the
   * conversation. Reject with a `FileRefusedError` for a file sending again won't help.
   */
  readonly upload: (file: File, request: ConversationUploadRequest) => Promise<ConversationAttachment>;
}

export interface ConversationUploadRequest extends FileUploadRequest {
  readonly scope: string;
}

/** Why a file was refused. */
export type ConversationFileRefusal = FileRefusal;

/** A file in the draft. */
export type ConversationDraftFile = UploadFile<ConversationAttachment>;

/** The text details of an attachment: strings only, trimmed, blanks dropped. */
export function attachmentDetails(file: { readonly details?: readonly string[] | undefined }): string[] {
  const list: unknown = file.details;
  return Array.isArray(list) ? list.flatMap(item => typeof item === "string" && item.trim() ? [item.trim()] : []) : [];
}

/** The files of one conversation draft. DOM-free. */
export class ConversationDraftFiles extends FileUploads<ConversationAttachment> {
  constructor(options: ConversationFileOptions, scope: string, closed: AbortSignal) {
    super({
      upload: (file, request) => options.upload(file, { ...request, scope }),
      get accept() { return options.accept; },
      get maxSize() { return options.maxSize; },
      get maxFiles() { return options.maxFiles; },
      get check() { return options.check; },
      get discard() { return options.discard; },
    }, closed);
  }

  /** Puts uploads back in the draft as ready files, as when an unsent reply returns to the editor. */
  restore(attachments: readonly ConversationAttachment[]): void {
    this.relist(attachments.map(attachment => ({ name: attachment.name, size: attachment.size ?? 0, type: attachment.type ?? "", attachment })));
  }

  #kept: () => ReadonlySet<string> = () => new Set();
  /** Uploads the provider names, by reference, are in use elsewhere and never reach `discard`. */
  keep(provider: () => ReadonlySet<string>): void { this.#kept = provider; }

  /** Offers uploads the draft no longer uses to the application's `discard`. */
  override discard(attachments: readonly ConversationAttachment[]): void {
    const kept = this.#kept();
    super.discard(attachments.filter(attachment => !kept.has(attachment.reference)));
  }
}
