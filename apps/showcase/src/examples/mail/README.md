# Mail workspace

Start with [mail.js](mail.js) and [mail.html](mail.html). The host supplies
authentication recovery, attachment resolution, renderers and navigation.
`mail.ui.yaml` composes the controls. `mail-model.js` owns message queries,
keyed panels, drafts and commands. `mail-mock.js` contains service metadata
and seed messages. `mail.css` owns the application layout.

Open the first Inbox message to see the revised Saturday plan. Each attachment
shows its file type and size, with a Download button for the original. Preview
opens PDFs with the browser viewer where available, images as images, CSV in
a grid, and plain text as literal text. Download remains available if a PDF
cannot be previewed. The sample DOCX opens in the Aster Office document preview, a
page at a time. Use Reply all to see
recipient handling.
Switch between drafts while composing and use **Demo controls** to try
upload failure or session expiry. The inbox, files and sign-in flow use
local mock services. The sidebar uses the same theme menu and lamp toggle
as the showcase workspace. The language choice changes the interface while
open drafts stay in place. Choose
Arabic or open `?language=ar` to see the right-to-left views and regional
dates. Use `?language=zh-Hans` for Simplified Chinese and `?language=ja`
for Japanese. Attachment preview controls follow the interface language.
Message subjects and bodies keep their original language.

Build from the repository root with `bun run site`. The example runs at
`/playground/mail.html`; its public filenames are declared in
`apps/showcase/build/assets.ts`. Package imports resolve through the static
site's import map. YAML, where present, is compiled to JSON during the build.

