import { computed, signal, type ReadonlySignal } from "@preact/signals-core";

/** How files are taken and stored. The application moves the bytes; `FileUploads` tracks each file. */
export interface FileUploadOptions<T = unknown> {
  /**
   * Stores one file and returns what the application refers to it by. Report
   * progress as a fraction from 0 to 1 when it is known. Reject when `signal`
   * aborts: the person cancelled or removed the file. Reject with a
   * `FileRefusedError` for a file sending again won't help.
   */
  readonly upload: (file: File, request: FileUploadRequest) => Promise<T>;
  /** Types a file may have: MIME types (`image/png`), wildcards (`image/*`) or extensions (`.pdf`). Default: any. */
  readonly accept?: readonly string[] | undefined;
  /** The largest file, in bytes. */
  readonly maxSize?: number | undefined;
  /** How many files may be held. */
  readonly maxFiles?: number | undefined;
  /** The application's own rule: a message refuses the file, `undefined` takes it. Runs after the checks above. */
  readonly check?: ((file: File, files: readonly UploadFile<T>[]) => string | undefined) | undefined;
  /**
   * Lets the application delete an upload that is no longer used: a file this
   * list uploaded and the person then removed. Best effort: it isn't called
   * when the page closes, and a failure is ignored, so the application's
   * storage policy must also clear unused uploads. Never called for a file
   * given to `addStored`.
   */
  readonly discard?: ((attachment: T) => unknown) | undefined;
}

export interface FileUploadRequest {
  /**
   * Names this file's upload across retries, so the host can store it once:
   * it stays the same for every `upload` call of one file, including a retry,
   * and differs for each file added, even from the same `File`. Opaque; it is
   * safe as a header value.
   */
  readonly attempt: string;
  readonly signal: AbortSignal;
  readonly progress: (fraction: number) => void;
}

/** Why a file was refused: before uploading, or by the service (`"service"`). */
export type FileRefusal = "type" | "size" | "count" | "check" | "service";

/** A file that is stored already. */
export interface StoredFile<T = unknown> {
  readonly name: string;
  /** In bytes. */
  readonly size: number;
  readonly type: string;
  readonly attachment: T;
}

/** One file being taken. */
export interface UploadFile<T = unknown> {
  readonly id: string;
  /** The file chosen; absent for one that was already stored. */
  readonly file?: File;
  readonly name: string;
  readonly size: number;
  readonly type: string;
  /** A `failed` file can be retried; a `refused` one can only be removed. */
  readonly state: "uploading" | "ready" | "failed" | "refused";
  /** From 0 to 1 while uploading, when the upload reports it. */
  readonly progress?: number;
  readonly refusal?: FileRefusal;
  /** The message of a `check` or `service` refusal, written for the person. */
  readonly message?: string;
  /** What the upload failed with; not shown as it is. */
  readonly error?: unknown;
  /** Once ready: what `upload` returned. */
  readonly attachment?: T;
  /** Given to `addStored`: something saved already refers to it, so removing it here deletes nothing. */
  readonly saved?: true;
}

/** Rejecting an upload with this refuses the file for good, with a message for the person. Any other rejection can be retried. */
export class FileRefusedError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "FileRefusedError";
  }
}

let counter = 0;

