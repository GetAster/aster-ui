# Rich text

## RichTextField

`RichTextField` is the preview editor registered as `aster-rich-text`. Import it
from `@getaster/elements-preview/rich-text` and load
`@getaster/elements-preview/styles/rich-text.css` with an Aster theme. The
separate import keeps the editor out of apps that only use the other preview
components.

Pass an HTML value using paragraphs, line breaks and the formats enabled for the
field. The editor emits `value-change` with `detail.value` as HTML, or an empty
string when cleared. The app owns persistence and validation. Use a safe
renderer when displaying stored HTML elsewhere.

The default formatting is bold and italic. To add options, set `formats` to
any of `bold`, `italic`, `strikethrough`, `heading`, `bulletList`,
`orderedList`, `blockquote`, `inlineCode`, `codeBlock`, `link` and `image`. The choices set
the allowed markup, toolbar controls and keyboard commands. Choose the
formats before loading a value.

Undo and Redo are available while editing. The text style menu switches
between paragraphs and heading levels. Code blocks keep spaces and newlines
as typed. Clear inline formatting removes marks from the selected text and
keeps its paragraph or list structure.

Press Alt+F10 from the editor to enter its toolbar. Left and Right move
between available controls. Home and End go to the first or last control.
Escape returns to the draft and keeps the selection. The toolbar adds one
stop to the normal Tab order.

`settings.label` names the editable textbox. The optional `id`,
`describedBy`, `required`, `invalid`, `readOnly` and `disabled` carry its
form state. Call `focus()` to move focus to the editor. Editing is available
once the engine has loaded.

Set `settings.direction` to `"auto"` to follow the first strong directional
character in the editable text, or to `"ltr"` or `"rtl"` when the document
direction is known. Leaving it unset inherits direction from the page.
This setting applies to the editable content. The formatting toolbar
and dialogs follow the surrounding interface, and the saved HTML is unchanged.

For a Form field, use its `control` callback. The Form keeps the label, hint,
validation and save behavior.

```ts
import { describeRichText } from "@getaster/elements-preview/rich-text";
import "@getaster/elements-preview/styles/rich-text.css";

const instructions: FormField = {
  field: "instructions",
  describeValue: describeRichText,
  control: c => html`<aster-rich-text
    .value=${String(c.value ?? "")}
    .formats=${["bold", "italic", "bulletList", "orderedList"]}
    .settings=${{ id: c.id, label: c.label, describedBy: c.describedBy,
      invalid: c.invalid, required: c.state.required, readOnly: c.state.readOnly, disabled: !c.state.enabled }}
    @value-change=${(event: CustomEvent<{ value: string }>) => c.write(event.detail.value)}
  ></aster-rich-text>`,
};
```

To register the component in a YAML composition, use
`compositeElement(RichTextField)` in the host registry. The package exposes
the settings and formats contract through that registration.

## Select and reveal text

Use `textSnapshot()` to get the plain text of the loaded editor and keep
the returned object with a search or validation request. The snapshot is
frozen. Pass the same object and a half-open range to
`selectTextRange(snapshot, { from, to })`. The editor focuses and scrolls
the selection into view. Equal endpoints place the caret.

```ts
const snapshot = editor.textSnapshot();
if (snapshot) {
  const finding = await validate(snapshot.text);
  if (finding) editor.selectTextRange(snapshot, finding.range);
}
```

Offsets count UTF-16 code units, like JavaScript string indexes. The
projection preserves text whitespace, inserts a newline for each hard
line break and between adjacent text blocks, and represents each image
with U+FFFC. Empty text blocks count in that sequence. A boundary before a
block separator is the preceding block's end, and a boundary after it is
the next block's start. Picture alt text, visual list numbering and
attachment references are outside the projection. The saved HTML and its
Markdown conversion each have their own offsets.

