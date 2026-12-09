import { canDisplayResolved, isRaster, type RichTextAttachments, type RichTextReferenceKind } from "./references.ts";

interface Preview {
  readonly result: Promise<string | Blob>;
  users: number;
  ownedUrl?: string;
  failed?: true;
}

/** Shares resolved data within one document and keeps object URLs tied to live views. */
export class ReferencePreviews {
  readonly #lifetime = new AbortController();
  readonly #entries = new Map<string, Preview>();

  constructor(readonly policy?: RichTextAttachments) {}

  acquire(reference: string, kind: RichTextReferenceKind): {
    readonly failed: boolean;
    readonly url: Promise<string>;
    release(): void;
  } {
    const key = `${kind}:${reference}`;
    const signal = this.#lifetime.signal;
    let entry = this.#entries.get(key);
    if (!entry) {
      const created: Preview = {
        users: 0,
        result: Promise.resolve().then(() => {
          signal.throwIfAborted();
          return this.policy?.resolve?.(reference, { signal, kind });
        }).then(value => {
          if (typeof value === "string" && canDisplayResolved(value, kind)) return value;
          if (value instanceof Blob && (kind !== "image" || isRaster(value))) return value;
          throw new Error("This attachment could not be opened.");
        }).catch((error: unknown) => {
          const aborted = signal.aborted
            || (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError");
          if (kind === "image" && !aborted) {
            // Keep the unavailable state when a widget is drawn again.
            created.failed = true;
            throw new Error("This attachment could not be opened.");
          }
          this.#entries.delete(key);
          throw error;
        }),
      };
      entry = created;
      this.#entries.set(key, created);
    }
    const preview = entry;
    preview.users++;
    let released = false;
    return {
      failed: preview.failed === true,
      url: preview.result.then(value => {
        signal.throwIfAborted();
        if (released) throw new DOMException("Attachment view closed.", "AbortError");
        if (typeof value === "string") return value;
        const blob = kind === "link" ? new Blob([value], { type: "application/octet-stream" }) : value;
        return preview.ownedUrl ??= URL.createObjectURL(blob);
      }),
      release: () => {
        if (released) return;
        released = true;
        if (--preview.users === 0) this.#revoke(preview);
      },
    };
  }

  dispose(): void {
    this.#lifetime.abort();
    for (const preview of this.#entries.values()) this.#revoke(preview);
    this.#entries.clear();
  }

  #revoke(preview: Preview): void {
    if (!preview.ownedUrl) return;
    URL.revokeObjectURL(preview.ownedUrl);
    delete preview.ownedUrl;
  }
}

export async function openAttachment(previews: ReferencePreviews, reference: string, label: string, document: Document): Promise<string | undefined> {
  const preview = previews.acquire(reference, "link");
  try {
    const url = await preview.url;
    if (!/^blob:/iu.test(url)) {
      preview.release();
      return url;
    }
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.rel = "noopener noreferrer";
    anchor.download = label;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    // Let the browser complete download dispatch before revoking an owned URL.
    setTimeout(preview.release, 1000);
  } catch (error) {
    preview.release();
    throw error;
  }
}
