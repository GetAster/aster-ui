import { computed, signal, type ReadonlySignal } from "@preact/signals-core";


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
export interface ConversationFileOptions {
  /**
   * Stores one file and returns what an entry refers to it by. Report
   * progress as a fraction from 0 to 1 when it is known. Reject when
   * `signal` aborts: the person cancelled, removed the file or closed the
   * conversation.
   */
  readonly upload: (file: File, request: ConversationUploadRequest) => Promise<ConversationAttachment>;
  /** Types a file may have: MIME types (`image/png`), wildcards (`image/*`) or extensions (`.pdf`). Default: any. */
  readonly accept?: readonly string[];
  /** The largest file, in bytes. */
  readonly maxSize?: number;
  /** How many files one message may carry. */
  readonly maxFiles?: number;
  /** The application's own rule: a message refuses the file, `undefined` takes it. Runs after the checks above. */
  readonly check?: (file: File, files: readonly ConversationDraftFile[]) => string | undefined;
  /**
   * Lets the application delete an upload the draft no longer uses: a ready
   * file removed from the draft, or the files of an unsent reply discarded.
   * Never called for a file that reached an entry. Without it, unused uploads
   * are the application's storage policy's concern.
   */
  readonly discard?: (attachment: ConversationAttachment) => unknown;
}

export interface ConversationUploadRequest {
  readonly scope: string;
  /**
   * Names this file's upload across retries, so the host can stage it once:
   * it stays the same for every `upload` call of one file in the draft,
   * including a retry, and differs for each file added, even from the same
   * `File`. Opaque, and not the send key; it is safe as a header value.
   */
  readonly attempt: string;
  readonly signal: AbortSignal;
  readonly progress: (fraction: number) => void;
}

/** Why a file was refused before it was uploaded. */
export type ConversationFileRefusal = "type" | "size" | "count" | "check";

/** A file in the draft. */
export interface ConversationDraftFile {
  readonly id: string;
  /** The file chosen; absent for a file returned to the draft already uploaded. */
  readonly file?: File;
  readonly name: string;
  readonly size: number;
  readonly type: string;
  /** `refused` files were never uploaded; `failed` ones can be retried. */
  readonly state: "uploading" | "ready" | "failed" | "refused";
  /** From 0 to 1 while uploading, when the upload reports it. */
  readonly progress?: number;
  readonly refusal?: ConversationFileRefusal;
  /** The application's message for a `check` refusal. */
  readonly message?: string;
  /** What the upload failed with; not shown as it is. */
  readonly error?: unknown;
  /** Once ready: what the entry will refer to. */
  readonly attachment?: ConversationAttachment;
}

/** The text details of an attachment: strings only, trimmed, blanks dropped. */
export function attachmentDetails(file: { readonly details?: readonly string[] | undefined }): string[] {
  const list: unknown = file.details;
  return Array.isArray(list) ? list.flatMap(item => typeof item === "string" && item.trim() ? [item.trim()] : []) : [];
}

let counter = 0;

