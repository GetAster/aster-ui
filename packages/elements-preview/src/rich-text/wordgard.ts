import { Command, setTextblockType } from "wordgard/command";
import { Plot, serialize, type ChangeSet } from "wordgard/doc";
import { Wordgard } from "wordgard/editor";
import { history, undo, redo, undoDepth, redoDepth } from "wordgard/history";
import { blockDoc, blockquote, bulletList, code, codeBlock, emphasis, heading, lineBreak, orderedList, paragraph, strikethrough, strong } from "wordgard/schema";
import { GardSelection, GardState, Transaction } from "wordgard/state";
import { Heading, Image, Paragraph } from "wordgard/types";
import { editorHtml } from "./html.ts";
import type { Messages } from "@getaster/data";
import { RICH_TEXT_TEXT } from "./text.ts";
import { richMedia, type AttachmentStatus } from "./media.ts";
import type { RichTextAttachments, RichTextReferenceKind } from "./references.ts";
import { isRichTextToggle } from "./settings.ts";
import type { RichTextAction, RichTextFormat, RichTextSettings, RichTextToggle, RichTextToolbar } from "./settings.ts";
import { captureText, textBoundary, type RichTextRange, type RichTextSnapshot } from "./ranges.ts";

const toggles = {
  bold: { extension: strong, button: strong.button },
  italic: { extension: emphasis, button: emphasis.button },
  strikethrough: { extension: strikethrough, button: strikethrough.button },
  bulletList: { extension: bulletList, button: bulletList.toggleButton },
  orderedList: { extension: orderedList, button: orderedList.toggleButton },
  blockquote: { extension: blockquote, button: blockquote.button },
  inlineCode: { extension: code, button: code.button },
  codeBlock: { extension: codeBlock, button: codeBlock.button },
};

const editorChrome = Wordgard.theme({
  "&": { border: "none" },
  "&.wg-focused": { outline: "none" },
  // The editor's own styles sit outside Aster's layers and would win over rich-text.css.
  "& wg-content": { padding: "8px 10px" },
});

function removeMarks(state: GardState, first = false): ChangeSet.Change[] {
  const changes: ChangeSet.Change[] = [];
  for (const { from, to } of state.selection.ranges) {
    if (from === to) continue;
    state.doc.iterate(from, to, (node, position) => {
      if (first && changes.length) return false;
      for (const mark of node.marks) {
        changes.push({ from: Math.max(from, position), to: Math.min(to, position + node.length), remove: mark });
      }
    });
  }
  return changes;
}

function fieldState(settings: RichTextSettings): GardState.Extension {
  return [
    GardState.readOnly.of(!!(settings.disabled || settings.readOnly)),
    Wordgard.editable.of(!(settings.disabled || settings.readOnly)),
    Wordgard.contentAttributes.of({
      ...(settings.id ? { id: settings.id } : {}),
      ...(settings.direction ? { dir: settings.direction } : {}),
      "aria-label": settings.label,
      "aria-describedby": settings.describedBy ?? "",
      "aria-invalid": String(!!settings.invalid),
      "aria-required": String(!!settings.required),
      "aria-disabled": String(!!settings.disabled),
      tabindex: settings.disabled ? "-1" : "0",
    }),
  ];
}

function needsContinuation(block: Plot.Doc["lastChild"] | undefined): boolean {
  if (!block) return false;
  return block.type !== Paragraph.type
    || (block.isPlot && block.content.length > 0 && block.content.every(node => node.type === Image));
}

function trailingCaret(doc: Plot.Doc): ChangeSet.Change | undefined {
  return needsContinuation(doc.lastChild) ? { from: doc.length, insert: [Paragraph, Plot.End] } : undefined;
}

function leaveTrailingCaret(event: KeyboardEvent, editor: Wordgard): boolean {
  if (event.key !== "Backspace" || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || !editor.editable || !editor.state.selection.empty) return false;
  const { doc, sel } = editor.state;
  const last = doc.lastChild;
  if (!last?.isPlot || last.type !== Paragraph.type || last.content.length
    || !needsContinuation(doc.content[doc.content.length - 2])) return false;
  const boundary = doc.length - last.length;
  if (sel.head.pos !== boundary + 1) return false;
  event.preventDefault();
  editor.dispatch({ selection: GardSelection.near(editor.state, boundary - 1, -1), scrollIntoView: true });
  return true;
}

