# Release notes

Aster UI publishes one version across `@getaster/data`, `@getaster/elements`,
`@getaster/elements-preview`, `@getaster/mock` and `@getaster/react`. The patch number counts the
steps on the main branch since the release line began (see `VERSION`).

## 0.8.69

Live lists and conversations no longer miss a change, and edits follow what a service says about its versions, computed fields and record rules, however its metadata spells them.

### Data (`@getaster/data`)

- **A record and its related rows are no longer sent together to a service that lists only OData versions before 4.01.** Saving both in one request needs 4.01. If the service's `Core.ODataVersions` lists only earlier versions, `RecordEdit.save` and `update` with `deltas` both fail locally with `DeepUpdateUnsupported`. `RecordEdit` keeps your changes. If you call `update` directly, keep the values yourself. Saving them one by one instead isn't equivalent: some changes can be kept while others fail, and the service may not allow it. Services that don't list their versions work as before.
- **Standard terms written with their full name are now recognised.** Metadata may write `@Org.OData.Core.V1.Computed` without giving the vocabulary an alias. Those terms used to be kept but not acted on, so computed fields looked editable, and an update could be sent without the version its entity set requires and overwrite someone else's change. Core, Validation, Capabilities and Aster Data terms now work the same however they're written. An update without a version to such a set now fails with `VersionRequired` before anything is sent. If your code reads one of these from `annotations` by its full name, use the short one, such as `Core.Computed`.
- **Published record rules are checked when the metadata gives the Aster Data vocabulary another alias.** Their functions, such as `Sum`, weren't recognised under it, so only the server checked the rule.
- **`Schema.annotations`** holds the entity container's annotations, whether the metadata writes them on the container or in `$Annotations`.

### Preview (`@getaster/elements-preview`)

- **A live conversation or list no longer misses a change that arrives just as a read finishes.** The change notice was dropped, and the service sends no more until that change is read, so updates could stop until something else asked for a read. This affects conversations and lists that use `webDataChangeHints`.
- **`webDataChangeHints` can be imported from `@getaster/elements-preview/conversation`**, which registers no elements and doesn't need a DOM.

## 0.8.64

The mock server runs the engine from Aster Web Data 0.8.45, two file details are easier to use, live updates recover sooner after a failed read, and a list that can't load stops asking by itself.

### Mock server (`@getaster/mock`)

- **The engine is built from Aster Web Data 0.8.45.** It was 0.8.17. No change is needed in your application or its mock data.

### Files (`@getaster/elements-preview`)

- **The file chooser names the types you can add** when it refuses a file, such as "You can add: TXT and LOG.", when every accepted type has a plain name. The message box already did.
- **Actual size opens a long screenshot at its top.** An image more than twice as tall as it is wide used to open at its middle. Other images still do.

**If you translate the file chooser,** add the new `aster.files` texts: `typeAccepted`, `typeImages`, `typeVideo` and `typeAudio`. Until you do, they appear in English.

### Live updates (`@getaster/elements-preview`)

- **One failed read no longer holds back a change.** `webDataChangeHints` now tries the read again, soon at first and then less often, until it works. A busy service is normally left alone for about 30 seconds between rounds. Before, the change could stay unseen until the service ended the watch. This covers a service that can't be reached, times out or is busy. Other errors aren't tried again. A custom transport must report a lost connection as a `NetworkError`.

### Lists and grids (`@getaster/data`, `@getaster/elements`)

- **A list that fails to load no longer asks again and again.** Before, a grid or other view whose rows couldn't load repeated the request several times a second, and its message flickered. Now the error stays, even while other rows load, until someone chooses **Retry**, the list is refreshed or the query changes. Going to one of the failed rows with `focusIndex` or `scrollToRow` also tries again.

**If your own code calls `Collection.view`** and relied on it to repeat a failed request, call `refresh()`, or `ensure()` for those rows.

## 0.8.58

Attachment previews are easier to read and to use from the keyboard, and they say why a file can't be shown.

### Attachment previews (`@getaster/elements-preview`)

- **Slides and images show whole.** Before, a 4:3 slide or a tall image needed scrolling. Slides also have an **Actual size** button.
- **Arrow and page keys scroll as soon as a preview opens.** Before, you had to reach the file with Tab first. A PDF still needs focus in the browser's own viewer.
- **A file that can't be shown says why.** Password-protected files, older Office formats and files that look damaged each have their own message, with Download and no Retry. Retry remains where trying again could help, and for damage found only while the file is being opened.
- **No empty strip above a workbook** that has one sheet and nothing to note.

### Files in the message box (`@getaster/elements-preview`)

- **A refused file names the types you can add**, such as "You can add: images and PDF.", when every accepted type has a plain name.
- **Focus stays on the file** when you retry an upload, and when an upload ends. Before, it was lost to the page.
- **Each upload result is added to the live region for screen readers.** Before, one file finishing replaced the news that another had failed, and a repeated refusal added nothing.

### Dialogs (`@getaster/elements`)

- **`initialFocus` functions work when the content is set just before `show()`.** Before, the function ran before the content was drawn, so focus stayed on the dialog. A function that returns null is now called a second time.

**If you style the file buttons in the message box,** update your CSS: Cancel, Retry and Remove are now `aster-button` elements with the class `ac-draft-file-button`, not `ac-draft-file-action`.

**If you translate the message box,** add the new `aster.conversation` texts: `fileTypeAccepted`, `fileTypeImages`, `fileTypeVideo`, `fileTypeAudio`, `previewProtected`, `previewOldFormat` and `previewDamaged`. Until you do, they appear in English.

## 0.8.55

Shortened Excel cells now open in full in apps built with Bun.

- **Clicking a shortened cell shows all of its text in Chrome and Safari** (`@getaster/elements-preview`). In 0.8.53, apps that bundled the stylesheets with Bun still cut the text off with "…".
- **Aster's other element rules keep their intended strength in a Bun bundle too** (`@getaster/elements`, `@getaster/elements-preview`). Bun rewrote some of them so that they could override each other. After upgrading, remove any CSS override added specifically to reveal clipped Excel cell text. Keep the plugin in the [supported platforms guide](docs/guide/supported-platforms.md) if your application sets `dir` separately from the language.

## 0.8.53

Excel previews now calculate supported formulas when a workbook has no saved result. You can also read clipped cell text in full.

**For the calculated results, use `@getaster/office` 1.0.16.** If you serve its files yourself, copy them to a new versioned address and keep the previous ones for open tabs.

### Excel previews (`@getaster/elements-preview`)

- **Supported formulas without a saved result are calculated.**
  - *Before:* their cells were blank, with no explanation. This is common in files written by scripts, which often save formulas without results.
  - *Now:* the preview calculates them when it opens the file, for up to three seconds. A cell it can't calculate stays blank, and a note says that some results are unavailable. The preview also leaves results blank when it detects a dependency on an unavailable calculation. Results saved in the file are shown as they are.
  - *Check:* a workbook loader of your own can report blank cells through `formulasOmitted` in `OfficeSheetValues`.
- **Cells filled by one array formula all show their saved values.** Before, only the first did.
- **Text cut short by its column can be read in full.** Click a cell, or reach it with Tab and the arrow keys. Hovering shows the text too.
- **Text fits its columns better when the reader doesn't have the workbook's font.** Before, dates and headings were often cut short in columns wide enough for them in Excel.

## 0.8.51

People can add files to any form with the new file chooser, and reply to a specific message in a conversation. You can now see charts, pictures and formatting directly in an Excel attachment. If you allow writes to retry after sign-in, Aster UI now checks the service's response before trying again. When a save is refused, the message says if the problem is with something not shown on the page. Arabic and Hebrew messages can appear alongside English, each with its own text direction.