/** The files of one conversation draft. DOM-free. */
export class ConversationDraftFiles {
  readonly #options: ConversationFileOptions;
  readonly #scope: string;
  readonly #closed: AbortSignal;
  readonly #files = signal<readonly ConversationDraftFile[]>([]);
  readonly #uploads = new Map<string, AbortController>();
  /** One per entry, minted when it is added, so a retry names the same upload. */
  readonly #attempts = new Map<string, string>();
  readonly files: ReadonlySignal<readonly ConversationDraftFile[]> = this.#files;
  /** Some file is still uploading. */
  readonly uploading = computed(() => this.#files.value.some(f => f.state === "uploading"));
  /** Every file is ready, so the draft may be sent with them. */
  readonly settled = computed(() => this.#files.value.every(f => f.state === "ready"));
  /** What the files are sent as, in the order added. */
  readonly attachments = computed(() => this.#files.value.flatMap(f => f.attachment ? [f.attachment] : []));
  readonly accept: readonly string[] | undefined;
  readonly maxSize: number | undefined;
  readonly maxFiles: number | undefined;

  constructor(options: ConversationFileOptions, scope: string, closed: AbortSignal) {
    this.#options = options; this.#scope = scope; this.#closed = closed;
    this.accept = options.accept; this.maxSize = options.maxSize; this.maxFiles = options.maxFiles;
    closed.addEventListener("abort", () => { for (const upload of this.#uploads.values()) upload.abort(); }, { once: true });
  }

  /** Checks and starts uploading each file. Refused files stay in the list, with why, until removed. */
  add(files: Iterable<File>): void {
    if (this.#closed.aborted) return;
    for (const file of files) {
      const entry: ConversationDraftFile = { id: `file:${++counter}`, file, name: file.name, size: file.size, type: file.type, state: "uploading" };
      this.#attempts.set(entry.id, crypto.randomUUID());
      const refusal = this.#refusal(file);
      if (refusal) {
        this.#files.value = [...this.#files.peek(), { ...entry, state: "refused", ...refusal }];
        continue;
      }
      this.#files.value = [...this.#files.peek(), entry];
      this.#upload(entry.id);
    }
  }

  /** Stops an upload and removes the file. */
  cancel(id: string): void { this.remove(id); }

  /** Removes a file, stopping its upload if one is running; a ready file's upload is offered to `discard`. */
  remove(id: string): void {
    const file = this.#files.peek().find(f => f.id === id);
    this.#uploads.get(id)?.abort();
    this.#uploads.delete(id);
    this.#attempts.delete(id);
    this.#files.value = this.#files.peek().filter(f => f.id !== id);
    if (file?.attachment) this.discard([file.attachment]);
  }

  /** Puts uploads back in the draft as ready files, as when an unsent reply returns to the editor. */
  restore(attachments: readonly ConversationAttachment[]): void {
    if (this.#closed.aborted) return;
    const back = attachments.map((attachment): ConversationDraftFile => ({
      id: `file:${++counter}`, name: attachment.name, size: attachment.size ?? 0, type: attachment.type ?? "", state: "ready", progress: 1, attachment,
    }));
    this.#files.value = [...this.#files.peek(), ...back];
  }

  #kept: () => ReadonlySet<string> = () => new Set();
  /** Uploads the provider names, by reference, are in use elsewhere and never reach `discard`. */
  keep(provider: () => ReadonlySet<string>): void { this.#kept = provider; }

  /** Offers uploads the draft no longer uses to the application's `discard`. */
  discard(attachments: readonly ConversationAttachment[]): void {
    const discard = this.#options.discard;
    if (!discard) return;
    const kept = this.#kept();
    for (const attachment of attachments) {
      if (kept.has(attachment.reference)) continue;
      try { void Promise.resolve(discard(attachment)).catch(() => {}); } catch { /* the application's storage policy keeps it */ }
    }
  }

  /** Uploads a failed file again. */
  retry(id: string): void {
    const file = this.#files.peek().find(f => f.id === id);
    if (!file?.file || file.state !== "failed" || this.#closed.aborted) return;
    this.#update(id, { state: "uploading", progress: undefined, error: undefined });
    this.#upload(id);
  }

  /** Empties the list, stopping uploads. */
  clear(): void {
    for (const upload of this.#uploads.values()) upload.abort();
    this.#uploads.clear();
    this.#attempts.clear();
    this.#files.value = [];
  }

  #refusal(file: File): Pick<ConversationDraftFile, "refusal" | "message"> | undefined {
    const { accept, maxSize, maxFiles, check } = this.#options;
    if (accept?.length && !accept.some(pattern => matches(pattern, file))) return { refusal: "type" };
    if (maxSize !== undefined && file.size > maxSize) return { refusal: "size" };
    const counted = this.#files.peek().filter(f => f.state !== "refused").length;
    if (maxFiles !== undefined && counted >= maxFiles) return { refusal: "count" };
    const message = check?.(file, this.#files.peek());
    return message === undefined ? undefined : { refusal: "check", message };
  }

  #upload(id: string): void {
    const entry = this.#files.peek().find(f => f.id === id)!;
    const controller = new AbortController();
    this.#uploads.set(id, controller);
    const current = () => this.#uploads.get(id) === controller && !controller.signal.aborted;
    Promise.resolve()
      .then(() => this.#options.upload(entry.file!, {
        scope: this.#scope,
        attempt: this.#attempts.get(id)!,
        signal: controller.signal,
        progress: fraction => { if (current() && Number.isFinite(fraction)) this.#update(id, { progress: Math.min(1, Math.max(0, fraction)) }); },
      }))
      .then(
        attachment => { if (current()) this.#update(id, { state: "ready", progress: 1, attachment }); },
        error => { if (current()) this.#update(id, { state: "failed", error }); },
      )
      .finally(() => { if (this.#uploads.get(id) === controller) this.#uploads.delete(id); });
  }

  /** `undefined` in `change` removes that property. */
  #update(id: string, change: { readonly [K in keyof ConversationDraftFile]?: ConversationDraftFile[K] | undefined }): void {
    this.#files.value = this.#files.peek().map(f => {
      if (f.id !== id) return f;
      const next: Record<string, unknown> = { ...f, ...change };
      for (const [name, value] of Object.entries(change)) if (value === undefined) delete next[name];
      return next as unknown as ConversationDraftFile;
    });
  }
}

function matches(pattern: string, file: File): boolean {
  const p = pattern.trim().toLowerCase();
  if (p.startsWith(".")) return file.name.toLowerCase().endsWith(p);
  const type = file.type.toLowerCase();
  if (p.endsWith("/*")) return type.startsWith(p.slice(0, -1));
  return type === p;
}
