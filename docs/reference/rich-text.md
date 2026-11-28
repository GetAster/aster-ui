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
`orderedList`, `blockquote`, `inlineCode` and `codeBlock`. The choices set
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