/** Files a person adds, each uploaded as it is added. DOM-free. */
export class FileUploads<T = unknown> {
  readonly #options: FileUploadOptions<T>;
  readonly #closed: AbortSignal | undefined;
  readonly #files = signal<readonly UploadFile<T>[]>([]);
  readonly #uploads = new Map<string, AbortController>();
  /** One per entry, minted when it is added, so a retry names the same upload. */
  readonly #attempts = new Map<string, string>();
  readonly files: ReadonlySignal<readonly UploadFile<T>[]> = this.#files;
  /** Some file is still uploading. */
  readonly uploading = computed(() => this.#files.value.some(f => f.state === "uploading"));
  /** Every file is ready: none is uploading, failed or refused. */
  readonly settled = computed(() => this.#files.value.every(f => f.state === "ready"));
  /** What the uploads returned, in the order added. */
  readonly attachments = computed(() => this.#files.value.flatMap(f => f.attachment !== undefined ? [f.attachment] : []));

  /** `closed` stops every upload and takes no more files once it aborts. */
  constructor(options: FileUploadOptions<T>, closed?: AbortSignal) {
    this.#options = options; this.#closed = closed;
    closed?.addEventListener("abort", () => { for (const upload of this.#uploads.values()) upload.abort(); }, { once: true });
  }

  get accept(): readonly string[] | undefined { return this.#options.accept; }
  get maxSize(): number | undefined { return this.#options.maxSize; }
  get maxFiles(): number | undefined { return this.#options.maxFiles; }

  /** Checks and starts uploading each file. Refused files stay in the list, with why, until removed. */
  add(files: Iterable<File>): void {
    if (this.#closed?.aborted) return;
    for (const file of files) {
      const entry: UploadFile<T> = { id: `file:${++counter}`, file, name: file.name, size: file.size, type: file.type, state: "uploading" };
      const refusal = this.#refusal(file);
      if (refusal) {
        this.#files.value = [...this.#files.peek(), { ...entry, state: "refused", ...refusal }];
        continue;
      }
      this.#attempts.set(entry.id, crypto.randomUUID());
      this.#files.value = [...this.#files.peek(), entry];
      this.#upload(entry.id);
    }
  }

  /**
   * Lists files already saved with a record, as ready. Removing one only takes
   * it out of `attachments`; the application deletes it once the record is saved
   * without it.
   */
  addStored(files: readonly StoredFile<T>[]): void { this.#list(files, true); }

  /** Lists this form's own unsubmitted uploads again, as ready. Removing one offers it to `discard`. */
  protected relist(files: readonly StoredFile<T>[]): void { this.#list(files, false); }

  #list(files: readonly StoredFile<T>[], saved: boolean): void {
    if (this.#closed?.aborted) return;
    this.#files.value = [...this.#files.peek(), ...files.map(({ name, size, type, attachment }): UploadFile<T> =>
      ({ id: `file:${++counter}`, name, size, type, attachment, state: "ready", progress: 1, ...(saved ? { saved } : {}) }))];
  }

  /** Stops an upload and removes the file. */
  cancel(id: string): void { this.remove(id); }

  /** Removes a file, stopping its upload if one is running; a ready file's upload is offered to `discard`, unless it was saved already. */
  remove(id: string): void {
    const file = this.#files.peek().find(f => f.id === id);
    this.#uploads.get(id)?.abort();
    this.#uploads.delete(id);
    this.#attempts.delete(id);
    this.#files.value = this.#files.peek().filter(f => f.id !== id);
    if (file?.attachment !== undefined && !file.saved) this.discard([file.attachment]);
  }

  /** Offers uploads that are no longer used to the application's `discard`. */
  discard(attachments: readonly T[]): void {
    const discard = this.#options.discard;
    if (!discard) return;
    for (const attachment of attachments) {
      try { void Promise.resolve(discard(attachment)).catch(() => {}); } catch { /* the application's storage policy keeps it */ }
    }
  }

  /** Uploads a failed file again. */
  retry(id: string): void {
    const file = this.#files.peek().find(f => f.id === id);
    if (!file?.file || file.state !== "failed" || this.#closed?.aborted) return;
    this.#update(id, { state: "uploading", progress: undefined, error: undefined });
    this.#upload(id);
  }

  /** Empties the list, stopping uploads. Stored files are kept: use it once they belong to what was submitted. */
  clear(): void {
    for (const upload of this.#uploads.values()) upload.abort();
    this.#uploads.clear();
    this.#attempts.clear();
    this.#files.value = [];
  }

  #refusal(file: File): Pick<UploadFile<T>, "refusal" | "message"> | undefined {
    const { accept, maxSize, maxFiles, check } = this.#options;
    if (accept?.length && !accept.some(pattern => matches(pattern, file))) return { refusal: "type" };
    if (maxSize !== undefined && file.size > maxSize) return { refusal: "size" };
    const held = this.#files.peek().filter(f => f.state !== "refused").length;
    if (maxFiles !== undefined && held >= maxFiles) return { refusal: "count" };
    const message = check?.(file, this.#files.peek());
    return message === undefined ? undefined : { refusal: "check", message };
  }

  #upload(id: string): void {
    const entry = this.#files.peek().find(f => f.id === id)!;
    const controller = new AbortController();
    this.#uploads.set(id, controller);
    const current = () => this.#uploads.get(id) === controller && !controller.signal.aborted;
    Promise.resolve()
      .then(() => {
        // The file may have been removed since; then nothing is sent, and the rejection below is ignored.
        if (!current()) throw controller.signal.reason;
        return this.#options.upload(entry.file!, {
          attempt: this.#attempts.get(id)!,
          signal: controller.signal,
          progress: fraction => { if (current() && Number.isFinite(fraction)) this.#update(id, { progress: Math.min(1, Math.max(0, fraction)) }); },
        });
      })
      .then(
        attachment => { if (current()) this.#update(id, { state: "ready", progress: 1, attachment }); },
        error => {
          if (!current()) return;
          this.#update(id, error instanceof FileRefusedError
            ? { state: "refused", refusal: "service", message: error.message, progress: undefined, error }
            : { state: "failed", error });
        },
      )
      .finally(() => { if (this.#uploads.get(id) === controller) this.#uploads.delete(id); });
  }

  /** `undefined` in `change` removes that property. */
  #update(id: string, change: { readonly [K in keyof UploadFile<T>]?: UploadFile<T>[K] | undefined }): void {
    this.#files.value = this.#files.peek().map(f => {
      if (f.id !== id) return f;
      const next: Record<string, unknown> = { ...f, ...change };
      for (const [name, value] of Object.entries(change)) if (value === undefined) delete next[name];
      return next as unknown as UploadFile<T>;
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
