import { Leaf, Plot, Slice, type ChangeSet, type Token } from "wordgard/doc";
import { Decoration, Widget, Wordgard } from "wordgard/editor";
import { history } from "wordgard/history";
import { GardState, type Transaction } from "wordgard/state";
import { Image, ImageAlt, Link, Paragraph } from "wordgard/types";
import type { MessageParams, Messages } from "@getaster/data";
import { RICH_TEXT_TEXT } from "./text.ts";
import { imagePreview, ImagePreviewFailures } from "./image-preview.ts";
import { openAttachment, ReferencePreviews } from "./previews.ts";
import { isRaster, referenceType, type RichTextAttachments, type RichTextReferenceKind } from "./references.ts";
import type { RichTextFormat } from "./settings.ts";

export interface AttachmentStatus {
  readonly message: string;
  readonly busy: boolean;
  readonly href?: string;
}

interface Anchor {
  from: number;
  to: number;
}

interface MediaItem {
  readonly kind: RichTextReferenceKind;
  readonly label: string;
  readonly reference: string;
}

function labelOfImage(leaf: { readonly marks: readonly { readonly type: unknown; readonly value: unknown }[] }): string {
  return String(leaf.marks.find(mark => mark.type === ImageAlt)?.value ?? "");
}

export function richMedia(formats: readonly RichTextFormat[], policy: RichTextAttachments | undefined,
  report: (status: AttachmentStatus) => void, reportFailures: (count: number) => void, messages: () => Messages | undefined) {
  const text = (key: keyof typeof RICH_TEXT_TEXT.defaults, params?: MessageParams) => RICH_TEXT_TEXT.in(messages(), key, params);
  const previews = new ReferencePreviews(policy);
  const images = formats.includes("image");
  const links = formats.includes("link");
  const jobs = new Map<AbortController, Anchor>();
  const views = new WeakMap<HTMLElement, ReturnType<ReferencePreviews["acquire"]>>();
  const imageViews = new WeakMap<HTMLElement, ReturnType<typeof imagePreview>>();
  let disposed = false;
  const failures = new ImagePreviewFailures(reportFailures);
  let dialogAnchor: Anchor | undefined;

  const status = (message: string, href?: string) => {
    if (!disposed) report({ message, busy: jobs.size > 0, ...(href ? { href } : {}) });
  };
  const imageView = Widget.define<{ reference: string; alt: string }>({
    eq: (left, right) => left.reference === right.reference && left.alt === right.alt,
    render(value, editor) {
      const document = editor.dom.ownerDocument;
      const kind = referenceType(value.reference, "image", policy);
      if (kind === "public" && !policy?.remoteImages) {
        const link = document.createElement("a");
        link.href = value.reference;
        link.rel = "noopener noreferrer";
        link.target = "_blank";
        link.textContent = value.alt || text("image");
        return link;
      }
      const container = document.createElement("span");
      imageViews.set(container, imagePreview(container, value.alt, failed => failures.set(container, failed), false, messages()));
      return container;
    },
    connect(value, node) {
      if (!(node instanceof HTMLElement)) return;
      const preview = imageViews.get(node);
      const kind = referenceType(value.reference, "image", policy);
      if (!preview) return;
      if (kind === "public") {
        preview.loading();
        preview.show(value.reference);
      } else if (kind === "application" && policy?.resolve) {
        const view = previews.acquire(value.reference, "image");
        views.set(node, view);
        if (view.failed) preview.fail();
        else preview.loading();
        void view.url.then(url => {
          if (!disposed && views.get(node) === view) preview.show(url);
        }, () => {
          if (!disposed && views.get(node) === view && !view.failed) preview.fail();
        });
      }
    },
    disconnect(_value, node) {
      if (!(node instanceof HTMLElement)) return;
      views.get(node)?.release();
      views.delete(node);
      imageViews.get(node)?.reset();
    },
  });

  const anchor = (editor: Wordgard): Anchor => {
    const { from, to } = editor.state.selection.ranges[0]!;
    return { from, to };
  };

  const selectedLink = (editor: Wordgard, position: number) => {
    let run: { from: number; to: number; reference: string } | undefined;
    let found: typeof run;
    editor.state.doc.iterate(0, editor.state.doc.length, (node, from) => {
      if (!node.isLeaf) return;
      const mark = node.marks.find(mark => mark.type === Link);
      if (!mark) { run = undefined; return; }
      const reference = String(mark.value);
      const to = from + node.length;
      if (run?.reference === reference && run.to === from) run.to = to;
      else run = { from, to, reference };
      if (run.from <= position && position <= run.to) found = run;
    });
    return found;
  };

  const mediaLeaf = (item: MediaItem): Leaf => item.kind === "image"
    ? Image.of(item.reference, [ImageAlt.of(item.label)])
    : Leaf.text(item.label || item.reference, [Link.of(item.reference)]);

  const textLinks = (items: readonly MediaItem[]): Leaf[] => items.flatMap((item, index) =>
    index ? [Leaf.text(" "), mediaLeaf(item)] : [mediaLeaf(item)]);

  const insertUploads = (editor: Wordgard, at: Anchor, items: readonly MediaItem[]): void => {
    const { doc } = editor.state;
    const start = doc.resolve(at.from);
    const block = start.textblockParent;
    const hasImages = items.some(item => item.kind === "image");
    const imageOnlyBlock = block?.node.type === Paragraph.type && block.node.content.length > 0
      && block.node.content.every(node => node.type === Image);
    let range = at;
    let insert: Token[];
    if (hasImages || imageOnlyBlock) {
      // Keep an uploaded image out of headings and code blocks.
      if (block && block.node.type !== Paragraph.type) {
        const after = Math.max(at.to, block.end + 1);
        range = { from: after, to: after };
      }
      insert = [];
      let links: MediaItem[] = [];
      for (const item of items) {
        if (item.kind === "link") {
          links.push(item);
          continue;
        }
        if (links.length) insert.push(Paragraph, ...textLinks(links), Plot.End);
        links = [];
        insert.push(Paragraph, mediaLeaf(item), Plot.End);
      }
      if (links.length) insert.push(Paragraph, ...textLinks(links), Plot.End);
    } else {
      const before = start.nodeBefore;
      const after = doc.resolve(at.to).nodeAfter;
      insert = textLinks(items);
      if (before?.type === Image || before?.isText && /\S$/u.test(String(before.tag.param))) insert.unshift(Leaf.text(" "));
      if (after?.type === Image || after?.isText && /^\S/u.test(String(after.tag.param))) insert.push(Leaf.text(" "));
    }
    editor.dispatch({ changes: { ...range, insert, fit: true }, annotations: history.isolate.of(true), userEvent: "input.attachment" });
  };

  const upload = async (editor: Wordgard, files: readonly File[], at: Anchor): Promise<void> => {
    if (!editor.editable || !policy?.upload || !images && !links) {
      status(text("cannotAttach"));
      return;
    }
    const controller = new AbortController();
    const uploadFile = policy.upload;
    let rejection: string | undefined;
    jobs.set(controller, at);
    status(text("uploading"));
    const results = await Promise.all(files.map(async (file): Promise<MediaItem | undefined> => {
      const kind = images && isRaster(file) ? "image" : "link";
      try {
        if (kind === "link" && !links) throw new Error(text("enableLinks"));
        const reference = await uploadFile(file, {
          signal: controller.signal,
          progress: percent => {
            if (!controller.signal.aborted && Number.isFinite(percent))
              status(text("uploadProgress", { name: file.name, percent: Math.max(0, Math.min(100, Math.round(percent))) }));
          },
        });
        if (!referenceType(reference, kind, policy)) throw new Error(text("badReference"));
        return { kind, reference, label: file.name };
      } catch (error) {
        if (!controller.signal.aborted) {
          rejection = error instanceof Error && error.message ? error.message : text("uploadFailed");
          status(rejection);
        }
      }
    }));
    if (!jobs.delete(controller) || !editor.editable) return;
    const items = results.filter(item => item !== undefined);
    if (items.length) insertUploads(editor, at, items);
    status(rejection ?? (jobs.size ? text("uploading") : text("attachmentsAdded")));
  };

  const transfer = (event: ClipboardEvent | DragEvent, editor: Wordgard): boolean => {
    const drop = event.type === "drop";
    const data = drop ? (event as DragEvent).dataTransfer : (event as ClipboardEvent).clipboardData;
    if (!data?.files.length) return false;
    event.preventDefault();
    const at = drop ? editor.posAtCoords({ x: (event as DragEvent).clientX, y: (event as DragEvent).clientY }).pos : undefined;
    void upload(editor, [...data.files], at === undefined ? anchor(editor) : { from: at, to: at });
    return true;
  };

  const openLink = (event: MouseEvent | KeyboardEvent, editor: Wordgard): boolean => {
    const link = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-rich-reference]") : null;
    const reference = link?.dataset.richReference;
    if (!link || !reference || event.type === "keydown" && (event as KeyboardEvent).key !== "Enter") return false;
    if (editor.editable && !event.metaKey && !event.ctrlKey && event.type === "click") {
      event.preventDefault();
      return false;
    }
    if (!policy?.resolve || referenceType(reference, "link", policy) !== "application") return false;
    event.preventDefault();
    status(text("openingAttachment"));
    void openAttachment(previews, reference, link.textContent || text("attachment"), editor.dom.ownerDocument).then(url => {
      if (editor.dom.isConnected) status(url ? text("attachmentReady") : "", url);
    }, () => {
      if (editor.dom.isConnected) status(text("attachmentFailed"));
    });
    return true;
  };

  const move = (at: Anchor, changes: ChangeSet): void => {
    if (at.from === at.to) at.from = at.to = changes.mapPos(at.from, 1);
    else {
      at.from = changes.mapPos(at.from, 1);
      at.to = Math.max(at.from, changes.mapPos(at.to, -1));
    }
  };

  return {
    extensions: [
      ...(images ? [GardState.schemaElement.of([Image, ImageAlt]),
        Decoration.Tag.shape(Image, leaf => imageView.of({ reference: leaf.param, alt: labelOfImage(leaf) }))] : []),
      ...(links ? [GardState.schemaElement.of(Link), Decoration.Mark.shape(Link, {
        element: "a", attributes: (reference): Record<string, string> => referenceType(reference, "link", policy) === "public"
          ? { href: reference, target: "_blank", rel: "noopener noreferrer" }
          : { "data-rich-reference": reference, ...(policy?.resolve ? { role: "link", tabindex: "0" } : {}) },
      })] : []),
      Wordgard.domEventHandler("paste", transfer),
      Wordgard.domEventHandler("drop", transfer),
      Wordgard.domEventHandler("dragover", event => {
        if (event.dataTransfer?.types.includes("Files")) { event.preventDefault(); return true; }
      }),
      Wordgard.domEventHandler("click", openLink),
      Wordgard.domEventHandler("keydown", openLink),
    ],
    changed(transactions: readonly Transaction[]): void {
      for (const transaction of transactions) {
        if (!transaction.docChanged) continue;
        if (dialogAnchor) move(dialogAnchor, transaction.changes);
        for (const at of jobs.values()) move(at, transaction.changes);
      }
    },
    begin(editor: Wordgard, kind: RichTextReferenceKind): { reference: string; label: string } {
      const at = anchor(editor);
      dialogAnchor = at;
      const node = editor.state.doc.nodeAt(at.from);
      if (kind === "image" && at.from !== at.to && node?.type === Image) {
        at.to = at.from + node.length;
        return { reference: String(node.tag.param), label: labelOfImage(node) };
      }
      const existing = kind === "link" ? selectedLink(editor, at.from) : undefined;
      if (existing && at.from === at.to) {
        at.from = existing.from;
        at.to = existing.to;
      }
      const label = at.from < at.to ? Slice.get(editor.state.doc, at.from, at.to).textContent() : "";
      return { reference: existing?.reference ?? "", label };
    },
    insert(editor: Wordgard, item: MediaItem): boolean {
      if (!editor.editable || !referenceType(item.reference, item.kind, policy)) return false;
      const at = dialogAnchor ?? anchor(editor);
      dialogAnchor = undefined;
      const selectedText = at.from < at.to ? Slice.get(editor.state.doc, at.from, at.to).textContent() : undefined;
      if (item.kind === "link" && selectedText !== undefined && (!item.label || selectedText === item.label))
        editor.dispatch({ changes: { ...at, add: Link.of(item.reference) }, userEvent: "input.link" });
      else editor.dispatch({ changes: { ...at, insert: [mediaLeaf(item)], fit: true }, userEvent: "input.attachment" });
      return true;
    },
    upload(editor: Wordgard, files: readonly File[]): void {
      const at = dialogAnchor ?? anchor(editor);
      dialogAnchor = undefined;
      void upload(editor, files, { from: at.to, to: at.to });
    },
    closeDialog(): void { dialogAnchor = undefined; },
    cancel(): void {
      dialogAnchor = undefined;
      if (!jobs.size) return;
      for (const controller of jobs.keys()) controller.abort();
      jobs.clear();
      status(text("uploadsCancelled"));
    },
    dispose(): void {
      disposed = true;
      for (const controller of jobs.keys()) controller.abort();
      jobs.clear();
      failures.dispose();
      previews.dispose();
    },
  };
}