export function mountWordgard(host: HTMLElement, value: string, settings: RichTextSettings, enabled: readonly RichTextFormat[],
  change: (value: string) => void, updateToolbar: (toolbar: RichTextToolbar) => void,
  policy: RichTextAttachments | undefined, report: (status: AttachmentStatus) => void, reportFailures: (count: number) => void, messages: () => Messages | undefined) {
  const field = GardState.Compartment.define("aster-field");
  const enabledToggles = enabled.filter(isRichTextToggle);
  const media = richMedia(enabled, policy, report, reportFailures, messages);
  let projection: ReturnType<typeof captureText> | undefined;
  const update = (state: GardState) => {
    const block = state.sel.head.parent.node;
    updateToolbar({
      active: enabledToggles.filter(name => toggles[name].button.active?.(state)),
      heading: block.type === Heading ? Number(block.tag.param) : 0,
      canUndo: undoDepth(state) > 0,
      canRedo: redoDepth(state) > 0,
      canClear: removeMarks(state, true).length > 0,
    });
  };
  const start = GardState.create({
    doc: editorHtml(value, enabled, policy),
    config: [
      blockDoc(), paragraph(), lineBreak(), history(), editorChrome, field.of(fieldState(settings)),
      enabledToggles.map(name => toggles[name].extension()), enabled.includes("heading") ? heading() : [],
      media.extensions,
      Transaction.extender.of(transaction => {
        if (!transaction.docChanged || transaction.annotation(Transaction.remote)) return null;
        const changes = trailingCaret(transaction.newDoc);
        return changes ? { changes, sequential: true } : null;
      }),
      Wordgard.domEventHandler("keydown", leaveTrailingCaret),
      Wordgard.clipboardInputHTMLFilter.of(value => editorHtml(value, enabled, policy, () =>
        report({ message: RICH_TEXT_TEXT.in(messages(), "embeddedSkipped"), busy: false }))),
      Wordgard.domEventHandler("beforeinput", (event, view) => {
        // A break can arrive with isComposing false while the editor still owns the IME session.
        const compositionBreak = view.composing && (event.inputType === "insertParagraph" || event.inputType === "insertLineBreak");
        if (view.editable && !compositionBreak) return false;
        event.preventDefault();
        return true;
      }),
      Wordgard.transactionListener.of((transactions, view) => {
        media.changed(transactions);
        if (transactions.some(transaction => transaction.docChanged)) {
          projection = undefined;
          const doc = view.state.doc;
          // Empty paragraphs at the end carry no content; Firefox leaves one after a code block.
          const value = serialize(doc).toHTML();
          change(doc.textContent().trim() || /<img(?=[\s>])/u.test(value) ? value.replace(/(?:<p>(?:<br\s*\/?>)?<\/p>)+$/, "") : "");
        }
        update(view.state);
      }),
    ],
  });
  const caret = trailingCaret(start.doc);
  const state = caret ? start.update({ changes: caret, annotations: Transaction.addToHistory.of(false) }).state : start;
  const editor = Wordgard.create({ parent: host, state });
  update(editor.state);
  /**
   * Focuses the editor for a toolbar command without losing the selection.
   * WebKit collapses the browser selection while focus is in the toolbar, and
   * focusing would otherwise take that collapsed selection as the editor's.
   */
  const focusKeepingSelection = () => {
    const selection = editor.state.selection;
    editor.focus();
    if (editor.state.selection !== selection) editor.dispatch({ selection });
  };
  // Keyboard focus coming back from the toolbar (Tab, Escape) keeps the selection the editor had, as a
  // textarea does; a click into the text places the caret where it lands instead.
  let kept: { readonly selection: typeof editor.state.selection; readonly doc: typeof editor.state.doc } | undefined;
  let pointer = false;
  const content = editor.contentDOM;
  const toolbarHost = host.parentElement ?? host;
  content.addEventListener("pointerdown", () => { pointer = true; });
  content.addEventListener("focusout", () => { kept = { selection: editor.state.selection, doc: editor.state.doc }; });
  host.addEventListener("focusin", event => {
    const from = event.relatedTarget, clicked = pointer;
    pointer = false;
    if (event.target !== content || clicked || !kept || !(from instanceof Node) || content.contains(from) || !toolbarHost.contains(from)) return;
    if (editor.state.doc === kept.doc && editor.state.selection !== kept.selection) editor.dispatch({ selection: kept.selection });
  });
  return {
    focus: () => editor.focus(),
    hasFocus: () => editor.hasFocus,
    textSnapshot: () => (projection ??= captureText(editor.state.doc)).snapshot,
    selectTextRange: (snapshot: RichTextSnapshot, range: RichTextRange): boolean => {
      if (!projection || projection.snapshot !== snapshot || !range) return false;
      const { from, to } = range;
      if (from > to || !textBoundary(snapshot.text, from) || !textBoundary(snapshot.text, to)) return false;
      const anchor = projection.positions[from], head = projection.positions[to];
      if (anchor === undefined || head === undefined) return false;
      editor.focus();
      if (!host.isConnected || !editor.hasFocus || projection?.snapshot !== snapshot) return false;
      const selection = GardSelection.range(anchor, head);
      editor.dispatch({ selection, effects: Wordgard.scrollIntoView(selection) });
      return true;
    },
    configure: (settings: RichTextSettings) => {
      if (settings.disabled || settings.readOnly) media.cancel();
      editor.dispatch({ effects: field.reconfigure(fieldState(settings)) });
    },
    beginMedia: (kind: RichTextReferenceKind) => media.begin(editor, kind),
    insertMedia: (kind: RichTextReferenceKind, reference: string, label: string) => media.insert(editor, { kind, reference, label }),
    upload: (files: readonly File[]) => media.upload(editor, files),
    closeMedia: media.closeDialog,
    cancelUploads: media.cancel,
    toggle: (format: RichTextToggle) => {
      if (!editor.editable || !enabled.includes(format)) return;
      focusKeepingSelection();
      const button = toggles[format].button;
      const run = format === "codeBlock" && button.active?.(editor.state) ? paragraph.button.run : button.run;
      Command.dispatch(editor, run);
    },
    setHeading: (level: number) => {
      if (!editor.editable || !enabled.includes("heading")) return;
      focusKeepingSelection();
      Command.dispatch(editor, setTextblockType, level ? Heading.of(level) : Paragraph);
    },
    action: (name: RichTextAction) => {
      if (!editor.editable) return;
      focusKeepingSelection();
      if (name === "clear") {
        const changes = removeMarks(editor.state);
        if (changes.length) editor.dispatch({ changes, userEvent: "mark.remove" });
      } else {
        Command.dispatch(editor, name === "undo" ? undo : redo);
      }
    },
    destroy: () => { media.dispose(); editor.dom.remove(); },
  };
}
