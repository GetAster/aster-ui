import type { Plot } from "wordgard/doc";
import { LineBreak } from "wordgard/types";

/** A plain-text view of one revision of a mounted rich text editor. */
export interface RichTextSnapshot {
  readonly text: string;
}

/** A half-open range in UTF-16 offsets into a RichTextSnapshot. */
export interface RichTextRange {
  readonly from: number;
  readonly to: number;
}

export function captureText(doc: Plot.Doc) {
  const parts: string[] = [];
  const positions: number[] = [];
  doc.iterate((node, position) => {
    if (node.isPlot) {
      if (!node.isTextblock) return;
      if (positions.length) parts.push("\n");
      // The boundary before a block separator stays at the preceding block end.
      positions.push(position + 1);
      return;
    }
    if (!node.isInline) return;
    const text = node.isText && typeof node.param === "string" ? node.param
      : node.type === LineBreak.type ? "\n" : "\uFFFC";
    parts.push(text);
    for (let offset = 1; offset <= text.length; offset++) positions.push(position + offset);
  });
  return { snapshot: Object.freeze({ text: parts.join("") }), positions };
}

export function textBoundary(text: string, offset: number): boolean {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) return false;
  const after = text.charCodeAt(offset);
  const before = text.charCodeAt(offset - 1);
  return !(before >= 0xD800 && before <= 0xDBFF && after >= 0xDC00 && after <= 0xDFFF);
}