**Before you upgrade:** if you set `replay` on `Authentication`, read [Signing in again](#signing-in-again-getasterdata). The *Check* lines below name the tests and styles you may need to change.

### Conversations (`@getaster/elements-preview`)

- **Send shows when it is blocked.**
  - *Before:* Send, and Send now on a held reply, looked available while an earlier send was unresolved. Pressing them sent nothing. Send did the same when the message being answered was gone, or when the draft was unchanged from one set aside.
  - *Now:* the button is unavailable and gives the reason on hover and to a screen reader. It is available again once the cause is settled or the draft changes to something that may be sent. What is sent or refused is unchanged.
  - *Check:* an application test that presses Send in one of these states needs to expect an unavailable button. A composer of your own can read the reason from `session.sendBlocked`.
- **Replies to one entry in `windowedConversation`.** Set `replies: "entry"` and Reply answers the chosen entry, whose id reaches your `send` as `replyTo`. Without it, replies go to the conversation as before.
- **Checking an uncertain send in `windowedConversation`.** Give `checkSend` in its options and the composer offers Check status. Return the stored row, and the adapter shows it as it shows any other.
- **Messages read in their own direction.**
  - *Before:* every message followed the interface, so an Arabic or Hebrew message in an English interface was aligned left with its punctuation out of place.
  - *Now:* a message takes its direction from its first letter, and so do excerpts of it in replies. Text without letters follows the interface, and the side a message sits on doesn't change. Mark text drawn by your own `entryRenderer` with `dir="auto"`; see [Text direction](docs/guide/conversation-preview.md#text-direction).
- **Word, Excel and PowerPoint previews show their progress.** A file that takes a moment to open shows a bar where it will appear. One that opens quickly shows none. A loader of your own can report progress through `onProgress`; see [previews](docs/guide/conversation-preview.md).
- **Excel previews put charts and pictures alongside the cells.**
  - *Before:* a workbook showed plain values, with a note to download the file for its charts.
  - *Now:* cell formatting, table styles, conditional formatting, pictures, shapes, charts and sparklines are drawn, each in its place, and the values behind each chart are under Chart data. Hidden rows and columns stay hidden. The preview flags some omissions, including grouped shapes and SmartArt. See the [guide](docs/guide/conversation-preview.md#word-excel-and-powerpoint-previews) for formatting differences.
  - *Check:* a workbook loader of your own can supply these through `OfficeSheetValues`; without them the plain table is shown.
- **The preview's sheet, page and slide pickers are `aster-choice`.**
  - *Before:* they were the browser's own `<select>`, which looked different from the rest of the interface.
  - *Now:* they look and work like every other Aster choice. File types also read as words, such as "Excel workbook".
  - *Check:* an application test that uses `selectOption` on them needs to open the choice and pick the option. CSS for `.ac-preview-select` no longer applies.
- **Email cards keep their width under a `box-sizing` reset.** This was a known issue in 0.8.31. If you added `.ac-rendered { box-sizing: content-box; }` for it, you can remove the rule.

### Files in a form (`@getaster/elements-preview`)

- **New: a file chooser and drop area.** `aster-file-chooser` lets people add files to any form, with a progress bar, Cancel, Retry and Remove for each. Your application sends and stores the files; `FileUploads` checks them and tracks each upload. See the [file chooser](docs/guide/file-chooser.md).
- **A conversation can refuse a file for good.** Reject its `upload` with a `FileRefusedError` and the composer shows your message without offering Retry. Other rejections can be retried as before.

### High contrast (`@getaster/elements`)

- **The selected row in a list is outlined when the system forces its own colours,** such as in Windows contrast themes. Before, only a thin bar marked it.

### Controls (`@getaster/elements`)

- **A checkbox with its label beside it lines up with the text under it.**
  - *Before:* the hint, reason and error started under the box rather than the label. A long label left the box beside its middle line and could squeeze it.
  - *Now:* they start under the label and sit closer to it. The box keeps its size and stays on the first line. On touch the row is at least 44px tall.
  - *Check:* remove any CSS of your own that indents a check's hint or stops the box shrinking.
- **Read-only sliders and selects no longer scroll the page.**
  - *Before:* with a read-only slider focused, the arrow keys, Page Up, Page Down, Home and End scrolled the page. A read-only select did the same with Up, Down and Space.
  - *Now:* the keys do nothing there. Tab still moves on, and the value can still be read.
- **A select made read-only while its list is open closes and stays closed.** Before, the list opened again by itself once the select was editable.

### When the service refuses a change (`@getaster/data`, `@getaster/elements`)

- **An action's error can go on the field it is about.** When an action that publishes or submits a record fails, pass the error to the new `edit.showFailure(error)`. The form shows it as it shows a failed save, beside the field when the service names one. [Edit drafts in an SAP CAP service](docs/guide/sap-cap-drafts.md) shows the whole sequence.
- **People are told when a problem isn't on the page.**
  - *Before:* a refusal that no field could take showed only "We couldn’t save your changes."
  - *Now:* it adds that the problem is with something not shown, or that the service didn't say what to change. This applies whether or not you set `personal`, including to `[]`. The service's own words still appear only for the codes you list there.
  - *Check:* a test that compares the whole message needs the new sentence. Reword it under `aster.outcome.elsewhere` and `aster.outcome.unexplained`.
- **A refused deletion no longer says "Something went wrong on our side."** That is kept for a failure of the service.
- **Filtering by a related record's field explains itself.** Sorting and selecting take a path such as `agency/name`, but a filter uses `via`. The error now says so, and [the data guide](docs/guide/data.md) shows a search by related names.

### Signing in again (`@getaster/data`)

- **If you allow writes to retry after sign-in, Aster UI now checks the service's response before trying again.** This affects applications that set `replay` on `Authentication` to allow writes. By default only reads are repeated.
  - *Before:* once `replay` allowed it, a write was sent again after any answer your `challenge` recognised, and after a 401 whose error was cut off.
  - *Now:* it is sent again only after a 401 that states no outcome, or an answer that states `NotApplied`. Otherwise the outcome is reported as unknown, so the person can check first.
  - *Check:* if your service answers an expired session with another status, such as 403, writes are no longer repeated after signing in. If it always refuses them before running, [turn that answer into a 401](docs/guide/authentication.md#choose-which-operations-may-replay) in your transport.
- **An error that is cut off no longer counts as "not saved".** A 401 in that state is reported as unknown, and an edit that meets a cut-off 412 is not sent again by itself.
- **One unreadable detail in an error no longer hides the rest.** Before, a malformed entry in `details` lost the error's code, message and stated outcome, so a write that may have been saved could be reported as not saved or sent again. Now the entry is skipped and the rest is kept.

### Offline mock service (`@getaster/mock`)

- **Failed writes say what happened to them.** The mock now runs the engine from Aster Web Data 0.8.17, whose errors state whether anything was saved.
  - *Before:* a write the mock refused could show "We couldn’t confirm whether your changes were saved."
  - *Now:* when nothing was saved, it shows "We couldn’t save your changes."
  - *Check:* a test that expects the older message for a refused write needs the new one.

### Office previews

- **Previews download less.** This comes with `@getaster/office` 1.0.14. Word loads its editing tools only when someone starts editing, and a second file of the same kind on a page opens without downloading the engine again. Update the package to get the fuller Excel previews too. Your code stays the same. Keep serving the previous version's files for a while, so people with a document already open can still start editing.

### Checking your code (`@getaster/elements`, `aster-lint`)

- **File lists may include test and declaration files.**
  - *Before:* naming a JavaScript or TypeScript test file (`.test` or `.spec` before the extension) or a `.d.ts` file made the run exit 2, even when the other files passed.
  - *Now:* those files are skipped with a note on standard error, and the exit code is the result for the files that were checked. If every file you name is one of these, nothing was checked, so the run still exits 2 and says why.
- **Only the documented script extensions are read.** `.mtsx`, `.ctsx`, `.mjsx` and `.cjsx`, which are not TypeScript or JavaScript extensions, used to be checked as scripts. A directory scan now leaves them out, and naming one exits 2 as an unsupported type. Rename such a file to `.tsx` or `.jsx` to have it checked.

## 0.8.31

If a reply might already have reached the server, the conversation composer now asks you to check before sending again. Failed saves say more too: when only part of a change was kept, or the service may have done something outside its own data, the message says so and offers Check status.

- **Conversations:** choose which side each person's messages sit on, pin the message a ticket is waiting for, show upload progress, and open attachment previews from your own file list.
- **Grids, panes and lists:** set a grid's layout for narrow and medium widths, switch between split panes with tabs, open sheets from any edge, and open list rows with one click.
- **Checking your code:** `aster-lint` reads Astro templates and fails a run that checked nothing.

**Before you upgrade:** read the breaking changes, especially if you render custom conversation entries or pass file lists to `aster-lint`, and the known issues after them.

### Breaking changes

- **`aster-lint` fails a run that checks nothing** (`@getaster/elements`, `aster-lint`).
  - *Before:* a scan that found no supported file reported "0 files checked" and exited 0, and a file of an unsupported type named on the command line was skipped without a word.
  - *Now:* when no supported file is found, it says so on standard error and exits 2. When you name a file of a type it does not read, it lists that file and exits 2, even if other paths were checked and even if they had findings. `.astro` files are now checked, and an Astro file whose markup it cannot fully follow is reported as `astro-incomplete`, a finding that exits 1 and cannot be silenced with `aster-allow`.
  - *Migrate:* point the command at the directories or files that hold the application's sources, and remove unsupported files from the argument list. Expect new findings in `.astro` files. Move code the Astro scan cannot follow into the frontmatter.
- **Custom conversation entries are drawn inside a wrapper** (`@getaster/elements-preview`, `entryRenderer`).
  - *Before:* the pane placed what an `entryRenderer` returned directly in the entry, so `.ac-entry > .my-card` reached it.
  - *Now:* the output is inside `div.ac-rendered`, which has no box of its own (`display: contents`), except around an `.ac-email` card, where it sizes the card to the text measure. The card's outer width is unchanged, except as described under Known issues. A selector that reaches your output through the pane's structure, such as `.ac-entry > x`, no longer matches.
  - *Migrate:* give the root your renderer returns a class you own and style it by that class alone. See [Upgrading](docs/guide/upgrading.md#08x-patch).
- **Custom conversation entries are cached** (`@getaster/elements-preview`, `entryRenderer`).
  - *Before:* the renderer ran again on every update of the pane, so a control inside a custom entry could lose focus when the reader scrolled or focused a link.
  - *Now:* an entry's view is kept until the entry object is replaced, the renderer is replaced, or a signal the renderer reads changes.
  - *Migrate:* update a message by giving the pane a new entry object with the same `id` rather than changing the old one. Read viewer or permission state from a signal inside the renderer, or assign a new `entryRenderer` when it changes.
- **A conversation send that may have been stored blocks further sends until it is resolved** (`@getaster/elements-preview`).
  - *Before:* after any failed `adapter.send` the person could send the draft again, or send something else, at once.
  - *Now:* when it is unknown whether the message was stored, or it was only partly applied, `send()` and `sendNow()` are refused until a check finds the entry, the service confirms it was not sent, or the person chooses **I found it** or **Set it aside**. `session.sendOutcome` and `session.sendGuard` expose the state, and the composer words it.
  - *Migrate:* add `checkSend({ key, scope, signal })` to the adapter so the guard usually clears by itself, and make `send` idempotent on `key`. Code that retried by calling `send()` again must wait for the guard to clear. See [Upgrading](docs/guide/upgrading.md#08x-patch).
- **`DataContext.create` refuses names that are not fields** (`@getaster/data`).
  - *Before:* a flat create ignored or sent keys that were not properties of the entity type, such as the annotations on a row read from the service.
  - *Now:* every key must be a field or an owned navigation, or the call throws a `TypeError` before anything is sent. Owned children in `values` are created with the parent in one deep insert.
  - *Migrate:* drop annotation keys and navigations that are not owned before creating from a row you read. See [Upgrading](docs/guide/upgrading.md#08x-patch).
- **`WriteOutcome.applied` can be `"partial"`** (`@getaster/data`, TypeScript and run time).
  - *Before:* `applied` was `"yes"`, `"no"` or `"unknown"`.
  - *Now:* a service that says it kept some of a write gives `"partial"`. A `switch` over `applied` that must cover every case no longer compiles.
  - *Migrate:* handle `"partial"` like `"unknown"`, except that sending the same write again could repeat the part that was kept. Offer Check status, not Try again.
- **A create whose outcome is unknown is not sent again by an edit model** (`@getaster/data`, `EditModel`).
  - *Before:* a form could save again after a create whose response was lost, and could create the record twice.
  - *Now:* `EditModel.save()` sends nothing while `EditModel.unresolvedCreate` holds the create. Edits stay available. A refusal the service marks as a correctable validation error does not set it.
  - *Migrate:* check the service for the record by a reference your application assigned before saving, then call `EditModel.resolve(attempt, { key })` or `resolve(attempt, "not-applied")`. The guard is held in memory, so check before offering a restored form.
- **`fetchTransport` treats every failed request as possibly sent** (`@getaster/data`).
  - *Before:* a failure while the browser reported itself offline was `NetworkError.sent === false`, which made a write count as not applied.
  - *Now:* `sent` is always `true` for `fetchTransport`: a dropped connection cannot be told from a request that never left, and a browser that reports itself offline can still reach a service on the same machine or network.
  - *Migrate:* none for most applications; a failed write now reads as unknown, not as not applied. A custom transport that can prove the request never left still passes `false` as the fourth constructor argument.

### Known issues

- **Right-to-left pages bundled with Bun.** Bun's CSS bundler ties mirroring to the page's language instead of its `dir`, so a page with `lang="en" dir="rtl"` mirrors only in part. A short build plugin keeps the direction rules: see [Right-to-left pages bundled with Bun](docs/guide/supported-platforms.md#right-to-left-pages-bundled-with-bun). Earlier releases are affected too.
- **`aster-lint` and file lists.** Naming a JavaScript or TypeScript test file (`.test` or `.spec` before the extension) or a `.d.ts` file makes the run exit 2, even if the other files pass. Run `aster-lint` on directories, which skips those files, or filter them out of a staged-file list and skip the command when nothing is left.
- **Email cards under a `box-sizing` reset.** An unlayered `* { box-sizing: border-box }` makes an email card in a conversation 2ch narrower. Add `.ac-rendered { box-sizing: content-box; }` to the application's stylesheet to keep the width.

### Conversations (`@getaster/elements-preview`)

- **Pane chrome and reader sides.** `chrome` on `aster-conversation-pane` and `aster-conversation-reader` takes `header`, `position`, `events` (`"line"` draws an event as one quiet centred line), `own` (`"tint"` or `"end"`) and `sides` (`"start"` or `"end"`); `chrome: false` hides the header and the position row. `selfId` names the reader, marks that person's entries `data-own` and `data-role`, and drives `own`. With `chrome.sides`, each entry's `side` (`"own"`, `"other"` or `"neutral"`) seats a team's entries together, relative to whoever reads, with start and end following the page direction. The application decides each side. `Alt+End` still goes to the latest entry when the position row is hidden.
- **Measure and padding.** `--aster-conversation-measure` sets the longest line of message text (`76ch`, or `none`), and `--aster-conversation-pad-inline` and `--aster-conversation-pad-block` set the space around the history, header and composer.
- **Awaited message.** `awaiting` takes an entry id or `{ entryId, excerpt?, label? }`. While that entry is out of view, a strip above the composer names it with a **Show message** button that loads the window around it. `reveal(entryId, { block })` scrolls to an entry with `block` set to `"start"`, `"end"` or `"nearest"`, and resolves to whether it was shown.
- **Attachment preview from your own list.** `pane.previewAttachment(files, { index, opener })` opens the preview sheet for an application's own file list and returns whether it opened. `pane.attachmentPreviewState(file)` says whether a file can be previewed (`true`, `"too-large"`, `"type"` or `"unavailable"`), so a Preview button can appear only where it works.
- **Attachment details.** `ConversationAttachment.details` is a list of short texts, such as a page count or a scan result, shown after the size in the chip and in the preview.
- **Measured upload progress.** A composer attachment's `progress` reports the fraction sent. The chip shows a determinate bar named with the file and the whole percentage, an indeterminate bar until you report, and Cancel and Retry. Each file's upload carries a stable `attempt` across retries, so your service can stage it once. The bar's filled part stays distinct from its track in light, dark and forced colours.
- **Write outcomes in sends.** `writeOutcome(error)` from `@getaster/data` words any write your adapter sends. The composer says whether a failed send was not applied, may already have been sent, was only partly sent, or was stored but cannot be shown, and names effects beyond the service. After a lost answer, **Check again** looks up each send set aside, and a changed draft that shares a file with an earlier send says so.
- **`windowedConversation` passes files and replies.** Its `send` option now receives `attachments` and `replyTo`, so a draft with files or a reply target is stored whole.
- **One session per audience.** The guide shows replies and internal notes as two sessions, so drafts, files, held replies and keys stay with their audience.
- **Rich text toolbar.** The style button shrinks to its text in a narrow field, so the toolbar keeps one more control on its row.
- **Fixed.** The file announcer starts afresh when a pane switches sessions. A retry after a failed held send reuses its send key. A pane accepts a toaster in its reader's composition.

### Save outcomes (`@getaster/data`, `@getaster/elements`)

- **What the service stated.** An error carries `ODataError.outcome` (`"not-applied"`, `"partial"` or `"unknown"`, from `@AsterData.Outcome`), `externalEffects`, `databaseRolledBack` and `wellFormed`. Contradictory or malformed signals read as unknown, so no malformed answer makes a resend look safe.
- **`WriteOutcome` fields.** `externalEffects` is set when the service ran code that may have had effects outside its databases, such as mail sent, and `databaseRolledBack` when only those effects are in doubt. `correctable` is set for a well-formed 400 or 422 `ValidationFailed` that states no outcome, so a person can correct the values and save again deliberately.
- **Wording.** `aster-problems` says "Only some of your changes were saved" for a partial write, names effects elsewhere, and offers Check status. An action's 404 no longer claims the record is gone.
- **Resends.** After a 412 the automatic resend happens only when the save carried `If-Match`, the 412 states no other outcome, the reload brought a new ETag, and no earlier attempt of the edit is unsettled. A 401 whose error says the write may have applied is returned as it came, never replayed by `Authentication`.

### Elements (`@getaster/elements`)

- **Sheets from any edge.** `Dialog.edge` is `"bottom"` (default), `"top"`, `"left"` or `"right"`. The swipe to dismiss goes toward the edge the sheet came from, and `"left"` and `"right"` do not mirror in right-to-left text. A left-edge sheet holding a Sidebar suits phone navigation. For a list inside a sheet, `overscroll-behavior-y: contain` keeps its scroll from moving the sheet; the overlays reference explains when to use it.
- **Grid at narrow widths.** `Grid.responsive` sets, per shared breakpoint of the grid's own width, `narrow.layout` (`"cards"` or `"rows"`), `narrow.frozen` and `medium.frozen`; `narrowLayout` is sugar for the layout. Fixed-width columns wider than the grid scroll inside it in Firefox and Safari instead of spilling out.
- **Split tabs.** `chrome.switcher: "tabs"` on `aster-split` draws a tab list above the one visible pane in single-pane mode, named by `labels.start` and `labels.end`, and fires `active-change`.
- **Listbox activation.** `Listbox.activation = "click"` opens a row with `row-open` on a plain click; the default `"double-click"` is unchanged. A click on a control inside a row leaves the control's own action alone.
- **Button disclosure.** `Button.disclosure` draws a chevron on a button with `popup` set to `"menu"` or `"listbox"`, without changing its accessible name.
- **Tile grid text.** `TileGrid.labels` rewords one grid's text, such as `record` ("1 device") and `recordCount` ("{count} devices"), and a count of one now reads "1 record" in place of "1 records". An unknown key or non-string value throws a `TypeError`. The status text follows its own direction on pages that mix them.
- **On-screen keyboard.** On iOS, a tap on a dialog or sheet's Done or Save with the keyboard up lands on that button instead of only closing the keyboard.
- **Status icons.** With `labelled = false` and a `reason`, the reason names the icon and the status word beside it is announced once. A tooltip no longer repeats its text on a trigger whose `aria-label` is already that text.
- **Hidden charts.** In forced colours, a hidden chart leaves no blank surface above its text alternative.

### Fixed

- **Combined stylesheet.** `styles/aster-ui.css` now includes the field selection and loading screen styles. Browsers ignored them, and Bun refused to bundle the file.

### Tooling

- `aster-lint` checks Astro templates with the same rules as HTML, skipping the frontmatter, `<script>` and `<style>` bodies and `{…}` expressions, with an `aster-allow` comment working as in HTML.
- Its `native-select` finding says when to use `aster-select` (a field bound to an edit model) and when `aster-choice` (a standalone value), and a hand-made `<progress>` for an upload is pointed to the composer's measured progress.
- New guides: [Show trends and status](docs/guide/trends-and-status.md), duplicate-submission handling after a lost response in the authentication guide, and an Upgrading guide.

## 0.8.2

Aster UI 0.8 makes failed saves honest and recoverable. `@getaster/data` reports whether a failed write took effect, why, whether retrying is safe and the service's reference, and the elements word every failure from that: "We couldn’t save your changes" only when the service proves nothing was applied, otherwise "We couldn’t confirm whether your changes were saved", with Check status. Conversations in `@getaster/elements-preview` gain files, replies to one entry, review before sending, Undo send and an attachment preview, with optional Word, Excel and PowerPoint previews through Aster Office. One motion preference now governs every Aster animation, and grids, tiles and list editors use it to keep people's place while data changes.

### Breaking changes

- **Typed filter values** (`@getaster/data`, TypeScript only). In a typed context, a `filter` value now has its field's type. An Int64 or Decimal value is the exact string from its source, a field with allowed values takes one of them, and `contains`, `startswith` and `endswith` take only text fields.
  - *Before:* any value was accepted for any field, so `value: 1234.56` on a Decimal field compiled and could already be rounded.
  - *Now:* such a filter fails to compile. Nothing changes at run time.
  - *Migrate:* pass Int64 and Decimal values as strings (`value: "1234.56"`), and apply text operators to text fields only.
- **Custom themes require `--aster-t-flash`** (`@getaster/elements`). This controls how long a changed record is highlighted. Add `--aster-t-flash: 1.2s;` alongside the other motion tokens to match the built-in themes. Run `bunx aster-theme-check path/to/theme.css` on the theme entry file.
- **Dialogs ask before closing over unsaved edits** (`@getaster/elements`, `Dialog.unsaved`).
  - *Before:* closing a dialog, sheet or window discarded edits in its form.
  - *Now:* the default `"ask"` offers Keep editing and Discard changes in place when an `aster-form` in the dialog has unsaved edits.
  - *Migrate:* if an action saves the form outside `model.save()`, call `model.accept(saved)` with the returned `StoredRecord` before closing. Use `model.accept()` only when the current values match the confirmed save. Keep the draft if the outcome is uncertain. Use `unsaved = "allow"` for dialogs that deliberately close without asking, such as a draft that survives reopening. Use `beforeClose` for a custom close policy.

### Save outcomes

- `WriteOutcome` on every failed write says whether it was applied (`yes`, `no` or `unknown`), the kind of failure, whether a retry is safe, after a fix, later, after signing in or only after checking, and the service's reference. A write is `no` only when the service marks it not applied, answers 401, or was never sent. An unmarked 400 or a lost connection stays `unknown`, and a later 401 does not turn an earlier uncertain write into a refused one.
- `aster-problems` words a failed save, links each problem to the field or step to fix, and offers the recovery the outcome allows: Try again, Check status or Sign in. Forms always show it. `aster-steps` shows a wizard's steps with the problems a save found on each.
- A failed grid row says what kind of failure it was and can be found again. `showOutcome` puts a failure with no surface of its own, such as a toolbar action, in a toast that keeps its reference. `runWrites` reports a sequence of writes step by step.
- A 202 Accepted is pending work, never a saved record. A committed create is never sent again, and a list save never creates a row unlinked from a parent that failed.
- `AuthenticationError.status` gives the challenge the request itself received, so a write challenged with 401 whose sign-in failed reports `applied: "no"`.

### Conversations (`@getaster/elements-preview`)

- A draft carries files, attached, dropped or pasted, uploaded as they are added. A reply can answer one entry. `review` checks a draft before it is sent and can ask for an edit, approve or stop. Undo send holds each reply for a few seconds, with Undo in the composer and in a toast whose thin bar shows the time left.
- Entries list their files, each with its own compact Preview and Download. Images, logs, JSON and PDFs preview in a sheet. Logs are read in parts, and a file the preview cannot show says why beside its Download. `ConversationAttachment.preview` names a smaller copy to preview, while Download still fetches the original.
- Word, Excel and PowerPoint attachments (DOCX, XLSX, PPTX) can preview too, through Aster Office. It is optional: give `attachmentPreview.office` a loader per format, such as `() => import("@getaster/office/docx")`, and each engine loads only when someone first previews a file of its kind. Documents and slides show a page at a time; a workbook shows a read-only table per sheet. Without a loader those files keep Download only. Previews are read-only for every kind.
- Entries can carry an author's avatar and role and the application's own data types, and order by exact numbers. A windowed adapter follows its window live and keeps the reader's place.

### Motion

- One motion preference governs every animation, set by the app and overridden by components, and off under `prefers-reduced-motion`. `switchViews` crossfades between views from an anchor.
- Grid sorts, filters and groupings keep the current rows until the new ones arrive, then slide nearby rows or crossfade. Opening a group or tree node makes room. A saved row slides to its new place. A dragged list or tree row shows its picture at the pointer, and over a tree it takes the indent it would have.

### Also new

- Standalone `aster-field` and `aster-choice` take part in native forms, with validation and reset.
- A toast can show the time left before something happens on its own (`ToastOptions.deadline`).
- `setDensity` sets a container's density, and a reading type role sizes long-form text.
- Relative dates count days in the context's business day zone and move on at midnight.
- `@getaster/mock` fills included fields from the service's published `AsterData.IncludeFrom`.
- `@getaster/mock` runs related names (`AsterData.concat` and `AsterData.concatDistinct` in a request calculation), so a grid column listing related records' names works offline, sorting, filtering and paging as against the service.

### Fixed

- With an on-screen keyboard, a dialog or sheet keeps Close, the focused field, its actions and the unsaved question within reach.
- A drag that starts inside a dialog and ends on its backdrop no longer closes it.
- In Firefox, pressing a toast's action while another toast stayed could stop every toast timer, so notices never left. They now time out as usual.
- A server error on a field is announced once, by the save summary.
- After a 412, the automatic resend sends only the submitted fields, and what was typed meanwhile stays pending.
- Tile grids, listboxes and list editors accept plain text for their empty state, in YAML too.

## 0.7.4

`@getaster/data` fixes deep updates that change a child's own collections. Such a change is now sent as a list of changes, so the service leaves the other members alone, and a child the update deletes disappears from every view. `@getaster/mock` is built from Aster Web Data 0.6.1.

### Breaking changes

- **Nested collections in a deep update say whether their child is new or existing** (`@getaster/data`, `DataContext.update` and `ODataSource.update` with `deltas`).
  - *Before:* an entry's `nested` collections were always sent as plain arrays. Under a child that already exists, a plain array is the full set of its members, so a service could delete every member the array left out, including the siblings of a member you meant to remove.
  - *Now:* an entry with `nested` takes `mode`.
    - `mode: "existing"` sends each nested collection as `<navigation>@delta`, and the service applies exactly those changes.
    - `mode: "new"` sends it as the new child's initial set.
    - Without `mode`, an entry whose values hold no key property and no annotation is still treated as new. An entry with a key property or any annotation (such as `@id` or `@odata.type`) and a nested navigation throws before anything is sent, as does any other `mode` value. So does a removal, link or unlink in a new child's initial set.

    Edit models are unaffected: they mark the new rows they nest.
  - *Migrate:* add `mode: "existing"` to entries for children that exist, and `mode: "new"` to new children whose key you assign. Entries without `nested` need no change. See `DataContext.update` in the data reference for an example.

### Fixed

- A child deleted through a deep update now leaves the shared store and every collection over that child set once the service accepts the update, as after `DataContext.remove`. An open form on it shows it as deleted. An unlinked record stays, and nothing is removed when the save fails.
- The `@getaster/mock` engine is built from Aster Web Data 0.6.1. Keys and computed values in an update body are now ignored instead of refused, and an update with `If-Match: *` to a deleted record is answered 412.

## 0.7.1

Aster UI 0.7 lets people choose how densely their screen is packed: Dense, Standard, Light and Consumer, at page level or for any part of it, with text that follows through a small set of type roles. `@getaster/data` makes OData updates safer: an update can no longer recreate a record someone else deleted, and the client follows the service's edit links and refuses answers it cannot read. Right-to-left layout in the showcase and documentation now follows `dir`, whatever the language.

### Breaking changes

- **`ODataSource.update` without a version** (`@getaster/data`).
  - *Before:* an update for a record the client held no ETag for was sent with no precondition. A service that treats PATCH as an upsert could then recreate a record someone else had deleted.
  - *Now:* the client never sends an unconditional update.
    - If the entity set declares `Core.OptimisticConcurrency`, including as an empty list, nothing is sent. The call fails with a 428 `ODataError` coded `VersionRequired`.
    - If the annotation is present but is not a list the client can read, nothing is sent. The call fails with status 0 and the code `AmbiguousConcurrency`.
    - Otherwise the client sends `If-Match: *`, so a record that is gone is answered 404 or 412 and never created.
    
    A tag the service issued is always sent, even when the set declares no annotation.
  - *Migrate:* read the record before updating it so the client holds its ETag, or pass `ifMatch`. Handle `VersionRequired` by reloading the record.
- **Tracked-query removals can carry an `id` instead of a `key`** (`@getaster/data`). A delta entry whose `@id` is not a key predicate is reported as `{ kind: "remove", id }` with no `key`. Code that reads `change.key` on every removal must also handle `change.id`.

### Added

- **Densities:**
  - Set `data-density` (`dense`, `standard`, `comfortable` or `consumer`) on the page or on any element. Every token is recalculated at that boundary.
  - Form, Section, Window, Dialog and Dashboard take a `density` property.
  - `comfortable` is shown to people as "Light". `consumer` uses 3rem controls and `rem` text that follows the browser's font size.
  - `densityOf`, `normaliseDensity`, `DENSITY_ALIASES` and `TYPE_ROLES` are exported.
  - See the new density and typography guide.
- **Type roles:** `--aster-type-title`, `-panel`, `-section`, `-record`, `-support`, `-label`, `-value` and `-action`, with matching `--aster-line-*` tokens. They replace local font sizes.
- **aster-lint:**
  - The new `css-font-size` rule recommends a type role where a stylesheet sets a fixed font size. It is advisory: it never fails a run unless you opt in with `--error css-font-size`, or `errors: ["css-font-size"]` from code.
  - The lint also accepts the documented loading-screen properties.
- **OData edit links:** the client keeps the `@odata.editLink` the service sends, as `StoredRecord.editLink`, and sends update, delete, bound actions and reloads there. A link outside the service root fails with `InvalidEditLink` before anything is sent.
- **Colours in the ECharts adapter:** `echartsAdapter` accepts any CSS colour in a chart option, including relative colours, `oklch()`, `color-mix()` and `var()`. Colours are recalculated when the theme or scheme changes.

### Fixed

- A 2xx answer that is cut off or is not a JSON object fails with an `ODataError` coded `InvalidResponse`. Nothing is stored, and an edit being saved stays as typed.
- Operation members (`#Namespace.Operation`) are left out of records and never sent back in a write.
- Metadata: `$Include` aliases, properties redefined in a derived type, and `Scale` values `floating` and `variable` are read correctly.
- Rich text no longer splits a word when Enter is pressed during an IME composition.
- Charts in which a hovered bar used a CSS relative colour lost its fill and ignored clicks. They now keep both.
- On phones, Mail keeps several drafts, Back and Compose usable on narrow screens. The tab bar scrolls with chevrons only when it overflows, and repeated taps no longer zoom.
- The showcase and documentation builds keep `:dir()` and logical offsets, so right-to-left layout follows `dir` rather than the page language. The package stylesheets were not affected.
- The `@getaster/mock` engine is built from Aster Web Data 0.5.8, which refuses numbers with huge decimal exponents.

## 0.6.85

`@getaster/data` now copes with the ways real OData services answer writes,
so a save the service accepted is never lost, repeated or shown as unsaved,
and a change made by someone else is never silently overwritten or deleted.
The client also reads OData 4.01 payloads that use short control names.

### Fixed

- A save answered `204 No Content`, or without the record, now counts as
  saved. The client reads the record once to learn its saved state and ETag;
  it never sends the change again.
- If that read fails, the save still resolves, `Saved.unconfirmed` is `true`
  and the edit model's `formError` says the latest version couldn't be
  loaded. Before anything more is written, deleted or sent a bound action,
  the record is read again. If that read fails, nothing is sent and the call
  fails with an `ODataError` whose code is `VersionUnconfirmed`. If someone
  else has changed the record, the request is refused as a conflict (412) so
  the usual conflict handling applies. A delete or bound action compares
  every user-editable field, not only the ones that were saved.
- A record created with an answer that carries no entity (`204`, or `201`
  with an empty body) is read from the `Location` or `OData-EntityId`
  header, so it is no longer treated as new and a second save updates it
  instead of creating it again.
- A changed entry in a delta replaces only the properties it carries; the
  tracked row keeps the rest.
- OData 4.01 short control names (`@etag`, `@count`, `@nextLink`, `@type`)
  are read alongside the `@odata.` forms.
- Every request sends `OData-MaxVersion: 4.01`, and requests with a body send
  `OData-Version`.
- A navigation inherited from a base type finds its target through the base
  type's entity sets.
- An `Edm.Binary` key is written in the URL as `binary'<base64url>'`.
- An error whose target is not a property of the record, such as a header,
  is shown as the form's error instead of being dropped. A `$metadata`
  document in CSDL XML is reported as unsupported rather than as unreadable.

## 0.6.63

Each Aster control can now be loaded on its own, so a page that needs one
dialog no longer downloads the whole library. Modal dialogs keep the page
behind them still, and the app loading screen fits inside any mount point
and can show a retry when the app fails to start. The Mail example in the
showcase now previews attachments and is available in Chinese and Japanese.

### Added

- Every control can be imported on its own from a subpath named after its
  class, such as `@getaster/elements/dialog`, `@getaster/elements/toaster`,
  `@getaster/elements/date-field` and `@getaster/elements/grid`. A subpath
  registers only its control and the controls it renders, so a page that
  opens one dialog loads about 13 KB of compressed JavaScript instead of the
  whole library. The main `@getaster/elements` entry is unchanged.
- The app loading screen can show a failure message and a retry button. Put
  an element with the `aster-app-loading-failure` class and a native button
  with the `aster-app-loading-retry` class in the screen's markup, and set
  the `data-failed` attribute when the app cannot start. aster-lint accepts
  the button.
- `--aster-app-loading-min-size` sets the loading screen's minimum height
  (default `100dvh`). Use `100%` when the mount point already fills the page
  inside a frame or padding.

### Changed

- While a modal dialog is open, the page behind it no longer scrolls and
  elastic overscroll is suppressed. The dialog keeps the space of the page
  scrollbar so the layout does not shift, and releases it when the last
  modal closes.

### Showcase

- Mail previews PDF, image, text, CSV, Excel and PowerPoint attachments and
  the sample Word document, and keeps Download for every attachment. Office
  files open with `@getaster/office`, loaded only when that format is
  previewed. Browsers without a built-in PDF viewer render PDFs locally.
- Mail is available in Simplified Chinese and Japanese, and its language
  menu shows each language in its own name and in English.

## 0.6.0

Aster UI apps can now show and accept dates and numbers the way each
person's region writes them, translate Aster's built-in text, and lay out
right to left. Each setting follows the page around the components, so a
change applies to views that are already open.

React 19 apps can now use Aster UI through the new `@getaster/react`
package, with Vite and Next.js starters. Apps can also show a loading screen
before their code arrives and follow the system colour scheme.

### Added

- New package `@getaster/react`. `@getaster/react/data` gives React
  components hooks over the collections, selections and edit models an app
  already has (`useCollection`, `useSelection`, `useEditModel` and
  more), so ordinary React inputs and tables, including shadcn/ui controls,
  share records with Aster components. It needs neither the custom elements
  nor React DOM. `@getaster/react` adds JSX for the Aster elements
  (`registerAsterElements`), `useAsterContent` for React content inside them,
  and `CompositeHost` for workspaces. Vite and Next.js starters show both
  integrations.
- An app loading screen that paints from the page's own markup before any
  module loads: `.aster-app-loading`, with an optional mark whose
  `.aster-app-loading-part` elements build up in turn. It waits 250 ms
  before fading in, so a quick start never shows it. With reduced motion,
  the mark pulses instead. Add `data-failed` to stop the animation when
  startup fails. It is included in `elements.css`, and
  `@getaster/elements/styles/app-loading.css` works on its own.
- `followScheme()` sets the colour scheme from the system preference and
  follows changes to it. `choose("light" | "dark" | "system")` remembers a
  manual choice for the tab's session across pages, and `preview` shows a
  scheme without saving it. Give independent apps on one origin their own
  `storageKey`.
- `Split.narrow = "single"` shows only the `Split.active` pane at narrow
  widths instead of stacking both, for list-and-detail layouts on phones.
  Both panes stay mounted, and the hidden one is inert. `Split.narrowed` and
  the `narrowed-change` event tell the host when to show its own Back control.
- `Field.inputDirection` (`"auto"`, `"ltr"` or `"rtl"`) sets the direction of
  the typed value, for example `"ltr"` for an email address on a
  right-to-left page. Rich text takes `settings.direction` for its editable
  content.
- `createRegionalFormats` resolves a person's formatting locale and time zone
  from their override, the app's default and the browser. Provide its
  `resolved` signal as `PageScope.regional`. Grids, forms, date and number
  fields, meters and sparklines in the scope then show calendar dates,
  timestamps, numbers, currencies and percentages the region's way. Every
  digit of a Decimal or Int64 is kept. `formatDate` and `absoluteTime` take
  an optional regional context.
- Number fields, date fields and grid range filters under a regional scope
  read typed values the region's way, for example `1.234,5` and `23.11.2026`
  under German formats. ISO dates are always accepted. Text that can't be
  read only one way, such as `1.5` under German formats, stays as typed and
  fails validation. A value typed before a region change is still read the
  way it was started. The date picker starts its week on the region's first
  day and uses its month and day names.
- `createMessages` and `PageScope.messages` translate Aster's built-in text.
  Lookup falls back through the language's parent tags to the app's default
  language, and plural forms follow `Intl.PluralRules` for the language the
  text is in. `asterMessages()` lists the English text to translate. A
  component's own `labels` setting still takes precedence.
- Components follow the reading direction of the nearest `dir`. Set it beside
  `lang` with `languageDirection(language)`. Layout, scrolling and resize
  handles follow the direction. So do Left and Right in grids, trees, menus,
  tabs, sliders, calendars and radio groups. Icons that point are mirrored.
  Window positions count from the inline start, so a saved layout reopens
  mirrored. Menu shortcuts can name `ArrowStart` and `ArrowEnd`. Chart and
  sparkline time axes keep running left to right. `isRtl`, `inlineStep`,
  `inlineSign`, `inlineSpan`, `scrollFromStart` and `scrollToStart` are
  exported for custom components.
- `EditModel.set` takes `{ unread: true }` for text a control couldn't read.
  The text is kept, including in `EditDraft.unread`, and the field fails
  validation until it is set again. `EditModel.unread` lists those fields.
  A bound number field uses it, so a draft saved and resumed with unreadable
  text can't be saved over the stored value.

### Changed

- Under `PageScope.regional`, editable date fields show dates in the region's
  format, such as `23.11.2026` or `Nov 23, 2026`. Previously they kept
  Aster's default format, such as `23 Nov 2026`, while editing was available.
  Pages without a regional scope are unchanged. Typing the displayed text
  reads it back as the same day.

### Fixed

- Selecting **Move** or **Resize** on a dashboard widget or window keeps
  focus on the button and opens a panel with instructions and tap controls,
  so the arrow keys work at once. The panel stays inside the viewport and
  fits its labels on narrow screens.
- Using the arrow keys to move to a Grid column outside the visible area now
  scrolls it into view.
- Long menus, and menus that grow after `Menu.replaceItems`, stay inside the
  viewport and scroll.
- An open suggestion list updates when its suggestions are replaced.

### Known limitations

- In Firefox, a menu, tooltip or other anchored overlay inside a section whose
  direction differs from the document's can be misplaced. A page that reads
  one way throughout, with `dir` on `<html>`, is placed correctly in every
  browser.

## 0.5.110

Text fields and forms can offer suggestions while still accepting any valid
text. Validators and search tools can select and reveal a range in the
preview rich text editor. Picker columns use the same value formatting as
Grid and Form, and refreshing a grouped Grid now updates the records in its
open groups.

### Added

- Field and Form accept optional suggestions for free-text fields. Supply
  a string list or a PickerOptions source, then let users pick a suggestion
  or enter any text accepted by the field's validation.
- The preview rich text editor can select and reveal a range reported
  by a validator or search over its current text snapshot.

### Changed

- Picker columns now format timestamps and other typed values using shared
  field formatting. Configure per-field or semantic-type overrides through
  `PickerOptions` using the same `fieldPresentation` map as Grid and Form.

### Fixed

- Replacing a rich text editor's attachment settings now immediately applies
  the new policy and expires text snapshots from the previous editor.
- Rich text drafts ending with an image, code block, quotation or list
  now offer a clickable line for typing below it. Attachment status
  messages use the field hint style.
- Refreshing a grouped Grid now also reloads the records in its open
  groups.

## 0.5.94

The rich text editor and Markdown reader now support links and images,
including uploads and attachments that need the application's own access
checks. Text fields and forms can mask sensitive values. Modal dialogs and
Grids also scroll more predictably inside an application layout.

### Added

- `aster-rich-text` accepts the `link` and `image` formats. The
  `attachments` setting takes the application's reference schemes, an
  `upload` callback for files from the picker, paste and drop, and a
  `resolve` callback for authenticated images and private file links. Saved
  documents keep durable references such as `attachment:123`, never browser
  preview URLs.
- `aster-rich-markdown` displays saved Markdown with the same link and
  attachment settings. The conversation composer and its message reader
  accept them through `ConversationComposerOptions.attachments`.
- `Field.masked` and `FormField.masked` use a password input for single-line
  text. `{ reveal: true }` adds a **Show value** toggle, which masks the value
  again when focus leaves the field. Field errors, pending descriptions and
  the Revert button conceal the value.
- `Field.autocomplete` and `FormField.autocomplete` pass a browser
  autocomplete token, such as `"email"` or `"new-password"`.

### Changed

- Inside `.aster-app`, a Grid passes wheel scrolling to its parent on axes
  where its content fits. Scrollable axes still contain overscroll. Set
  `--aster-grid-overscroll: contain` to keep containment on both axes.
- `Composite.mount()` on a target that is not yet in the document now
  explains that the call must come after the containing render connects the
  target, for example after a Lit `ref` callback's render completes.

### Fixed

- A centred modal dialog no longer lets the page behind it bounce on
  elastic overscroll.

## 0.5.79

Pages in a keyed session manager can now stay mounted while hidden and are
released reliably when they close. Tree grids can save moves through
application actions on read-only data. This release also adds status icons,
tooltips, sparklines, radio groups, richer picker options and typed
collections generated from service metadata.

### Added

- `KeyedSessions` and `CompositeSessions` accept
  `retention: { maxInactive }`. Returning to a page shows it again rather
  than reloading it. Above the limit, the inactive pages used longest ago are
  unmounted and load again on their next visit. Pages that are pinned, closing,
  or refuse `canEvict()` stay mounted.
- Session mounts provide `data.collection()` and `data.groups()`. Data opened
  this way is released when the page closes or fails to load, and pauses
  while the page is hidden. Development builds warn when a page acquires data
  directly from the shared context, and again if it leaves that data open.
- `GridTree.saveReparent` saves parent changes through application code, such
  as a bound service action. Together with `reorder`, it enables tree moves on
  a Grid without inline editing. An explicit `policy.editable: false` still
  refuses every tree move.
- `aster-status-icon` shows six statuses (ok, warning, error, info, pending
  and unknown), each with its own shape. Value-map entries in Grid and field
  presentations accept `status`, `reason` and `display`.
- `aster-tooltip` gives a control or value a short hint that hover, keyboard
  focus and long press all reach. Grid column presentations accept `hint`,
  which explains a column in its header.
- `aster-sparkline` draws a word-sized trend from an array of numbers.
- `aster-radio-group` offers a short list of choices with optional
  descriptions and a card appearance. Forms can use it with `control: "radio"`.
- `OptionsSpec.description` shows a wrapping description under each picker
  option's name. The input and selection chips keep the short name.
- `OptionsSpec.presentation` applies the same field presentation that Grid
  and Form use to picker options. A `display` callback can add visual detail,
  such as a coloured dot, to options and selection chips. The option's
  accessible name, the input text and the saved key stay plain.
- `.aster-status` accepts `data-tone="accent"`.
- `TreeChoicesSpec.base` limits a tree picker's candidates with a fixed or
  reactive criterion.
- `FormField.labelPosition` places a field's label above the control or at
  its start. A checkbox also accepts `"end"`.
- `Button.accessibleLabel` gives repeated buttons distinct accessible names.
- The `aster-model` command installed with `@getaster/data` pulls a service's
  `$metadata` for the mock (`aster-model pull`) and writes TypeScript entity
  interfaces (`aster-model types`). With the generated model,
  a misspelt field in a typed collection's `filter`, `orderBy` or `select` is a
  compile error. Each row field is typed as possibly absent, because a
  selection can narrow the loaded fields at any time.
- The connected charts guide has a recipe for a line chart over a collection.

### Changed

- A Grid with `tree.draggable` and a `reorder` callback now offers sibling
  moves without inline editing. Set `policy.editable: false` to keep moves
  unavailable.
- Cleanup errors in keyed sessions no longer interrupt `reconcile`, `remove`
  or `dispose`. They go to the new `onError(error, key)` option. Without a
  handler, they are thrown in a microtask after teardown completes.
- A non-nullable Boolean checkbox in a Form no longer shows the Optional
  marker.

### Fixed

- A Grid no longer reports "ResizeObserver loop completed with undelivered
  notifications" when drawing more rows changes the height of its scroll box.
- A session whose load fails now shows its error even if its cleanup also
  fails, instead of remaining in the loading state.
- Closing a page removes its view before releasing its resources. A Dashboard
  that has been removed from the page can drop a widget type during cleanup.
- Button labels stay centred when a busy or confirmation label is wider than
  the resting label.
- A value-map status flag no longer makes its Grid row taller.
- Select shows configured prompts for nullable fields and keeps null labels
  when editing is unavailable.
- `aster-lint` accepts fixed colours in the `--aster-*` declarations of a
  file passed with `--theme`.
- Pickers show the active option in forced colours mode.

## 0.5.29

Grid and TileGrid can pass scrolling to the surrounding page at the edge of
their viewports. TileGrid can also render static cards without an Open action.

### Added

- Set `TileGrid.policy.openable` to `false` to remove the Open button and its
  keyboard instruction and disable Enter and double-click activation. Links,
  selection and custom card actions stay independently configurable. Set
  `policy` in JavaScript or YAML composition. The existing `selectable`
  property remains shorthand for `policy.selectable`.

### Fixed

- Set `--aster-grid-overscroll: auto` on an embedded Grid or
  `--aster-tile-grid-overscroll: auto` on a virtualized TileGrid to let
  scrolling continue into the parent at the viewport edge. Regular Grids
  default to `contain` within `.aster-app` and `auto` elsewhere. Virtualized
  TileGrids default to `contain`.

## 0.5.25

Grids preserve selection colours on white backgrounds and can open the first
few groups on load. Single-selection tree grids show row highlighting without
adding pick buttons by default.

### Added

- In `@getaster/elements`, set `features: [{ kind: "group", autoOpen: 2 }]` to
  open the first two top-level groups. Nested groups start collapsed and a
  refresh preserves manual collapses. Direct users of `@getaster/data` can set
  `autoOpen` in `GroupingOptions`.

### Changed

- Tree grids with a shared single `Selection` previously showed in-cell pick
  buttons when the checkbox column was off. They now show the selected row
  without those buttons. Set `chrome: { selectionPicks: true }` to keep the
  previous controls.

### Fixed

- Selected rows, cells, and responsive cards keep their theme colours on
  white backgrounds. The active cell highlight is visible in cell-selection
  mode, and forced colours show an outline around the selection.


## 0.5.22

Applications can call server-defined OData actions through their existing data
context. Grids display query-computed values, and the mock handles metadata
defaults and included fields for offline development.

### Added

- `DataContext.action()` in `@getaster/data` invokes collection-bound and
  entity-bound actions declared in metadata. It uses the context's
  authenticated transport and returns the OData JSON response with typed HTTP
  errors. Callers can cancel the request or supply an `If-Match` precondition.
- `@getaster/mock` applies metadata defaults on create and can populate
  included fields from related records with the `Aster.Mock.V1.Include`
  annotation. Single-write responses carry the updated values and ETag.

### Fixed

- Grids display request-computed columns and respect the grid's filter policy
  in the advanced filter. Narrow sorted headers keep their titles on one line.
- New records start with metadata defaults. Forms surface validation errors
  on fields they do not display, and dialogs can focus the first form control
  when it renders just after opening.
- Criteria accept safe integer numbers for Int64 fields and finite numbers
  for Decimal fields. Exact values can still be supplied as strings.

## 0.5.3

### Added

- `Menu.replaceItems(items, label?)` replaces the items of an open menu
  without reopening it. Focus stays on the item that had it when the same item
  object is among the new items, and otherwise moves to the menu itself, so a
  menu whose items arrive late no longer jumps to its first item. Open
  submenus stay open while their item remains, and a closed menu is left
  closed. The [Menu reference](docs/reference/overlays.md) shows the pattern
  for items that load after the menu opens.

## 0.5.0

Aster UI 0.5 is ready for phones, installed apps and strict security
policies. Elements no longer write style attributes, so they work under a
Content Security Policy that blocks them. Layouts keep clear of the safe area,
a title bar and the on-screen keyboard, a dialog can open as a sheet from the
bottom edge, and the documentation states the minimum browser versions.
Applications can keep remembered settings in their own store, follow a query
with aster-odata's change tracking, show whether the service is reachable, and
add columns from related records to a grid. The preview package adds a rich
text field, a configurable conversation composer, a shared account menu and a
title bar for frameless windows.

A few changes need attention when you upgrade. They are listed under
Breaking changes below.

### Added

- A composite's `place(name, { fill: true })` makes a placed child fill the
  room its parent gives it, without a resize loop.
- Ledger dividers follow the figures when a narrow ledger wraps them onto a
  second row.
- TileGrid `shape="square"` draws icon-led square tiles with a centred accent
  icon and name, tighter on touch, and `contentAction = false` omits the
  Content action from virtualized tiles that hold static text.
- Sidebar `orientation` lays the items in one scrolling row (`"horizontal"`),
  or only on a phone (`"auto"`). Arrow keys follow the row, the current item
  scrolls into view, icons give way to labels on a narrow row, and touch
  targets are 44px.
- `platformSupport()` in `@getaster/elements` reports the features the
  elements need that the current browser lacks, such as anchor positioning and
  the Popover API, as `{ supported, missing }`. The consumer template logs them
  in development. The [supported platforms](docs/guide/supported-platforms.md)
  guide lists the minimum browser and WebView versions, the platforms tested,
  and how overlays behave in macOS 15 WebViews.
- `Preferences` in `@getaster/data` keeps remembered settings (grid views,
  split sizes, sidebar folds and the conversation composer's mode) in a store
  the app chooses, such as a Tauri store or IndexedDB, through a small
  `PreferenceBackend`. Reads are synchronous, writes are serialised and
  coalesced, and a failed save is retried and reported through `error`. Set an
  element's `preferences` property, share a store with its descendants through
  `providePreferences(element, preferences)`, or replace the application
  default with `setDefaultPreferences()`. The default is this browser's local
  storage under the same keys, so existing state is unchanged.
- `DataContext.track()` opens a query with aster-odata's change tracking. Call
  `refresh()` to apply a complete set of changes or read a snapshot again.
  `TrackedQuery.refusal` gives the reason when the service declines tracking.
  `DataContext.dispose()` stops tracking for a context on logout or an account
  switch. The [data reference](docs/reference/data.md) describes response
  codes, removals and retries.
- Viewport insets. `base.css` composes `--aster-inset-top`, `-right`,
  `-bottom` and `-left` from the safe area, the title bar and the on-screen
  keyboard, and an app can replace any edge with `--aster-host-inset-*`. Dialogs,
  the toast group, menus, windows, maximised portlets and the picker, grid and
  conversation focus panels size against the usable rectangle. While an
  editable element in an open dialog or overlay has focus, the height the
  on-screen keyboard hides is measured and those sizes shrink to stay above it.
  A modal dialog centres in the usable rectangle and, when taller than it,
  scrolls its body between the header and footer. With no inset set nothing
  moves. See
  [viewport insets](docs/reference/elements.md#viewport-insets).
- The `aster-app` root class turns off mobile text inflation and the long-press
  callout outside text, and contains overscroll in the grid, split panes,
  windows and portlets. See
  [application documents](docs/reference/elements.md#application-documents).
- `NetworkError` in `@getaster/data` marks a request that got no HTTP
  response, with a `reason` of `"unreachable"` or `"timeout"` and the
  underlying `cause`. `fetchTransport` raises it for a failed `fetch`, and
  takes a `timeout` option as its third argument. Aborting a request through
  its signal still rejects with the abort error.
- `DataContext.reachability` is a signal of `"reachable"`, `"unreachable"` or
  `"unknown"`. A `NetworkError` from any request sets `"unreachable"` and any
  HTTP response, including an error status, sets `"reachable"`. Pass a
  `reachabilitySource` to follow the browser's online and offline events
  without the data core touching the DOM. The DataView example shows a
  tracked query beside a reachability indicator.
- `Dialog.bodyLayout` chooses between padded content (`"padded"`, the
  default) and content that reaches the panel edges (`"edge-to-edge"`), in
  JavaScript and YAML composition.
- `Dialog.presentation` set to `"sheet"` presents the same dialog from the
  bottom edge, at the height of its content, in JavaScript and YAML
  composition. Dragging the sheet is native scrolling between an open and a
  closed snap position: a slow release below half its height or a flick down
  dismisses it, and a drag past open shows more sheet, never the page behind.
  Escape, a backdrop press and `close()` take the same path, and `close` fires
  once the sheet has gone. A drag on the dimmed area above it does not move
  it, and the page behind does not scroll while it is open. Its handle, like
  the iOS grabber, ignores a tap and starts a drag; it is a button that closes
  the sheet from the keyboard and assistive technology. A sheet whose dialog
  cannot be dismissed has no closed position. Toasts shown while a sheet is
  open appear above it and stay usable; a centred modal dialog still holds
  them behind it. The sheet sizes against the usable rectangle given by the
  `--aster-inset-*` variables.
- The grid's Columns tool is the same field tree as the Data Navigator's field
  chooser. It shows and hides columns in place, and adds scalar columns from
  related records: a ticked related field stays under its relationship, and
  its column carries a breadcrumb header such as "Author › email". Ticked rows
  have a grab handle at the start of the row and reorder by drag or Alt+Up and
  Alt+Down, within their relationship or among the top-level columns; moving a
  top-level column carries its related columns.
- Named model displays let a grid and a read-only form share compact
  renderers, such as a person or an abbreviated commit, with the related
  fields they depend on. See the formatted-values guide.
- Toolbar and row actions use named icons for familiar repeated actions
  (`actionIcons`), keeping their labels as accessible names and hover text.
  Sort, Filters, Advanced filter and Columns have distinct icons.
- `styles()` sets inline style properties through the CSSOM from the first
  render, for elements that must work under a strict style policy.
- `@getaster/elements-preview`: a rich text field with formatting and history
  controls; a configurable conversation composer with rich text, a host-labelled
  send action and a remembered mode; a shared account menu. Conversation history
  loads in both scroll directions.
- `TitleBar` in `@getaster/elements-preview` is a preview title bar for
  frameless windows and installed apps: a leading View, a centred title and
  trailing actions. Its background and title are drag regions for Tauri and
  Window Controls Overlay, and the controls it holds are not.
  `--aster-title-bar-inset-start` and `-end` reserve room for controls the
  host draws over the page. A fixed or sticky bar publishes its height so
  `--aster-inset-top` clears it. Your own title bar can publish its edge
  the same way with `claimInset()` from `@getaster/elements`. See the
  [title bar reference](docs/reference/title-bar.md).
- Guides: managing focus and the focus ring, enforcing Aster controls in a
  consumer project with `aster-lint`, and running in Tauri and installed web
  apps.
- The [app shells guide](docs/guide/app-shells.md) describes the plain shell,
  which fills the viewport, and the window shell, which frames the same app in
  a desktop browser tab, with an example of both and when to use each. The
  agent skill tells agents to offer the two the same way.
- The standalone distribution in `dist-local/lib/` includes
  `asset-manifest.json`, which lists each script, style and font with its size
  and SHA-256 and marks the mock's WebAssembly module optional, so an
  application's service worker can precache one consistent version. See
  [installation and distribution](docs/guide/library.md#precache-the-distribution).
- `aster-field`, `aster-check` and `aster-switch` work without a model or
  binding, for state the page keeps itself (a search box, an "Online only"
  filter, a "Background refresh" setting). An unbound field's `value` now
  follows typing; a check and a switch take `checked`, which a click updates.
  The field and check fire the native `input` and `change` events; the switch
  fires `change`.
- `aster-button` takes `pressed`, a boolean or a signal, which makes it a
  toggle button: `aria-pressed`, drawn pressed in. The page flips it on
  `click`.
- `aster-button` takes `tone: "quiet"`: no frame at rest, shown on hover and
  press, for sidebar footers and dense toolbars.
- `aster-field` takes `rows`, the lines a multiline field starts at (a
  message body), growing from there.
- `aster-button` takes `layout: "stacked"`, a small label under its icon with
  the whole button as the target, for an item in a phone's tab bar.
- `--aster-font-mono`, a monospace typeface token in both themes, for code,
  identifiers and formulas. `css-font` in `aster-lint` now names it.
- A `FormSection` without a `title` is drawn as a plain grid of its fields,
  with no heading and no collapsing, for a dialog whose own heading already
  names it. A `FormField` takes `trailing`, an action beside a text field, and
  `labelled`, to keep its label as an accessible name only.
- `aster-lint` accepts the documented host properties,
  `--aster-title-bar-inset-start` and `-end` and `--aster-host-inset-*`, in
  application CSS. `HOST_VAR_NAMES` lists them.
- Hierarchical record editors. A grid tree with `draggable` and `editable` shows
  a **Move** grip with a **Move to...** menu, drag-to-outdent with a depth guide
  and a top-level drop target. `tree.reorder` adds sibling ordering with an
  insertion line and **Move up** and **Move down**, and `tree.canMove` refuses
  a move with a reason.
- `aster-field`, `aster-form` fields and `aster-tree-picker` take `actions`,
  icon buttons inside the field such as Copy, with the field's value, text and
  opener passed to the callback. `aster-tree-picker` also takes `clearable`.
- A grid expanded row editor gets standard actions: **Close details**, or
  **Save**, **Revert changes** and **Cancel** when the editor reports `dirty`,
  `save` and `discard`. The editor spans the grid's width without resizing
  fixed columns. `toolbar.add` shows an Add button after Views, and
  `toolbar.count` takes `{ text }` or, for a tree, shows the top-level count and
  the number of search matches.
- `ODataSource.update` can link or unlink existing records in a collection
  navigation, and `DeltaEntry` and `Deltas` are exported from `@getaster/data`.
- `aster-lint` recommends `selectionColumn` for a grid that enables selection
  without choosing a selection column. The showcase gains record detail layout
  demonstrations.
- The conversation composer's options take `secondaryAction`, a `Command`
  shown before Send in the inline and focused composers (for switching between
  a public reply and an internal note), `draftLabel` to name the editor, and
  `tone: "caution"` to tint it. Its failure is shown under the composer.
  Send is now a standard primary button, so every action in the row shares
  one height and type size, and on touch each reaches 44 px.

### Breaking changes

- Continuation links are checked against the service root before they reach
  the transport. `fetchTransport` and the mock service declare their root. For
  a wrapper transport, pass an absolute `serviceRoot` to `DataContext.connect`
  to follow absolute next links. A root given as an origin-relative path allows
  root-relative links under that path. With no configured root, a wrapper
  transport accepts service-relative links only. A custom `continuation`
  resolver can set a different rule.
- `Dialog` content is now padded by default and aligns with the built-in
  heading and footer. Set `bodyLayout = "edge-to-edge"` if your content
  supplies its own padding or should reach the panel edges. Remove app padding
  on `.aster-dialog-panel` if the built-in body padding replaces it.
- `fetchTransport` rejects with `NetworkError` when `fetch` fails, where it
  rejected with `fetch`'s own `TypeError`. Code that checks for `TypeError` to
  detect a lost connection should check `error instanceof NetworkError`; the
  original error is its `cause`.
- `FieldSelection` no longer has a separate "Selected fields" list with Move
  up, Move down and Remove buttons. Ticked fields stay in place in the tree and
  reorder there with a grab handle or Alt+Up and Alt+Down; `move` swaps a field
  with the ticked field before or after it in the same relationship. `chrome`
  accepts `{ search?, filter? }`; remove `chrome: { selected: false }`, which
  is now the only layout. New: `relationships`, `offered`, a `root` list on a
  schema source, and `moveTo` and `group` on the model.
- `@getaster/mock` runs the Aster WebData 0.2.0 engine. A write to a property
  the caller may read but not set is answered with 403 `Forbidden` and a
  top-level `target`, where it was a 400 `ReadOnly` with details. Tests that
  expect the 400 should expect the 403; `ODataError.fieldErrors()` still
  places the message on the field. A query the engine cannot track gives its
  reason in `TrackedQuery.refusal`.

### Fixed

- `ODataError.fieldErrors()` maps an error's top-level `target` to its message
  when the error has no details, so a 403 for one property lands on that
  field instead of the whole form.
- On a touch screen a square tile too small for its 44px actions grows
  taller instead of drawing them over its name and description.
- `aster-select`, `aster-picker` and `aster-choice` shrink to the width they
  are given, truncating a long value, instead of overflowing it.
- An `aster-form` whose first or last section is untitled adds no space
  above or below it.
- In Safari, Ctrl+End in a large grid reaches the last row: the row the
  keyboard moves to stays in view while its page loads, instead of the grid
  stopping several rows short.
- An `aster-component` (a chart) inside a dashboard widget no longer draws its
  own card frame and padding inside the widget's card.
- An icon-only `aster-button` is at least 44px square on a touch screen, as
  tabs and window controls already were.
- An `aster-button` given a width, such as a full-width row, now widens its
  button instead of leaving it at the label's width.
- On a touch screen a field, and the options in a select, choice or picker
  list, are at least 44px tall, though comfortable density stops at 38px.
- Interactive chrome no longer prints: the tab strip, the list editor's
  handles, row actions and Add, and toasts.
- A tile's Select and Deselect button keeps one width as its label changes, so
  the actions beside it stay still.
- A grid given a new `ctx` reads through it: it builds a new collection or
  tree for that context, and releases the old one through the context that
  owned it. Before, it kept showing the old context's rows.
- A tree grid's related columns, such as Project › State in a task tree, now
  load their values; each level reads them as a flat grid does.
  `TreeOptions.select` sets the fields a tree reads. A tree no longer asks for
  child counts before a level has any rows: grouped counts whose filter cannot
  match anything are answered without a request.
- Command-Home and Command-End move a tile grid's focus to the first and last
  tile on macOS, as Control-Home and Control-End do elsewhere.
- Aster elements render without style attributes, so they lay out and place
  their overlays correctly under a Content Security Policy that blocks them, as
  in a Tauri app with a CSP. Selects, pickers, date calendars, menus and grid
  panels open against their anchors, and grids, forms, sliders, meters, list
  editors and tile grids keep their layout. Pasted rich text no longer carries
  inline styles; bold and italic are kept.
- Completing a display's dependencies no longer discards edits in a form.
- A page taller than the window no longer repeats the Lamplight theme's lamp
  glow at each screen height; the backdrop is painted once.
- A split pane's resize bar is hidden while its pane is collapsed, and focus
  moves to the restore button.
- In a narrow grid, the selection checkbox of a card sits beside its first
  field instead of on a row of its own labelled "Select".
- A tile grid inside a scrolling area no longer makes the whole page scroll:
  its screen-reader text stays inside the area.
- Read-only timestamp fields in a form show a readable date and time, such as
  "Wed 18 Nov 2026, 10:39", as grids do; editable ones keep the full timestamp.

## 0.4.122

Live OData connections accept service URLs with or without a trailing slash.
Grids show a retry when the first collection request returns 404.
The getting-started guide shows how to reuse a Web Data service's metadata in
the mock, and the template explains how to install the agent skill manually.

## 0.4.121

The grid's **Select all** checkbox is centered above the row checkboxes in
`@getaster/elements`. Tab reaches the header checkbox and Space selects or
clears all loaded rows.

## 0.4.120

Aster UI adds meters and sliders, richer toast notifications, and validation
rules spanning a record and its working child rows. Grids, forms and list
editors share metadata-driven field presentation, and a new finance workspace
demonstrates invoices, account balances and journal validation.

### Added

- `Meter` and `Slider` support metadata-aware numeric presentation, including a
  two-handle slider for a shared filter's between condition.
- `Toaster` supports information, success, warning, error and loading variants,
  progress, updates in place, promise results and a bounded notification stack.
- Published record constraints are evaluated over draft records and owned rows.
  Forms and list editors display record-level failures; the mock service
  enforces these constraints when writing.
- Shared `fieldPresentation` supports field and semantic-type overrides across
  grids, forms and list editors, including email links and guarded callbacks.
  `FieldSelection` provides a checkbox tree for direct and related fields.
- Form and list-editor choices can use a tree picker. List columns support
  alignment, number formats and captions when their layout stacks.
- Queries support server-calculated columns and scoped relationship reads.
  The mock supports calculated queries and metadata-declared products,
  concatenated labels and account roll-ups.

### Breaking changes

- `compactMoney` is removed from `@getaster/elements`. Replace
  `compactMoney(value, "GBP")` with
  `formatFigure(value, { style: "currency", currency: "GBP", compact: true })`.
- `Grid.renderers`, `Grid.formatters` and `ListEditor.renderers` are replaced by
  `fieldPresentation.fields[name].display` or `.formatter`. Callbacks receive
  a context containing the field, value, key and a frozen projection of current,
  visible record values. Migrate callback arguments as described in the
  formatted-values guide. Grid column value-map decoration remains supported.
- Forms no longer install or clear policy on a borrowed `EditModel`.
  `Form.readOnly`, `Form.disabled` and field-level equivalents restrict only
  that host and cannot override shared model restrictions. Move session defaults
  to `EditModel.applyPolicy` and shared rules to `applyRules`. `FormField.required`
  is removed; move requiredness to the edit model. A field-level `false` no longer
  exempts a field from a form-wide restriction; configure restricted fields
  individually when another field must remain editable.
- `DataContext.release(collection)` now cancels pending reads and disposes that
  collection. Released collections must not be reused; request a new collection
  from the context instead.

### Fixed

- Grid header labels and controls align with their cells, the whole header
  responds to sorting and column dragging, and trailing controls remain
  clear of overlay scrollbars.
- Worker-backed mock collections load correctly when requests carry a
  cancellation signal, avoiding failed showcase loads during collection reads.

## 0.4.72

List editors in `@getaster/elements` can lay a row out as lines of cells,
apply field rules per row and stack at a width the host chooses, and the
packages now carry what a coding agent needs to build with them: an agent
skill and a Custom Elements Manifest.

### Added

- **Agent skill and `aster-skill`.** `@getaster/elements` ships an agent skill
  for Claude Code, Codex and other agents that read `.agents/skills`. Run
  `npx aster-skill` to place it in a project (`aster-skill check` reports a
  missing or stale copy); run it again after upgrading. Symbolic links at the
  skill's location are left alone.
- **`custom-elements.json`.** `@getaster/elements` declares a Custom Elements
  Manifest (`customElements` in `package.json`) listing every element's
  properties, methods and events, for editors and tools such as Storybook.
- **List editor layouts.** `ListEditor.layout` draws a row as lines of cells,
  with `ListColumn.span` and `ListColumn.show`, for reading and editing alike.
  `ListEditor.responsive` sets where it stacks: `true` at 520 px of the
  editor's own width, `false` never, or `{ below }` a chosen width.
- **Per-row field rules.** `ListEditOptions.fieldRules` and `scope` apply field
  rules to every row, with the row published as `row`, so a field can be
  read-only or hidden on some rows.
- **`ListEditor.renderers`** draws values wherever a cell shows text, and
  **`ListColumn.control`** overrides a column's control as `FormField.control`
  does.
- **Multiline text.** `Field.multiline` and the `"multiline"` control name edit
  unrestricted text in a growing textarea.
- **List editor row actions.** Remove, Revert and Undo are icon buttons named
  for their row, with a tooltip, in a fixed column, so a Revert appearing no
  longer resizes the columns; `chrome.actions = false` drops the column. In
  row mode the row being edited offers Cancel editing (Esc), and a row with
  kept changes offers Revert while it reads.

### Changed

- **Read-only fields read as text on new list editor rows too.** A field the
  rules make read-only on a row shows as text even before the row is saved; an
  immutable key stays editable until the row is saved.

### Fixed

- **Focus ring in Firefox list editors.** Moving between rows with the arrow
  keys, Home and End, or moving a row with Alt+↑/↓, now shows the focus ring
  in Firefox after an earlier click on a row.

### Template

- The [consumer template](https://github.com/GetAster/aster-ui-template) places
  the agent skill on `bun install` and adds `AGENTS.md` for coding agents.

## 0.4.47

List editors in `@getaster/elements` can now read as the host's own layout
and edit one row at a time, and menu triggers can tell assistive technology
what they open and whether it is open.

### Added

- **Row-by-row list editing.** `ListEditor.editing = "row"` shows rows as text,
  or as the host's `ListEditor.row` template, until one is activated by
  double-click or Enter. Enter keeps that row's changes as a pending draft;
  Escape puts the row back as it was when editing began, and discards a new
  row that no Enter has kept. Rows then take focus with ↑ and ↓, drag
  handles and Alt+↑/↓ still reorder, and an optional `ListEditor.selection`
  marks one row with the grid's selected fill. The default, `"always"`, is
  unchanged.
- **`ListEditor.edit(id)`** starts editing a row and focuses its first
  control, so a host can add a row with `list.add(...)` from its own menu and
  open it straight away.
- **`ListEditor.chrome.add`** set to `false` omits the built-in Add button.
- **`Button.popup` and `Button.expanded`** render `aria-haspopup` and
  `aria-expanded` on the native button; `expanded` accepts a signal.
- **`Menu.opened`**, a read-only signal of whether the menu is open, so
  `button.expanded = menu.opened` keeps a trigger's state in step. The menu
  never writes into its opener.
- **`Listbox.chrome.caret`** set to `false` drops the sliding caret and keeps
  the selected row's fill, now the `--aster-listbox-selected-fill` component
  variable.

## 0.4.42

A window inside its parent in `@getaster/elements` now keeps its distance from
the parent's edges as the parent moves and resizes, and saved placements can
say how far in from an edge it sits.

### Added

- **`WindowAnchor.inset`.** An anchor can carry `inset: { x?, y? }`, the
  distance in pixels inward from each anchored edge, so
  `{ x: "start", y: "start", inset: { x: 120, y: 40 } }` keeps a window 120 px
  from its parent's start edge and 40 px from its top. Default `0`, flush, so
  0.4.40 placements are unchanged. Snapping still anchors flush.

### Changed

- **With `keepInParentRect`, a window's position is relative to its parent.**
  In 0.4.40 a window dropped away from the edges was free and was only pushed
  back inside when its parent resized. It now anchors to the parent's start
  edges at its current distance, moves with the parent, and reports that
  anchor and inset in `placementchange`. Windows without `keepInParentRect`
  are unchanged. Hosts that re-anchored a window to its parent themselves can
  drop that code.

## 0.4.40

Windows in `@getaster/elements` can now be anchored to the edges of their
area, snap there as they're moved, and follow their parent as it resizes.

### Added

- **Window anchors.** A `WindowPlacement` can carry
  `anchor: { x?: "start" | "end"; y?: "start" | "end" }`. An anchored window
  sits flush against those edges of its area (its parent with
  `keepInParentRect`, otherwise the viewport) and stays there when the area
  resizes. Horizontal sides follow text direction. The anchor is reported in
  `placementchange` and saved in workspace snapshots. Placements without one
  behave as before.
- **`Window.snapDistance`.** Dragging or arrow-key moving a window within this
  many pixels of an edge snaps it flush against that edge, live, and anchors
  it there; moving it out of reach frees it. Default `0`, no snapping.
  `placementchange` still fires once, when the drag ends.

### Fixed

- **`keepInParentRect` now follows the parent's size.** Previously the window
  was kept inside its parent only when it moved or the viewport resized, so
  widening a pane beside it could leave the window over the pane. It now
  re-fits when the parent resizes and fires `placementchange` if it moved.

## 0.4.38

Any field in `@getaster/elements` can now put its label before its control,
for toolbars and filter rows, and a window's content can run to its edges.

### Added

- **`labelPosition: "start"` on every bound field**, including Picker,
  Select, Field, NumberField, DateField and TreePicker. With `labelled`, the
  label, its "Optional" marker and Revert sit before the control on the same
  line, centred on it, and follow the text direction. Hints, reasons and
  errors stay below the control. A standalone field's label is as wide as its
  text. In a form whose `titleOrientation` is `"start"`, the form's label
  column sets the width. The default stays `"above"`.
- **`--aster-window-body-padding-inline`**, the window body's side padding.
  It defaults to `--aster-window-inset`, so windows look the same. Set it to
  `0` for content such as a map or canvas that runs to the window's edges,
  while the title keeps its inset.

### Changed

- **Check's `labelPosition` is now the shared `BoundField.labelPosition`**.
  A check still takes `"start"` and `"end"` beside its box, with the same
  behaviour. The new `LabelPosition` type is exported, and
  `CheckLabelPosition` remains as an alias for it.

## 0.4.35

Pages built on `@getaster/elements` can now make compact tool windows and
icon-only toolbars without restyling Aster's markup. A window can fold to its
title bar, and its frame is sized with component variables that `aster-lint`
now accepts.

### Added

- **Icon-only buttons**: with an `icon`, `Button.labelled = false` draws the
  icon alone in a square button. The label becomes the accessible name and
  the hover text. While the button is busy or confirming, that label takes
  over as the name, and a `reason` still replaces the hover text. A button
  without an icon always shows its label.
- **Fold a window to its title bar**: `chrome.fold` draws a Collapse/Expand
  control, and `Window.folded` sets the same state from code. Folded, the
  content stays mounted but hidden, and the window moves but can't be
  resized. It unfolds to the height it had. `WindowPlacement.folded` saves
  and restores the fold, including in `Workspace` snapshots.
- **Window sizing variables**: `--aster-window-title-size`,
  `--aster-window-control-size`, `--aster-window-inset` (the side inset of
  the title, body, footer and status bar) and
  `--aster-window-body-padding-block` join `--aster-window-header-height`.
  Set them on one `aster-window` to size its frame. On a coarse pointer the
  title bar buttons stay 44px.

### Changed

- **A stacked horizontal layout gives each item the full width.** Below 520px
  of container width a responsive `HorizontalLayout` (or horizontal `Stack`)
  becomes a column, and its items now fill that column from the top.
  Previously `align` and `justify` still applied once stacked, so `end`
  pushed items to the right edge and `center` centred them. Both now only
  arrange the row. Set `responsive = false` to keep a row at every width.

### Fixed

- **`aster-lint` accepts component variables in app CSS.** `css-token` no
  longer flags variables from `COMPONENT_VARS`, such as
  `--aster-window-header-height`, which the reference says a page may set on
  one placement. Theme tokens and density sizes are still only for theme
  files.

## 0.4.29

Layouts in `@getaster/elements` now remember more of a person's choices
across reloads. A sidebar can keep its folded groups, and a persisted split
keeps whether its pane was collapsed.

### Added

- **`Sidebar.persist`**: give the sidebar a name and the groups a person
  folds stay folded after a reload. The state is saved in `localStorage`
  under `aster-sidebar:<name>`. Groups no longer in the items are ignored and
  dropped at the next save, and new groups start open. If storage is
  unavailable or holds bad data, every group starts open.

### Changed

- **`Split.persist` now also saves whether the pane is collapsed**, beside its
  width. It saves when the person collapses or restores the pane; setting
  `collapsed` from code is the application's state and is not saved. A saved
  collapsed state applies only while the split is `collapsible`, so a pane
  is never hidden without a control to restore it. Widths saved by earlier
  releases still load.

## 0.4.26

Two additions to `@getaster/elements` for text and navigation. A disclosure
can now sit inside a sentence, and a sidebar item can carry a description.

### Added

- **`aster-disclosure` (`Disclosure`)**, a "show more" toggle inside a line of
  text, such as "raises 12 errors" opening to the list. It is a button with
  `aria-expanded` and `aria-controls`, followed by its content in the same
  flow. It takes `label`, `body` and `open`, and is available from YAML
  composition. A native `<details>` can't do this: inside a `<p>`, the HTML
  parser ends the paragraph before it. `aster-lint`'s `native-details` rule
  now suggests it.
- **`SidebarItem.description`**: more about a destination, such as the path
  of the project a group stands for. It is the item's tooltip and its
  accessible description. A tooltip now lists the compact rail's label, the
  disabled reason and the description, one per line. Before, a disabled item
  in the compact rail showed only its reason.

## 0.4.23

Layout and navigation controls cover more of an application shell, and a new
check keeps applications on Aster's elements and theme. A split can size and
collapse its end pane, for an inspector beside the work, and its collapse
control can sit on the resize bar. Composite placement can put children inside
a split. A checkbox's label can sit beside the box. Sidebar now draws the same
navigation as the showcase, with a caret on the current item. All changes are
in `@getaster/elements`.

### Behaviour changes

- **A composite with a `placement` must mount into the document.** Before, the
  constructor checked that every placed child was inside the composite, so a
  child placed inside an element that renders its content when it connects,
  such as a split's panes, failed with "has no placement", and mounting into a
  detached element worked. Now unknown, duplicate and missing names still fail
  in the constructor, and containment is checked by `Composite.mount()`: a
  child the template drops fails there and the composite is disposed, and
  mounting into an element that isn't in the document throws a `placement`
  error. Mount into an element in the page; composites without a placement are
  unchanged.
- **Sidebar draws the shared navigation look.** The current item is in the
  strong weight with a caret beside it, in place of a filled highlight; badges
  show as counts in the figure face, not pills; and an item without an `icon`
  or `renderIcon` no longer shows its initial, except in the compact rail. A
  folded group that hides the current item carries the caret. Give items icons
  if you relied on the initials, and remove application CSS that restyled the
  sidebar.

### Added

- **`Split.pane`** chooses the sized pane: `"start"` (default) or `"end"`.
  `size`, `min`, `max`, `persist` and collapsing apply to it, and the other
  pane takes the rest, so an end pane keeps its width as the page widens.
- **`Split.chrome.collapse`** places a collapsible split's control: the
  toolbar row above the panes (default), a chevron button on the resize bar
  (`"bar"`), which stays at the edge when the pane collapses, or none
  (`false`), with the host driving `collapsed`. **`Split.labels`** names it,
  such as "Hide the inspector".
- **`Check.labelPosition`** puts a shown label above the box (default), or
  beside it with `"start"` or `"end"`, inside the checkbox's own label, for a
  toolbar toggle or a single option.
- **`SidebarItem.collapsible: false`** shows a group as a labelled section
  that doesn't fold, such as "Pinned".
- **`aster-lint`**, a command in `@getaster/elements`, reports native controls
  and hand-made ARIA widgets that Aster provides as elements, and CSS that
  restyles Aster's markup, uses fixed colours or fonts, or sets theme tokens
  outside a theme file. Each finding names the element and its reference
  entry; an `aster-allow` comment with a reason records an exception. See
  [Check an application](docs/guide/aster-lint.md). The consumer template
  runs it as `bun run lint`.

### Fixed

- A collapsed sidebar group's "›" chevron is no longer clipped.
- Composite placement can put children inside a split's panes and other
  elements that take their content as properties.
- The caret of a caret group, as in tabs and navigation, stays visible in
  forced colours.

## 0.4.14

Grouped menu items now fill the menu row, so hover and keyboard-focus
highlights and pointer targets extend across the available width. This fixes
short action, checkbox, radio and submenu buttons inside menu groups
(`@getaster/elements`). No API changes or migration are required.

## 0.4.13

Lamplight's web fonts no longer shift the page when they arrive. `fonts.css`
now declares metric-matched local fallbacks (`"Bricolage Grotesque Fallback"`
over Arial, `"Fraunces Fallback"` over Georgia and `"Fraunces Fallback Times"`
over Times New Roman), scaled with `size-adjust` and the ascent, descent and
line-gap overrides to the web faces, and Lamplight's `--aster-font-ui` and
`--aster-font-figure` stacks name them ahead of the generic families. Text
set in a fallback takes the width and vertical metrics of the web face, so
the swap moves nothing (`@getaster/elements`). Pages that import
`theme-lamplight.css` or `fonts.css` get this without changes; a page that
preloads the two woff2 files still removes the swap on most connections.

## 0.4.0

This release finishes the host-configuration work: a host can now shape a grid's
capabilities and chrome, a form's validation and save policy, overlay and
navigation behaviour, and a grid's presentation without patching components or
forking the library. A screen can also be compiled from YAML with a package
export, styled with one composed theme import, and started from a standalone
template. The next release's declarations cover every documented API; the
0.3.0 package predates these surfaces.

### Breaking changes

- **`Grid.editable` reads as `CapabilityValue`** (`@getaster/elements`).
  Before: `editable` was a `boolean` on the public `Grid` class. Now it is the
  plain-data capability form, `boolean | readonly string[]`, and the setter also
  accepts a JavaScript predicate. Assigning `grid.editable = true` (or `false`)
  keeps its previous meaning. Code that stores the read value in a `boolean`
  must switch to `CapabilityValue` or narrow it; use `Grid.policy.editable` for
  the full per-field form. The same shape applies to the other capability
  properties (`sortable`, `filterable`, `groupable`, `resizable`, `movable`,
  `hideable`, `freezable`).
- **`RowState.editable` means "some visible, non-computed column may be
  edited".** Before, it reported whether the entity set allowed editing. A row
  whose only editable columns are hidden or computed now reports `false`, which
  is the useful answer for row-level controls. Use the grid's policy or the
  field's own state when the decision is about a specific column.

### Grid capabilities and chrome

- `Grid.policy` (`GridPolicy`, `FieldPolicy`) narrows sorting, filtering,
  grouping, resizing, moving, hiding, freezing and editing globally and per
  field, with boolean, allowlist or predicate values; the schema and server
  capabilities still impose their own ceilings. Refused actions explain why,
  and a drift note appears when policy and server capabilities disagree.
- `Grid.features` describes multi-sort, edit mode, selection appearance and
  column, and paging as plain data. `Grid.chrome` and `Grid.toolbar` compose
  the header, filter row, header menu, paging bar and toolbar with `show*`
  sugar. The sort menu is now a multi-key panel.
- The header and column menus accept additional items and per-field filter
  operator allowlists (`Grid.filterOperators`).
- Cell editing (`editMode: "cell"`), cell selection, and a selection checkbox
  column with a select-all header checkbox are available through configuration.
- Typed event families: sort, filter, criteria and selection changes; row and
  cell click, double-click and context-menu; cancelable edit start and save;
  edit errors and cell changes.
- Loading and error views, `refresh()`, `autoFetch`, and paged mode with
  `pageSize`, `keepPages`, `exactCount` and a paging bar.
- Tree grids pass through reparenting, drop-on-leaves, auto-open, opener and
  icon configuration, cascade selection, and bounded expansion. `scrollToRow`
  and `scrollToCell` scroll without moving focus.

### Grid presentation and labels

- `Grid.presentation` owns column presentation (`title`, `align`, `valueMap`,
  `format`, `cellClass`), row and cell classes (names, ordered rules, or one
  JavaScript predicate), and highlight rules over row or cell values. Values
  stay query values; formatting is display-only.
- `Grid.labels` replaces the grid's built-in labels, with `{name}`
  placeholders for values. It is a configuration surface, not a localisation
  engine.
- `--aster-*` component geometry variables for forms, grids, menus, windows and
  dialogs are documented in the stylesheet contract; `base.css` provides each
  default and an application may override them per placement.

### Forms and fields

- `Form.policy` and `Form.features` configure validation timing, save-on-Enter,
  field defaults (`readOnly`, `disabled`, `required`) and a cancelable
  `form-submit` event. `Form.chrome` controls columns, title orientation,
  inline errors, the error summary and autofocus.
- `FormField` gains `title`, `hint`, `placeholder`, `readOnly`, `disabled`,
  `required` and a named editor or JavaScript-only `control` renderer.
- `EditPolicy` and `EditFieldPolicy` (`@getaster/data`) provide static edit
  defaults through `EditModel.applyPolicy`; page rules that name an effect
  still win, and metadata ceilings still apply. `EditModel.validateField`
  validates one field on demand.
- `DateField` gains bounds, display format, placeholder and dismiss-on-select;
  `Switch` gains disabled, read-only and on/off labels; `Button` gains tone,
  size and variant sugars; select and choice controls gain filtering, a clear
  action and a no-results message.

### Overlays and navigation

- `Window` and `Dialog` configuration covers header, footer, status, close
  button, modality, dismissal and initial focus and placement. A modal window
  falls back to a non-modal stacking when another modal is already open.
- `Menu` adds icons, shortcuts, submenu direction, auto-dismiss, an empty
  message, and `aria-keyshortcuts` mirroring in right-to-left layouts.
- `Accordion` adds multiple or mutex visibility, close, reorder and
  collapse-all capabilities, with cancelable close and reorder requests.
- `Section` gains panel chrome, collapsible and footer configuration, and
  `canClose` gating the close control. Tree navigators gain a loaded-level
  search.

### Composition and onboarding

- **`@getaster/elements/yaml`** exports `compileCompositeYaml`, the compiler
  behind the repository CLI. It returns the plain-data definition and its
  file/line/column sources; `defineCompositeRegistry(...).validate(definition,
  sources)` checks names and properties before mounting. YAML carries no code:
  tags, anchors, aliases and functions are rejected.
- **`styles/theme-lamplight.css` and `styles/theme-harbour.css`** compose the
  base primitives, element styles and one identity in the required order.
  Lamplight's entry also loads the packaged Bricolage Grotesque and Fraunces
  Latin faces; `styles/fonts.css` declares them in a form that survives Bun's
  CSS minifier.
- **`@getaster/mock` exports `wasm/odata_mock.wasm`**, and its documentation
  states the browser contract: a page asks for the root-relative
  `odata_mock.wasm` route, and the development server serves the installed file
  there. `createMockService` already accepted bytes, a `URL` or a URL string.
- **A consumer template** (`templates/consumer`, published separately as
  `GetAster/aster-ui-template`) demonstrates install, YAML compilation, a data
  context over the mock, the composed theme and a static build.

### Fixed

- A shared grid no longer keeps filters or advanced criteria that its policy
  refuses; the refused entries leave the shared query but stay in the stored
  view and take effect again when permission returns.
- Paged Shift-selection selects the visible endpoints and the records between
  them by pointer and keyboard, instead of page-relative positions in the full
  collection.
- A rejected ordered tree cascade leaves the entire selection unchanged and
  explains the refusal, instead of partially applying it.
- Tree Shift-selection follows the visible tree order rather than collection
  order.
- Paged grids announce row counts and row indices that stay mutually
  consistent.
- Exact Int64 and Decimal values format, compare and match hilites without
  floating-point loss; a rounding carry that grows the integer part no longer
  moves the decimal point.
- Number-format configuration the platform cannot render — a malformed
  currency code, fraction digits outside the supported range, or a minimum
  above the maximum — is rejected when the presentation is set, naming the
  offending entry, instead of throwing at render time.
- Changing a window's modality while it is open keeps the current panel and
  any draft; the new modality still applies on the next opening.
- Shared buttons keep a visible edge in forced colours, where shadows are
  dropped.
- Native select controls now follow the active theme in both schemes instead of
  retaining browser default styling.
- An inline grid edit ends when Escape reaches the grid during its first frame.
- A modal window no longer throws when it cannot stack on another open modal;
  it falls back to non-modal stacking.
- The documentation site's colour-scheme picker is a themed listbox, with
  consistent keyboard and assistive-technology behaviour.
