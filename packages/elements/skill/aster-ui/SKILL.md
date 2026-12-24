---
name: aster-ui
description: "Build screens with Aster UI (@getaster/data, @getaster/elements): grids, forms, list editors, filters, reports, conversations with file attachments and previews, and YAML workspaces over a shared DataContext. Use when creating or changing any screen, mockup or prototype in a project that depends on @getaster packages, and before writing records, tables or form state by hand."
---

# Aster UI

Aster UI is a framework of web components over one shared data layer. A
`DataContext` holds the service's metadata and records. Collections load pages for
a query, `Selection` and `PageScope` share what is selected between views, and an
`EditModel` keeps a draft apart from the stored record. The elements read that
layer. Paging, sorting, filtering, selection, drafts, validation, save conflicts
and refresh after save therefore come with the framework. The value of the
framework is in that layer, so every screen goes through it.

## Start from a working example

Before adding a new feature or capability, search the Showcase examples for
prior art. Search by the task the user wants to accomplish, then inspect the
closest working example and check what the installed version supports. Reuse
the framework behaviour where it fits.

- With the packages installed: the **Working examples** list in
  https://ui.getaster.now/llms.txt names each example by the task it shows,
  with links to the running page and its source. The installed version's
  `node_modules/@getaster/elements/custom-elements.json` and type declarations
  say what that version supports.
- In an Aster UI source checkout: `apps/showcase/src/examples/`.
- Trends, charts and status: do not hand-draw SVG for these. `aster-sparkline`
  is a word-sized trend, `aster-status-icon` flags OK, warning, error and the
  rest with a shape and a reason, and a line chart with axes and series is an
  ECharts chart in `aster-component` (the optional `echarts` package, with the
  numbers as an accessible table). The Showcase example "Trends and status at a
  glance" shows all three together; the guide is linked below.

## Rules

1. **Every screen reads its records through a `DataContext`. Mockups and
   prototypes are no exception.** Never put an array of records into an element,
   never write a static HTML table, and never fake rows to show an idea. If there
   is no backend yet, describe the data as CSDL JSON metadata and seed records,
   and serve them with `createMockService` from `@getaster/mock`, as the starter
   template's `src/mock.ts` and `src/main.ts` do. A mockup built that way is the
   first version of the real screen. When the service exists, replace the
   transport with `fetchTransport(url)` and the rest carries over. A mockup that
   bypasses the data layer shows nothing about the application and has to be
   rewritten.