`textSnapshot()` returns `undefined` before the editor is ready or when
it is disabled or disconnected. `selectTextRange()` returns `false` if
the editor is unavailable, the range is invalid, or the snapshot is from
another field or an older document. Out-of-bounds offsets, reversed ranges
and boundaries inside a surrogate pair are invalid. An offset can still
split a grapheme cluster. Editing, undo, replacing the value, and rebuilding
the editor after a format or attachment-policy change expire its snapshots.
If the editor is remounted as a new instance, take a fresh snapshot even
when its text is identical.
Selection works in read-only mode. It leaves the field value, change
events and undo history untouched.

## Links and attachments

Enable `link` and `image` in `formats` to add the corresponding toolbar
controls. Links and images round-trip through `markdownToRichHtml(markdown,
formats, policy)` and `richHtmlToMarkdown(html, policy)`. The optional policy
lists the application's reference schemes. The browser preview URL never
appears in either saved format.

```ts
import { type RichTextAttachments } from "@getaster/elements-preview/rich-text";

const attachments: RichTextAttachments = {
  referenceSchemes: ["attachment"],
  upload: async (file, { signal, progress }) => {
    const id = await saveAttachment(file, { signal, progress });
    return `attachment:${id}`;
  },
  resolve: (reference, { kind, signal }) =>
    readAttachment(reference, { kind, signal }),
};

html`<aster-rich-text .formats=${["bold", "link", "image"]}
  .settings=${{ label: "Request" }} .attachments=${attachments}
  @value-change=${saveDraft}></aster-rich-text>`;

html`<aster-rich-markdown .value=${savedMarkdown}
  .attachments=${attachments}></aster-rich-markdown>`;
```

Use the same settings in `ConversationComposerOptions.attachments` when using
the conversation composer and its message reader. The editor and reader
validate references, display eligible images and resolve private file links
when the user opens them. Register `RichMarkdown` with
`compositeElement(RichMarkdown)` for YAML. Supply callback functions through the
composition host.

The upload callback receives files from the picker, paste and drop. Report
progress from 0 to 100 and use the abort signal for cancellation. Files from
one paste, drop or picker selection are inserted in order once that group
finishes. Each uploaded image gets its own paragraph. The editor preserves
surrounding text and keeps the paragraph inside its list item or quotation.
An upload from a heading or code block inserts the image after that block
and keeps any selected text in place.

If the draft ends in an image-only paragraph, heading, code block,
quotation or list, click the empty line below it to start a plain
paragraph. The line stays out of the saved value while empty.
Backspace on that line moves the caret to the preceding block without
changing the value.

To move an image, click it to select it, then use Cut and Paste at the
new location. The clipboard carries the original reference and alt text.
The destination editor applies its own reference policy.

File links get spaces where they meet adjacent text or links. Reject a file with a message suitable for the author. PNG, JPEG, GIF, WebP and AVIF
files can become inline images when enabled. Other accepted files need
`link`. The server should verify content and access regardless of the MIME
type supplied by the browser. Pasted HTML images carrying data or blob URLs
are discarded while the surrounding text is kept.

Each callback works with durable references such as `attachment:123`. Have the
resolver return a raster Blob for an authenticated image or a Blob or
download URL for a private file link. Aster revokes object URLs it creates.
The editor may keep resolved data for the current draft so undo and redo
can show it without fetching again. Replacing the draft or disconnecting
releases that cache. When a resolver supplies its own blob URL, the host owns that URL. A host
with a Content Security Policy needs `blob:` in `img-src` for inline previews.
The editor and Markdown reader display the image label while resolution is
pending and mark it unavailable if resolution or image loading fails.
The saved attachment reference stays in the document. A rejected image
resolution stays unavailable for the current document, including through
undo and redo. Remounting the editor or reader, replacing the document or
changing its attachment policy starts a new resolution. Clicking a file
link again can retry a failed download resolution.
An absolute HTTP(S) image is shown as a link by default. Set
`remoteImages: true` to load it inline. Links accept absolute HTTP(S) and
`mailto`, plus explicitly configured application references. Application
references resolve before they are opened. Blob results download directly.
When the resolver returns a URL, the editor or reader shows an **Open
attachment** link so the browser opens it from a user action. Markdown without a resolver
keeps private references inert.
