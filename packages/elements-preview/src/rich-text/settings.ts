export const richTextFormats = ["bold", "italic", "strikethrough", "heading", "bulletList", "orderedList", "blockquote", "inlineCode", "codeBlock", "link", "image"] as const;
export type RichTextFormat = typeof richTextFormats[number];
export type RichTextToggle = Exclude<RichTextFormat, "heading" | "link" | "image">;
export type RichTextAction = "undo" | "redo" | "clear";

export interface RichTextToolbar {
  readonly active: readonly RichTextToggle[];
  readonly heading: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canClear: boolean;
}

export interface RichTextSettings {
  readonly label: string;
  readonly direction?: "auto" | "ltr" | "rtl";
  readonly id?: string;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly required?: boolean;
  readonly invalid?: boolean;
}

export const isRichTextToggle = (format: RichTextFormat): format is RichTextToggle =>
  format !== "heading" && format !== "link" && format !== "image";