2. **Do not write what the data layer already does.** Use these instead:
   - Paging, sorting and filtering: `ctx.collection({ set, orderBy, filter }, { pageSize })`, or give a grid `set` and `view`.
   - Sharing selection between views: `Selection`, or a view's `publish` name on a `PageScope`.
   - Visible grid selection: use Grid's leading checkbox column (`selectionColumn: true`).
   - A form for one record: `new EditModel(ctx, set, key)`; leave out `key` for a new record.
   - Dirty, valid, errors and conflicts: read them from the `EditModel`, not from your own state.
   - When an action saves a form outside `model.save()`, call `model.accept(saved)` with the returned `StoredRecord` before closing the dialog. Use `model.accept()` only if the current values match the confirmed save. Preserve edits made while saving. Never accept an uncertain outcome or disable the discard prompt to hide a dirty model.
   - A failed save: `aster-form` shows its `WriteOutcome` by itself, so add nothing for that model. Elsewhere show it with `aster-problems` beside the action that saves, or `showOutcome` for an action with no surface of its own. Offer only the recovery the outcome allows; never resend a write whose `applied` is `"unknown"` without checking first.
   - Refresh after save: none needed; a save updates the shared store, and every view reading it updates.
   - Editable rows inside a record: `aster-list-editor` over a `ListEdit`.
   - Read-only, hidden or required fields by condition: field rules on a `PageScope`.
   - Files attached to a message, ticket or case, with Preview and Download: the conversation pane in `@getaster/elements-preview`. Do not build a file viewer; see [Files and attachments](#files-and-attachments).
3. **Configure elements through JavaScript properties, not attributes.** In
   lit-html, write `.ctx=${ctx}` and `.view=${{ ... }}`. In plain DOM code, use
   `grid.view = { ... }`. In YAML, use `props:`. A string attribute such as
   `set="Projects"` does nothing.
4. **Use the Aster element for a control rather than a native or hand-made one.**
   Examples are `aster-grid`, `aster-form`, `aster-field`, `aster-select`,
   `aster-date`, `aster-button`, `aster-dialog` and `aster-tabs`; the manifest
   below lists them all. Style through the theme tokens and application layout,
   and do not restyle an element's internals. CSS owns geometry: do not measure
   or position things in JavaScript.
5. **Prefer icons for familiar repeated toolbar and row actions.** Use
   `actionIcons.copy`, `refresh`, `columns`, `edit` or `remove` from
   `@getaster/elements`, with Button `label` and `labelled = false`. The label
   remains the accessible name and hover text. Keep visible text for decisions,
   outcomes and dialog confirmations. Choose Save presentation for the context;
   do not convert every action to an icon. Grid row controls already use their
   `label` and `icon` this way.
6. **Look up the API; don't infer it.** Signatures change between releases, so
   use the installed version's sources below, not memory or old examples.

## Find the API

- `node_modules/@getaster/elements/custom-elements.json` lists every element with
  its tag, properties, defaults, methods and events, for the installed version.
- `node_modules/@getaster/data/dist/*.d.ts` and
  `node_modules/@getaster/elements/dist/*.d.ts` hold the typed public API with
  its documentation.
- https://ui.getaster.now/docs/reference/index.md links one Markdown page per
  public API, for example
  https://ui.getaster.now/docs/reference/api/class-Grid.md. These pages follow
  the latest release, so check them against the installed version.
- https://ui.getaster.now/docs/guide/index.md lists the guides. These explain
  the working examples:
  - [Connect a grid and form](https://ui.getaster.now/docs/guide/connected-views.md)
  - [Build a standalone form](https://ui.getaster.now/docs/guide/standalone-form.md)
  - [Edit drafts in an SAP CAP service](https://ui.getaster.now/docs/guide/sap-cap-drafts.md):
    edit, publish and discard, and show an action's error on its field
  - [Compose a workspace in YAML](https://ui.getaster.now/docs/guide/declarative-workspace.md)
  - [Filter, group and export](https://ui.getaster.now/docs/guide/filter-group-export.md)
  - [List related names in a grid column](https://ui.getaster.now/docs/guide/related-names.md):
    a to-many relationship shown as one column, joined by the service; never
    copy related values into the store
  - [Dashboard widgets](https://ui.getaster.now/docs/guide/dashboard-widgets.md)
  - [Fields and layouts](https://ui.getaster.now/docs/guide/fields-and-layouts.md)
  - [Authentication recovery](https://ui.getaster.now/docs/guide/authentication.md)
  - [Choose an app shell](https://ui.getaster.now/docs/guide/app-shells.md)
  - [Conversations, attachments and file previews](https://ui.getaster.now/docs/guide/conversation-preview.md)
  - [Show trends and status](https://ui.getaster.now/docs/guide/trends-and-status.md):
    sparklines, status icons and an ECharts line chart with gaps for missing
    values, when to use each, the optional dependency and the accessible table
  - [Connect a chart to application data](https://ui.getaster.now/docs/guide/connected-charts.md)

## Files and attachments

For files added to a form rather than a message, use `aster-file-chooser` with
`FileUploads` from `@getaster/elements-preview`: a drop area, checks, progress,
Cancel and Retry, with your own `upload`. See the
[file chooser](https://ui.getaster.now/docs/guide/file-chooser.md).

For any task with attached files (support tickets, cases, comments, chat), use
`aster-conversation-pane` with a `ConversationSession` from
`@getaster/elements-preview`. It already gives:

- Preview and Download for each attachment, named for the file, and the reason
  beside a file that can't be previewed.
- Previews of images, text and logs (in parts, so a large log never downloads
  whole), JSON and PDFs, with size limits, content checks and Download always
  available. A draft's files preview before sending.
- Attach, drop and paste in the composer, with an allowlist (`files.accept`),
  size and count limits and measured upload progress: call `progress(fraction)`
  from `upload` only with what has been sent, never draw your own `<progress>`.
- `pane.previewAttachment(files, { index, opener })` and
  `pane.attachmentPreviewState(file)` to open that preview from your own file
  list, and `pane.awaiting` to keep the message a ticket waits on in reach of
  the composer. Do not measure the pane or overlay your own strip.

The pane's look is set by `chrome` (`header`, `position`, `events: "line"`, `own`,
`sides`), `selfId`, an entry's `side` and the `--aster-conversation-*` variables,
never by restyling `.ac-*`. For a thread shown to two parties, give each entry a
`side` (`own`, `other` or `neutral`) from the viewer's perspective and set
`chrome.sides`; keep `selfId` for "this reader wrote it". Compute it from the
viewer and the author's party, never from labels: `side: !author ? 'neutral' :
author.party === viewer.party ? 'own' : 'other'`; a missing side stays neutral. See
[Shape the pane](https://ui.getaster.now/docs/guide/conversation-preview.md#shape-the-pane).

Previews are read-only: paging, choosing a sheet or slide, selecting text,
actual size and Download. Editing a document is a separate capability an
application offers deliberately, never part of the preview.

Word, Excel and PowerPoint previews (DOCX, XLSX, PPTX) are optional. Install
`@getaster/office` and give one loader per format you want. Each engine loads
only when someone first previews a file of its kind; without a loader, those
files offer Download only:

```ts
pane.attachmentPreview = {
  office: {
    document: () => import("@getaster/office/docx"),
    workbook: () => import("@getaster/office/xlsx"),
    presentation: () => import("@getaster/office/pptx"),
  },
};
session = new ConversationSession({ /* ... */ files: {
  accept: ["image/*", ".pdf", ".txt", ".log", ".json", ".docx", ".xlsx", ".pptx"],
  upload: async file => ({ reference: await store(file), name: file.name, size: file.size, type: file.type }),
} });
```

The [attachments example](https://ui.getaster.now/playground/conversation-attachments.html)
shows each kind.

## Build a screen

1. Search the working examples by the person's task and start from the shape of
   the closest one ([Start from a working example](#start-from-a-working-example)).
   Use Grid inline row editing when the visible cells cover a generated form
   and can edit its fields. Respect explicit detail views. Use Grid row
   expansion when compact details add something to the row.
   Show the main fields directly in the expanded row. Omit the Form section
   title and reserve nested disclosures for secondary content.
   Give the expansion editor `dirty`, `save` and `discard`. Grid supplies
   Close details, or Save, Revert changes and Cancel while there is a draft.
   Return `undefined` from custom `rowControls` for rows that use the defaults.
   Use the field's own Revert for an individual change.
   Use a vertical Split for full-width list and detail panes, or a horizontal
   Split to keep them side by side. Give the divider a label and a persistence
   key. Use Tabs inside a detail with several sections and keep one edit model.
   The [connected views guide](https://ui.getaster.now/docs/guide/connected-views.md#choose-the-detail-layout)
   shows when to use each layout.
2. Read the service's metadata, or the mock's, for the entity sets, fields,
   keys and annotations the screen uses. Field labels, types, required fields and
   validation come from there; do not repeat them in the screen.
3. For a whole application, start from the plain shell: it fills the viewport,
   and only the content area scrolls. When the app also runs in a desktop
   browser tab, offer the window shell as well, which frames the same app on
   the page under a media query. Don't make it a setting. When you present the
   choice, show both shells on the same screen with the same data, and use
   plain if unsure. The
   [app shells guide](https://ui.getaster.now/docs/guide/app-shells.md) has the
   CSS and says when to use each.
4. Choose how to declare the screen. A YAML screen (`.ui.yaml`, compiled with
   `compileCompositeYaml` and checked with `authoring.validate`) suits layouts
   and bindings, and its executable behaviour lives in a registered model. Code
   with lit-html suits a screen with more behaviour of its own. Follow whichever
   the project already uses.
5. Write the smallest change: a view's columns, a form's fields, a model's
   collection. If you find yourself writing state that tracks records, pages,
   selection or edits, stop and find the API that holds it.
6. Dispose what you create when its screen goes away: edit models, scopes,
   effects, and collections obtained with `ctx.collection` (`ctx.release`).

## Make a second pass through the working screen

The first pass gets the parts working. Before handoff, try a person's task in
the rendered app without giving yourself the clicks. Predict where they will
look, what will change and what should still be there when they come back.
Take a wrong turn, recover, fix the friction and try again. If you cannot run
the screen, identify the unverified interaction.

- Compare the same task elsewhere in the app and in the working examples. Reuse the controls,
  placement, keyboard behaviour and feedback. Put Preview and Download icons
  beside each attachment, with names that identify the file. Keep batch
  actions with the selection and application preferences out of record tools.
- Put field errors with the field and persistent failures with the affected
  work and a way to recover. Open any new disclosure and see what it displaces.
- Try adding and removing a useful column in Grid. Choose the starting view,
  optional columns (including `hidden: true`) and any essential ones. Check
  `policy.discoverable` and `policy.hideable`. Use `grid.labels` for counts
  such as “1 email” and “12 emails”, including estimates, lower bounds and
  translations. Keep “rows” when rows really are what the person counts.

## Check the work

Run these before you hand the work back, and fix what they report:

```sh
bunx aster-lint src index.html   # or npx; native controls Aster provides, CSS that bypasses theme tokens
bunx tsc --noEmit                # the typed API catches wrong properties and signatures
```

`aster-lint` reads `.astro` templates as well as HTML, TypeScript, CSS and YAML
screens. It exits 2, and says why, when a path holds no supported files or names
a file type it doesn't read (such as `.png`), so point it at the real source
directories. JavaScript and TypeScript files named `.test` or `.spec` (such as
`view.test.ts` or `view.spec.jsx`) and `.d.ts` files are never checked; other
types, such as `widget.test.css`, are. A directory scan leaves the excluded files
out. Named in a file list, they are skipped with a note and the exit code reflects
the other files; a list of only such files exits 2. For staged files, use the
script in the aster-lint guide, which filters them and skips the call when none
remain. For a
native `<select>` it names `aster-select` (a field bound to an edit model) or
`aster-choice` (a standalone value).

After an upgrade, run `bunx aster-theme-check path/to/theme.css` for each custom theme. Version 0.8.2 requires `--aster-t-flash` (both built-in themes use `1.2s`). Test Save and Cancel separately. A confirmed save should close cleanly. Cancel over unsaved changes should ask unless the app deliberately keeps drafts.

For a YAML screen, `authoring.validate(definition, sources)` reports an
unregistered model, component, renderer or property with its file, line and
column. Then open the screen in a browser. Page through the data, edit a record,
save it, and confirm every view showing that record updates. Make a save fail
and confirm the draft is kept, and that the message says the changes were not
saved only when the service proved it.
