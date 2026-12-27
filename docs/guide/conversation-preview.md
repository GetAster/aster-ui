# Conversation reader preview

`@getaster/elements-preview` contains an experimental conversation reader for
chat, email, topics and ticket activity. It loads a recent window, preserves the
visible message when history or content height changes, and retains drafts while
opening a related discussion. APIs may change or be removed.

[Try the live preview](../playground/conversations.html). The example uses simulated
data and delivery; it does not contact a conversation service or send email.

## Load the optional module

```ts
import { ConversationSession, ConversationReader } from '@getaster/elements-preview';
import '@getaster/elements-preview/styles/conversation.css';
```

Load the ordinary Aster theme/base styles too. Lamplight applies on `:root`
as it is; Harbour (`harbour.css`) applies only with `data-identity="harbour"`
on the root element, so a page that loads it without the attribute gets no
theme tokens, and no motion. For the browser distribution,
import `../lib/aster-ui-preview.js` after the stable module and load
`../lib/aster-ui-preview.css`. Stable pages do not fetch the optional module.
For server-side/headless code, import the session from
`@getaster/elements-preview/conversation` without registering DOM elements.

## Supply a conversation window adapter

Adapters provide latest, earliest and around-entry windows (`open({ at })` with
`"latest"`, `"earliest"` or `{ entryId }`) and both paging directions. Entries
have stable IDs, a deterministic `order`, and opaque
per-entry boundary cursors that the adapter accepts for both older and newer requests.
An `order` is text, a finite number, a bigint, or a tuple of those compared
position by position; text compares by Unicode code point, numbers and bigints compare exactly by value, so a
sequence beyond 2^53 needs no padding as a bigint. Keep each position one kind
across a conversation. Do not use display time as the ordering key. Each window states whether earlier
or later entries exist; exact counts are unnecessary.

For example, an application's HTTP adapter can translate the requests below to
its own endpoint. These URLs illustrate an application contract, not a supplied
Aster server endpoint:

```ts
import type { ConversationAdapter, ConversationWindow } from '@getaster/elements-preview';

async function windowRequest(scope: string, query: Record<string, string>, signal: AbortSignal) {
  const response = await fetch(`/api/conversations/${encodeURIComponent(scope)}?${new URLSearchParams(query)}`, { signal });
  if (!response.ok) throw new Error('History is temporarily unavailable.');
  return await response.json() as ConversationWindow;
}

const adapter: ConversationAdapter = {
  open: ({ scope, at, signal }) => windowRequest(scope,
    at === 'latest' ? { at: 'latest' } : { around: at.entryId }, signal),
  older: ({ scope, before, signal }) => windowRequest(scope, { before }, signal),
  newer: ({ scope, after, signal }) => windowRequest(scope, { after }, signal),
};

const session = new ConversationSession({ scope: 'design', title: 'Product design', adapter, maxEntries: 80 });
const reader = new ConversationReader();
reader.session = session;
document.querySelector('main')!.append(reader);
await session.open();
```

The host owns the root session and calls `session.dispose()` when leaving its
workspace. Removing the reader releases context sessions it created, but does not
dispose the borrowed root. Give the reader a bounded CSS height or a flex/grid
region with `min-height: 0` so history has its own scrollable area.

While the scrollbar thumb is held, pages that load fill the space kept for
them, so the thumb stays under the pointer. Released inside space kept for unloaded history, the thumb stays where it
was let go and the loaded entries take that space. Released at the very top or
bottom while more history lies beyond, the pane opens the conversation at its
beginning or at the newest messages, so the thumb's position stays true.

Scrolling up within 240 pixels of the top automatically loads the next older page;
scrolling down near the bottom reloads newer messages evicted from the bounded
window, including messages already seen. Both preserve the visible message and
its offset. This is enabled by default in the main conversation, discussions and
focused reader. Requests run one at a time in the direction of scrolling;
loading stops at the beginning of history or on an error, where **Retry history**
resumes the failed request. Set `reader.autoLoadHistory = false` for manual loading
with the **Load earlier messages** and **Load newer messages** buttons.

`loadOlder()` and `loadNewer()` merge overlapping windows by ID. Windows retain at
most `maxEntries` (120 by default, minimum 10), evicting the opposite edge and
preserving boundary information. The view protects its current reading anchor,
focused message and selected text. If paging would evict protected content, it
keeps the window and explains why. This is bounded windowing, not a variable-height
virtualization engine.

The adapter resolves revision conflicts before delivering a page or notification.
Generation checks reject obsolete requests; they do not substitute for server
versioning or reconnect-gap reconciliation. Do not deliver older revisions over
newer confirmed content.

An adapter that can follow its own window implements `follow({ scope, signal }, sink)`.
The session calls it once, after its first successful open, and aborts `signal` when
it is disposed. Call `sink.apply({ upserted, removed, arrivals })` with confirmed
changes inside the window the session shows; they are contiguous with it, so new
entries merge anywhere in it. Call `sink.withdraw(reason)` when access is refused,
passing the error. Call `sink.interrupt(reason, retry)` when following stops for
another reason, and `sink.resume()` once it works again. `retry` tries again at once.

## Read a long conversation from an entity set

`windowedConversation(ctx, options)` is a ready adapter for conversations stored
as one entity set with an immutable order, such as a sequence number and the key. Order
fields may be text, dates, integers, floating-point numbers or Decimals with a
fixed scale. A Decimal without one, a timestamp with an offset, or a GUID is
refused when the adapter is created, because the browser could not order those
values exactly as the service does.
It reads history by key ranges rather than by offset, so reaching far back costs
the same as reading the newest page, and it keeps what is on screen live:

```ts
import { windowedConversation, webDataChangeHints } from '@getaster/elements-preview';

const adapter = windowedConversation(ctx, {
  set: 'Messages',
  order: ['seq', 'id'],             // oldest first; the last field is unique
  maxEntries: 120,                  // match the session's maxEntries
  // `order` is the row's order fields, compared exactly (Edm.Int64 and fixed-scale Edm.Decimal as bigints).
  entry: (row, order) => ({ id: String(row.id), order, author: String(row.author),
                   time: String(row.sentAt), text: String(row.body), revision: String(row.version) }),
  hints: webDataChangeHints({ root: serviceRoot, fetch: authorisedFetch }),
});
const session = new ConversationSession({ scope: 'support-1042', title: 'Support request', adapter, maxEntries: 120 });
```

Scope the set to one conversation with the context's criteria, so the service
decides what the reader may see. Declare the ordering fields required in the
model: the service can then serve each page from an index. The adapter sets each
entry's `cursor` itself.

The adapter follows the session through `adapter.follow`, which the session calls
after its first successful open:

- Edits, removals and new entries inside the window apply in place, including
  an entry committed late with an earlier position. Newer entries beyond a window
  that is not at the newest are counted in `session.arrivals` and shown as a
  new-activity action rather than inserted across the gap.
- What a pane is reading, focusing or has selected is never pushed out by them;
  the other end of the window gives way instead.
- When the service no longer holds a checkpoint, the window is read again in
  place. It is not shown empty in between.
- When access is refused, `session.withdrawn` becomes true: every entry goes,
  tracking stops, the draft stays, and Retry opens the newest entries again.
  `session.withdrawal` says why: `"signed-out"` after a 401 or a failed sign-in
  renewal, where the pane asks the reader to sign in again, or `"no-access"`.
- When following stops for another reason, such as a failing service or a delta
  link outside the service root, `session.interrupted` becomes true. The entries
  shown stay, the pane says new messages aren't arriving, and the adapter keeps
  trying, backing off to 30 s. **Try now** retries at once, and the notice goes
  when following works again. A transport you wrap yourself needs
  `DataContext.connect(transport, { serviceRoot })` to follow WebData's
  absolute delta links.
- Reads that a newer read overtakes change nothing.

`hints` wakes the adapter when the service reports a change. Without it, or as a
safety net for a lost hint, the adapter pulls every `pollMs` (5 s without hints,
20 s with them). When the watch itself is refused (401 or 403), the hints pull at
once, so the refusal withdraws the entries without waiting for the next poll.
In `WebDataHintStats`, `denied` counts those refusals and `refused` counts
streams turned away as too many (429). One adapter serves one session.

Every catch-up of a watched range, the poll and **Try now** included, runs
through its hints, so the stream always acknowledges what was applied. A hint
source of your own is a `ChangeHints` function: given a tracked query and a
`pull`, it returns `{ stop, wake }`, where `wake()` pulls now and settles when
the pull is done.

### Follow a list of your own

`webDataChangeHints` can also keep a tracked query of your own up to date, when the
service tracks changes for it:

```ts
import { webDataChangeHints } from '@getaster/elements-preview/conversation';

const tracked = await ctx.track({ set: 'Jobs' });
const watch = webDataChangeHints({ root: serviceRoot, fetch: authorisedFetch })(
  tracked, () => tracked.refresh());
```

If `tracked.mode` is `"snapshot"`, the service declined to track changes, so
nothing arrives by itself. Offer **Refresh**, which calls `watch.wake()` and reads
the list again.

When the service can't be reached, times out or is busy, the hints read again by
themselves. Any other error is not tried again until something else asks for a
read. After most errors the last rows stay. They are cleared after a 401 or 403,
and when the service no longer holds the checkpoint, so the list is empty if
reading it afresh then fails. Tell the reader:

- While `tracked.status.value` is `"error"`, say that the list may be out of date,
  or couldn't be loaded if it is empty, and offer **Try again**, which calls
  `watch.wake()`. `tracked.error.value` holds the reason, and `status` returns to
  `"current"` when a read works.
- After a 401 or 403, say that access ended instead, and don't show rows you
  copied from the query.
- When someone else signs in, don't wait for the service to refuse. Call
  `watch.stop()` and `tracked.dispose()`, clear what the page still shows, and
  connect a new `DataContext`.

## Show who wrote each entry

Give an entry a `principal` to show an avatar, a name and the author's part in
the conversation:

```ts
{ ...entry, principal: { id: 'user-41', displayName: 'Ana Reyes',
  avatar: { initials: 'AR' },          // or { src: '/avatars/41.png' }
  role: { label: 'Customer', kind: 'customer' } } }
```

`id` stays the same across entries. `role.label` is shown beside the name and
read with it ("Ana Reyes (Customer)"); `kind` is a stable token on the label's
`data-role` for styling. The avatar is decorative, since the name is beside it.
Without `principal`, the entry shows `author`. A `PrincipalRef` is display
identity only: what the reader may see is decided by the service's own principal.

## Shape the pane

`chrome` sets what the pane draws around its entries, and `selfId` names the
person reading. Both are properties of `aster-conversation-pane` and of
`aster-conversation-reader`, which passes them to every pane it draws. In YAML
the reader's `chrome` and `selfId` are the same.

```ts
reader.selfId = 'user-41';
reader.chrome = { header: false, events: 'line', own: 'end' };
```

| `chrome` field | Default | Effect |
|---|---|---|
| `header` | `true` | The kicker and title. With `false` the title stays in the history's accessible name, and the Focus launch moves to the position row. |
| `position` | `true` | The row that says "Following latest" or "Reading history", with Previous, Next and Latest. With `false` the row goes; `Alt+End` still goes to the latest entry, and `Alt+ArrowUp/Down` still steps between messages. With both `header` and `position` false, a row holding only the Focus launch remains while focus mode is on. |
| `events` | `"entry"` | `"line"` draws an event (`kind: "event"`) as one quiet centred line of its text and time, with no author or side rule. An `entryRenderer` still draws the entries it is given. |
| `own` | `false` | `"tint"` gives the reader's own entries a soft accent background. `"end"` also sets them at the inline end, so in a right-to-left page they sit on the left. Follows `selfId`: the individual, not the team. |
| `sides` | `false` | `"start"` or `"end"` seats the own side there, the other party opposite and neutral entries across the full width. Follows each entry's `side`. See below. |

`chrome: false` is the same as `{ header: false, position: false }`, and `true`
or unset keeps every default. An unknown field is refused.

`selfId` is the `principal.id` of the person reading, which the application
knows; the pane does not guess. An entry whose principal has that id carries
`data-own`, and an entry with `principal.role.kind` carries `data-role` with its
value, for your own styling. Own entries keep the same accessible name as any
other (author, then time): the tint and the side carry no meaning alone, and
forced colours draw the tint's border. `selfId` is display identity only, like
`principal`.

Three component variables tune the geometry. Set them on the pane or any
ancestor, including from your own density rule:

| Variable | Default | Sets |
|---|---|---|
| `--aster-conversation-measure` | `76ch` | Longest line of message text; `none` fills the entry. An email card's outer width, padding and border included, is 78ch by default, the measure plus `2ch` for a custom length, and the entry's full width with `none`. Focus's reading column keeps its own width. |
| `--aster-conversation-pad-inline` | `24px` | Space beside the history, header and composer. At narrow widths it applies up to `16px`. |
| `--aster-conversation-pad-block` | `16px` | Space above the history; the header and composer derive their block spacing from it. |

### Sides: the viewer's team on one side

A thread reads differently to each party. Give each entry a `side`, relative to
the person reading, and set `chrome.sides`:

```ts
reader.chrome = { sides: 'start' };
reader.selfId = viewer.id;   // the person; `side` is their team

// A support ticket read by an agent or by the customer. `party` is the
// application's own record of which side an author belongs to.
const entry = (record, viewer) => ({
  id: record.id, order: record.order, cursor: record.cursor, time: record.time, text: record.text,
  author: record.author?.name ?? 'System',
  principal: record.author && { id: record.author.id, displayName: record.author.name,
    role: { label: record.author.party === 'support' ? 'Support' : 'Customer', kind: record.author.party } },
  // Team members share the own side; system events are neutral; nobody is guessed.
  side: !record.author ? 'neutral'
    : record.author.party === viewer.party ? 'own' : 'other',
});
```

The same ticket then reads with the agent's team (Sam and Lena) on the own
side for an agent, and with the customer on the own side for the customer.
Build entries again when the viewer changes, for example with a session per
viewer.

`side` is `"own"` for the reader and their team, `"other"` for the other party and
`"neutral"` for system activity such as events. Several support agents share the
own side, and each entry keeps its actual author, name and time. The application
decides the side; the pane never infers it from `role` or `principal`, and it
changes nothing about what the person may see, the text's direction or the
order of entries. An entry without a side is neutral. Without `chrome.sides`
(the default) `side` is ignored and every entry starts at the inline start.
Each article carries `data-side`, for your own styling.

`side` and `data-own` answer different questions. `data-own` means this reader
wrote the entry (`selfId`); a teammate's entry is on the own side and is not
`data-own`. `chrome.own` tints or seats by `data-own`; when `chrome.sides` is
set, sides decide placement and `own: "end"` no longer moves entries. Start and
end are logical, so a right-to-left page mirrors them. In the example, switch
Viewer between Sam, Lena and Mina to see one thread from both parties.

### Styling your own entries

The pane keeps a custom entry's view until one of three things happens: the
entry object is replaced, the `entryRenderer` is replaced, or a signal the
renderer reads changes. An unrelated update, such as the reader scrolling or
focusing a link, does not run the renderer again, so a focused control inside
your view stays put. Update a message by giving the pane a new entry object
with the same `id`, never by mutating the old one:

```ts
// An adapter following its own window:
sink.apply({ upserted: [{ ...entry, text: 'Edited text' }] });
// Or, from the page, through the reader:
reader.receive('design', { ...entry, text: 'Edited text' });
```

Only that entry's view refreshes. A renderer that depends on the viewer or on
permissions should read them from a signal, so it refreshes when they change,
or the page should assign a new `entryRenderer` when they do, which refreshes
every entry.

The pane wraps what a custom `entryRenderer` returns in a `div.ac-rendered`
(it has no box of its own, except to size an email card to the measure). A
selector that reaches your output through the pane's structure, such as
`.ac-entry > .ticket-email`, no longer matches. Give your rendered root a class
you own, for example `.ticket-email`, and style it by that class alone.

### Text direction

Each message takes its direction from its own first letter, so an Arabic
message reads right to left in an English interface and an English one left to
right in an Arabic interface. Quoted excerpts do the same. Text with no
letters, such as a time, follows the interface. The side an entry sits on
does not change with its text.

Output from your own `entryRenderer` is yours to mark. Put `dir="auto"` on the
element that holds the person's text, with `text-align: start` so it aligns
to that direction in every browser:

```ts
pane.entryRenderer = entry => html`<div class="ac-email"><p dir="auto" style="text-align: start">${entry.text}</p></div>`;
```

[Try the options](../playground/conversation-options.html).

## Files sent with an entry

`attachments` on an entry lists files under its text. Each has its own
Download, and a Preview beside it when the pane can show it:

```ts
{ ...entry, attachments: [{ reference: 'files:log-7', name: 'session.log', size: 18432 }] }
```

A public `https:` reference downloads as it is. A reference in a scheme that the
composer's `attachments.referenceSchemes` allows goes through
`attachments.resolve`, which returns a URL or a `Blob`; the same resolver serves
images and links in Markdown entries. Any other reference is listed but cannot
be opened. Sizes are in bytes and shown in the page's language.

`details` is an optional list of short texts shown after the size, in the chip
and under the file's name in the preview: a page count, a scan result, or your
own size text when you leave `size` out.

```ts
{ reference: 'files:renewal', name: 'renewal.pdf', size: 90112, details: ['1 page', 'Scanned: clean'] }
```

Details are plain text: markup in them is shown as typed, and blank or
non-string items are ignored. A chip shows them on one line and shortens a long
text with an ellipsis, with the full text on hover; the preview wraps it. They
are not part of the Preview and Download button names. Without `details`, the
chip is as before.

### Preview attachments

Screenshots, logs, JSON and PDFs open in a sheet over the pane, so the person
can read them without leaving the conversation. The two compact buttons are
named for the file: "Preview session.png" and "Download session.png". A file
the pane cannot preview has only Download, with the reason beside it: "Too
large to preview" or "No preview for this type". The
sheet has Download and Close, and Previous and Next when the entry has more
than one file it can preview. Each file keeps its place while the sheet is
open. Escape or a press outside the sheet returns to the file's Preview, and
the pane, the page's scroll position and the draft stay as they were.
Scrolling past either end of the file does not scroll the page behind it. A ready file in the draft opens the same
preview, to check it before sending.

An application's own file list, outside the pane, opens the same sheet with
`pane.previewAttachment(files, { index, opener })`. `files` is one attachment
or an array, `index` counts in the array you pass (default 0, and a file the
sheet cannot show starts at the next one it can), and `opener` is the button
that takes focus again when the sheet closes (default the active element). It
returns `true` when the sheet opened and `false` when it did not: preview off,
nothing it can show, or the pane not connected. A sheet already open takes the
new files in place, so there is never more than one. Ask
`pane.attachmentPreviewState(file)` first to show a Preview button only where it
will work: `true`, `"too-large"`, `"type"` or `"unavailable"`, the same answers
the pane's own list uses, and `"type"` for everything when `attachmentPreview` is
`false`. The sheet uses the pane's limits and `composer.attachments` resolver,
and its Download goes through that resolver too; your list still draws its own
Download. [Try it beside the pane](../playground/conversation-attachments.html).

- **Images** (PNG, JPEG, GIF, WebP, AVIF) fit the sheet in both directions, with an Actual size
  toggle that opens on the middle of the image, or at the top when it is more
  than twice as tall as it is wide. SVG downloads, since it can carry script.
- **Text** (`text/*`, `.log`, `.txt`, `.csv`, `.md` and similar) shows in
  monospace with line numbers and a wrapping toggle. Only the first 256 KB
  loads at first. For a longer file, **Go to end** loads the last part
  (logs usually fail at the end) and **Load more** the next one. The sheet
  says how much it shows: "Showing the last 256 kB of 20 MB".
- **JSON** within one part is indented, and its objects fold. A file that
  doesn't parse shows as text.
- **PDFs** open in the browser's own viewer. Where there is none, the sheet
  says so and offers Download.
- **Word, Excel and PowerPoint** files (DOCX, XLSX, PPTX), when you add Aster
  Office (see below). Documents and slides show a page at a time, with
  Previous, Next and a page or slide list. A slide shows whole, with an Actual
  size toggle; a document page keeps its reading width and scrolls. A workbook shows a read-only table
  of each sheet, with a sheet list.
- Anything else downloads, as does an image or PDF whose size is known to be
  over the limit.

Previews are read-only, whether the file was received or is in the draft. A
person can page, choose a sheet or slide, select text, see an image at actual
size and download the original. Nothing in a preview edits, saves or changes
the file. Editing a document is a separate capability an application chooses to
offer, as the Mail example does with its document editor; it is not part of
the attachment preview.

When your service keeps a smaller copy of a large file, such as a reduced
image of a full-resolution capture, give it as `preview`. The pane decides from
the copy's type and size, the sheet shows the copy and says so, and Download
still fetches the original:

```ts
{ reference: 'files:capture-9', name: 'capture.png', type: 'image/png', size: 50_331_648,
  preview: { reference: 'files:capture-9-small', type: 'image/jpeg', size: 412_000 } }
```

The arrow, Page Up, Page Down, Home and End keys scroll the file as soon as it
opens. In a PDF, click the page or Tab to it first: the browser's own viewer
takes the keys. With several files, the left and right arrows step between them when the file
has focus.

The preview checks the bytes against the claimed type before showing anything.
A file typed `image/png` that is really HTML never renders. When the file itself
is the problem, the sheet says which and offers only Download: it is protected
with a password (Word, Excel and PowerPoint), in an older Office format, or
damaged. Retry appears when trying again could help, as after a failed download.
Some damage is found only by the engine that opens the file; the sheet then says
the file couldn't be previewed, with Retry. Text is only ever inserted as text. Failure text from the
resolver or the server is not shown.

Parts of a long file come from a `Range` request for a URL, or from the
resolver, which now receives `kind: "preview"` and, when only part is wanted,
`range`: `{ start, end }` (inclusive) or `{ suffix }` for the last bytes. It
may return just that part as a `Blob`, which suits a log API that reads from
an offset:

```ts
resolve: async (reference, { signal, kind, range }) => {
  if (kind === 'preview' && range) return api.readPart(reference, range, { signal });
  return api.download(reference, { signal });   // a URL or a Blob, as before
},
```

A resolver that ignores `range` keeps working; it returns the whole file and
the preview reads only the part it needs. A URL that answers `206` with
`Content-Range` gets Go to end and Load more. If the server ignores the
range, the preview stops reading after the first part, so a large log is
never downloaded in full, and says "Only the beginning is shown. Download the
file to read the rest.", with Download. A request is aborted when the person
closes the sheet or moves to another file, and after 30 seconds.

`attachmentPreview` on the pane or the reader configures this:

```ts
pane.attachmentPreview = false;                  // every attachment downloads
pane.attachmentPreview = {
  kinds: ['image', 'text', 'json', 'pdf'],       // the default: these four, plus each Office kind with a loader
  maxBytes: { image: 20e6, pdf: 20e6 },          // the defaults
  textChunk: 256 * 1024,                         // how much text loads at a time
};
```

#### Word, Excel and PowerPoint previews

These previews are optional and use Aster Office. Install `@getaster/office`
and give `attachmentPreview.office` a loader for each format to preview:

```ts
pane.attachmentPreview = {
  office: {
    document: () => import('@getaster/office/docx'),       // DOCX
    workbook: () => import('@getaster/office/xlsx'),       // XLSX
    presentation: () => import('@getaster/office/pptx'),   // PPTX
  },
  maxBytes: { office: 20e6 },                              // the default
};
```

Nothing loads with the page. The first Preview of a file of a kind loads that
kind's engine only, so previewing a workbook never fetches the Word engine.
While it loads, the preview shows a progress bar where the file will appear. A
file that opens quickly shows no bar: the preview follows the page's progress
timing, set with `provideProgressPolicy`, which waits 250 ms by default. The bar
shows how much of the engine has arrived when the loader's module reports it
through `onProgress`, and movement without an amount when it doesn't.

Without a loader, files of that kind keep Download only, with "No preview for
this type" beside them, and `@getaster/elements-preview` has no dependency on
Aster Office. Leave out a format to keep it download-only. To accept these
files in the composer, add `.docx`, `.xlsx` and `.pptx` to `files.accept`.

The same rules apply as for other kinds. The file is checked as an Office
package before the engine loads, a file over `maxBytes.office` is not fetched,
and closing the sheet or moving to another file stops the download or the
opening and closes the file. A workbook shows each
visible sheet with its layout and formatting: fonts, colours, borders, alignment, column
widths, table styles and conditional formatting with its colour scales, data
bars and icons. Pictures, shapes, charts and sparklines sit where the sheet has
them, and the values behind each chart are under Chart data. It covers the first
200 rows and 32 columns and says when there is more.

Formulas show the result saved in the file. Files written by scripts often have
none, so the preview calculates those itself, for up to three seconds. A cell it
can't calculate stays blank, and a note says that some results are unavailable.
The preview also leaves results blank when it detects a dependency on an
unavailable calculation. It can miss one: if an unavailable formula fills
several cells and the file doesn't record which, a formula that reads only one
of the others sees it as empty. To read all of a cell cut short
by its column, click it or reach it with Tab and the arrow keys. Hovering shows
the full text too.

Grouped shapes, SmartArt, embedded objects and pictures linked from elsewhere
are left out, and unusual shapes, such as stars, are drawn as rectangles. A conditional format with icons
picked one by one shows its set's standard icons, which can mean something else,
and custom colours for bars below zero show as red. In each case the preview says
that something is missing or simplified. A shape's gradient fill becomes one
colour, without a note. To show a workbook outside the preview, pass
one of its sheets to `workbookView`. A document that needs
fonts the browser doesn't have says so. Download is always there and fetches
the original.

[Try the attachment preview](../playground/conversation-attachments.html).

### Send files with a reply

`files` on the session options lets a draft carry files. The composer then
shows an Attach files button, takes files dropped on it or pasted into it,
and lists them as chips under the editor while they upload:

```ts
const session = new ConversationSession({ scope, title, adapter, files: {
  accept: ['image/*', '.pdf', '.log'],
  maxSize: 20 * 1024 * 1024,
  maxFiles: 5,
  upload: async (file, { signal, progress }) => {
    const { id } = await storeFile(file, { signal, onProgress: progress });   // your storage
    return { reference: `files:${id}`, name: file.name, size: file.size, type: file.type };
  },
} });
```

Each file uploads as soon as it is added. `attempt` names that file's upload, so
your service can stage it once across retries: it stays the same for every
attempt to upload one file, including Retry, and differs for each file added,
even from the same `File`. `progress` takes a fraction from 0 to
1: report what has been sent, such as an `XMLHttpRequest` upload's `loaded /
total` when `lengthComputable` is true. The chip shows that fraction as a
determinate bar named with the file and the whole percentage, "Uploading
report.pdf, 40%". Until you report, and whenever the total is unknown, call
nothing: the bar is indeterminate and named "Uploading report.pdf". The pane
never estimates progress, and ignores a value that is not a number. Cancel
(the file's ✕ while it uploads) aborts `signal`; a failed file keeps its chip
with Retry and Remove. Do not draw your own bar for these files;
[aster-lint](aster-lint.md) points to this when it finds a hand-made
`<progress>`. A file is refused before uploading, with a reason the person can read, when
its type isn't in `accept` (MIME types, `type/*` or extensions), it is larger
than `maxSize`, the draft already holds `maxFiles`, or your `check(file, files)`
returns a message. A file of the wrong type is told which types it can be, such
as "You can add: images and PDF." When `accept` has a type without a plain name,
the message leaves the list out. Uploading files can be cancelled, failed ones retried, and
any file removed. Failure text from your upload is never shown as it is; the
chip says the file couldn't be uploaded, and the error stays on
`session.files.files` for you.

Send waits until every file is ready: while one is uploading, failed or
refused, Send is unavailable and says why. A reply may be files alone.
`adapter.send` receives them as `attachments`, the same objects your upload
returned, and the entry it returns shows them as described in
[Files sent with an entry](#files-sent-with-an-entry). A review receives them
too, and adding or removing a file ends a review in progress. The send `key`
changes when the files change, so a retry of the same draft keeps its key.
Closing the conversation stops every upload.

With a rich text composer whose `formats` include `image` and whose
`attachments.upload` is set, an image pasted or dropped into the editor stays
an inline image, as before; every other file goes to the draft's files, so
nothing is handled twice.

### Undo send

`undoSend` on the session options holds each reply for a few seconds, with
Undo, before `adapter.send` gets it. It is off by default; `true` holds for
five seconds, `{ delay }` for 2 to 30 seconds:

```ts
const session = new ConversationSession({ scope, title, adapter, undoSend: true,
  onUnsent: (replies, reason) => keepForLater(replies) });
const toaster = document.querySelector('aster-toaster');
toaster.chrome = { position: { block: 'start' } };   // the default is the bottom
pane.toaster = toaster;                              // or reader.toaster
```

A toaster sits at the bottom of the page by default, which is where the
composer is: during the Undo countdown the toast would cover the composer's
attach button and file chips, most noticeably on a phone. Set
`chrome: { position: { block: 'start' } }` (shown above through the `chrome`
property) to show toasts at the top instead.

The review and the file checks run first; a reply is held only once they let
it go. The editor then clears for the next message, and a line under it says
"Sending in 5 s" with **Undo**. **Send now** appears on the earliest held
reply. With a `toaster`, a toast shows the same countdown with Undo. It
belongs to the session, not the pane, so it stays usable after switching to
another conversation. Dismissing the toast neither sends nor cancels, and
hovering it doesn't extend the wait. Undo from the toast leaves "Reply not
sent." for a few seconds; sending again from the session replaces it with the
new countdown, and other toasts are left alone.

- **Undo** cancels only the send: nothing reaches the adapter. The files were
  already uploaded and come back as ready chips, so sending again reuses
  them. The reply returns exactly, with its reply target, to an empty draft.
  If the person has started something new, nothing is merged: the reply
  waits above the editor as "Not sent", with **Edit** (once the editor is
  empty) and **Discard**.
- **Each reply has its own timer.** Only Send now shortens it. A second Send,
  switching conversations or closing a pane leaves it running, so keep the
  session alive while the person is elsewhere, as you would for a draft.
- **The answered entry going away** stops that reply; it is never sent
  without its target. Undo brings it back with the target marked
  unavailable.
- **Access withdrawn, or the session disposed**: nothing is sent and nothing
  is kept. `onUnsent` receives the replies.
- **Leaving the page** while a reply is held asks the browser to confirm.
- Once the request starts, Undo is gone. A failure then puts the reply back
  and says why.

`session.held` lists the waiting replies and `session.unsent` the ones that
came back while the draft held something else. `undoSend(id)`, `sendNow(id)`,
`editUnsent(id)` and `discardUnsent(id)` act on one. `sendState` is `held`
while replies wait.

Give the file options a `discard(attachment)` to delete uploads a draft no
longer uses: a ready file removed from the draft, or the files of a discarded
"Not sent" reply. It is never called for a file that reached an entry.

[Try undo send across two conversations](../playground/conversation-undo.html).

### When a send fails or may have been sent

A failed `adapter.send` is read with `writeOutcome` from `@getaster/data`, and
`session.sendOutcome` holds the result: whether the message took effect
(`applied`: `"no"`, `"unknown"`, `"partial"`, or `"yes"` when it was stored
but couldn't be shown), and any effects beyond the
service. The composer words the failure by that outcome, and always as two
sentences, the error and then what to do:

- not applied: "{error}. Your draft is retained. Try again."
- unknown: "{error}. The message may already have been sent. Check the
  conversation before sending again."
- partial: "{error}. Only part of the message was sent. Check the conversation
  before sending again."
- stored but not shown: "Your message was sent, but it can’t be shown here.
  {error}. Check the conversation before sending again."
- possible effects elsewhere, such as mail sent, are named after any of these.

`sendOutcome` clears when a send is confirmed, or when the draft is emptied
once nothing is unresolved. It is never lowered by a later refusal.

**The send guard.** A send whose outcome is unknown or partial may be stored,
and one stored but not shown certainly is. A 409 with code `SendKeyExists`
means the key was already used, so it is guarded and checked even when the
service says nothing was applied: the message under that key may be the one
the person meant. Another 409 the service marks not applied (a closed
ticket, say) doesn't guard; an unmarked 409 is unknown and does. A service
that reports a used key differently (another code or status) is mapped in
the adapter, which rethrows it as the session expects. Web Data, for
example, answers a plain create that repeats a key with a general 409
`Conflict` marked not applied: that only says this request wrote nothing,
and the first one may be stored. Map it by its code, never by its message
text, and only when it is marked not applied; an unmarked, unknown or
partial answer is guarded already and passes through unchanged:

```ts
async send(request) {
  try { return await postMessage(request); }
  catch (error) {
    if (error instanceof ODataError && error.status === 409 && error.code === "Conflict" && error.notApplied)
      throw new ODataError(409, "SendKeyExists", error.message, error.details, error.target, error.etag,
                           { reference: error.reference, outcome: error.outcome, wellFormed: true });
    throw error;                                     // TicketClosed and other specific refusals stay definite
  }
}
```

The session then guards the send, keeps its key and calls `checkSend`,
which looks the message up by author and key within the tenant and compares
the whole intent. A miss, a mismatch or a failed lookup leaves it
unresolved, under its original key, with no second request. The cost is
that an unrelated general conflict on such a create is guarded too, until
the person checks or sets it aside. A send action that answers
`SendKeyExists` itself avoids the mapping.

A recognised validation refusal (a well-formed 400 or 422 OData error with
the code `ValidationFailed` that states no outcome, `sendOutcome.correctable`)
does not guard: the person corrects the message and sends it, deliberately.
Sending it again, or sending something else in its place, could duplicate it,
so the session guards itself until it is resolved. `session.sendGuard` holds
the unresolved send (its outcome, the text, files and reply target as sent,
whether a check is running, whether the last check could not tell). While it is
set:

- `send()`, `sendNow()` and a held reply whose delay ends are refused. Nothing
  reaches the adapter and no key is made; `sendError` says why. This includes
  sending the same draft again.
- The pane's Send and Send now buttons are unavailable, and say why on hover
  and to a screen reader. `session.sendBlocked` gives the reason to a composer of your
  own: it is set whenever `send()` would refuse the draft as it stands, and
  also covers unsettled files, a reply target that is gone and content set aside.
- Editing stays available, and what the person writes is never sent by the
  guard's resolution. Files the unresolved send refers to are not offered to
  `discard` when their chips are removed.
- The guard belongs to the session, which has one audience. It survives
  reloading or refreshing the conversation view.

Only a confirmed non-application lets the person send again, and then the
draft goes under a fresh key, edited or not. The old key is never used
again; a service may refuse it in any case, for example once a claim has
cancelled it.

**Letting the adapter check.** Add the optional `checkSend` to the adapter:

```ts
async checkSend({ key, scope, signal }) {
  // Read only. A key is unique per author, so filter by the signed-in author
  // and tenant too, then make sure the message is the one this send made.
  const found = await lookUpMessage({ author: me.id, tenant: me.tenant, sendKey: key }, signal);
  if (!found) return undefined;  // not visible is not proof it wasn't sent
  return sameIntent(found, pending[key]) ? toEntry(found) : undefined;
}
// resolves to
//   the entry                    it was sent
//   "not-sent"                   the service confirms nothing was applied
//   undefined                    can't tell
//   { entry, reconciled: true }  a partly applied send, found and reconciled
```

`sameIntent` compares what the send carried: the ticket, the audience, the
text and exactly the same attachments. A message under the key that differs
is another intent that reused the key; leave it unresolved and let the person
decide. The session calls it once after an unknown outcome or a
`SendKeyExists` refusal, and
`session.checkSend()`
calls it again. The composer shows **Check status** when the adapter has it.
With `windowedConversation`, give `checkSend` to the adapter options instead: it
receives `key` and `signal`, and resolves to the stored row, or to
`{ row, reconciled: true }`, which the adapter maps with `entry`.
Return `"not-sent"` only when the service confirms the original attempt
can no longer take effect and left no effects to resolve: a refusal of that
request marked not applied, or a durable cancellation your service records.
A lookup that finds nothing, an error, a timeout or a pending claim is
`undefined`, because the first request may still land.

Two answers retire a send's key, and the next send, which the person makes
deliberately, goes under a fresh one:

- the send itself was refused and marked not applied (a closed ticket, say),
  other than `SendKeyExists`, or the transport has proof the request never
  left (`NetworkError.sent` is `false`). A fetch that fails, offline or not,
  or a lost answer, may have reached the service: it stays unknown and
  guarded;
- `checkSend` answers `"not-sent"` for an earlier attempt.

The old key is never used again. `SendKeyExists`, a partial send, possible
effects elsewhere and an unmarked validation refusal never retire it.

People who lose their connection meet this often: the send that failed is
unknown, so the same text can't go again until the attempt is settled. A
lookup that finds nothing can't settle it. Where the service offers a send
claim, the host can offer a separate, deliberate action that cancels the
attempt by its key. `checkSend` then only reads the claim, and answers
`"not-sent"` once it is recorded as cancelled (see **After a reload**
below). The person then sends the same text again, under a fresh key. Never
cancel inside `checkSend`: the session also calls it by itself after an
unknown outcome. Without a claim, the person sets the attempt aside and
sends a changed message.

A found entry is shown and the guard clears, and edits made since
stay in the draft. For a partial send, finding the entry does not clear the
guard: it needs `{ entry, reconciled: true }` from the host, or the person's
own choice below. `"not-sent"` never settles a partial send. Answers for an
earlier attempt, or that arrive after the guard was resolved another way, are
ignored. `session.checkSend()` resolves to `"sent"`, `"found"`, `"not-sent"`,
`"inconclusive"` or `"ignored"`. A lookup that finds nothing never settles a
send that may have had effects elsewhere, even when it says `"not-sent"`.

**Resolving by hand.** Without `checkSend`, or when it can't tell, the person
checks the conversation and chooses, with `session.resolveSend(resolution)`:

- **I found it** (`"found"`): the message counts as sent and the guard clears.
- **Set it aside** (`"set-aside"`): the guard clears so the person can go
  on, but the attempt stays pending: it may still take effect. Its content is
  never sent again as it was, whatever key it would go under (a unique key
  can't undo effects outside the service, and a lookup that missed proves
  nothing), and its files are kept rather than offered to `discard`. A
  changed draft is new work and goes as a second message under a new key;
  if the first one did land, the recipient gets both.

**Checking a send set aside.** Each attempt set aside keeps its own key,
outcome and wording, and `session.setAside` lists them. When the adapter has
`checkSend`, the composer lists each one with **Check again**, and
`session.checkSetAside(id)` asks again by that attempt's key. Checking never
sends anything. What comes back settles only that attempt:

- Found: it is shown and the attempt is retired. Its files stay with the
  stored message and are never offered to `discard`. The draft is cleared
  only if it still holds that content; edits made since stay.
- `"not-sent"`: the content may go again when the person sends it, under a
  fresh key. This never applies to a partly applied send or one
  that may have had effects elsewhere: a lookup can't see outside the
  service.
- Nothing, or an error: the attempt stays set aside and its content stays
  refused.

**A file shared with an earlier send.** When a changed draft still carries a
file that an unresolved or set-aside send also carries, the composer says so:
if the earlier send landed, a service that links a file to one message may
refuse it here. The person can check that send, or remove the file and
attach a separate copy; the draft and its files are kept either way.
`session.sharedFiles` lists those files with the attempt that holds them. It
is worked out from what the session holds, never guessed from an error.

A newer check of the same attempt supersedes an older one, and an answer for
an attempt that has since been retired is ignored. A message sent in the
meantime settles no attempt. `checkSetAside` resolves to the same results as
`checkSend`.

Neither means "not sent": there is no choice that sends the draft as new
without the person having looked, so an adapter without `checkSend` is never
stuck. A host with its own status screen can call `resolveSend` itself.

**After a reload.** The guard and the send key live in memory with the
session. A full browser reload loses both, and a draft the host restores is
sent under a new key, so a first send that landed is stored twice even by a
service unique on `key`. Don't present a reload as evidence that a message
was not delivered.

The adapter sees every key, so a host that restores drafts can keep the
attempt itself, and settle it before the draft can go again:

```ts
async send(request) {
  const intent = { scope: request.scope, text: request.text, replyTo: request.replyTo,
                   attachments: (request.attachments ?? []).map(a => a.reference) };
  pending.save({ ...intent, key: request.key });       // before the request leaves
  const entry = await postMessage(request);
  pending.remove(request.key);                          // confirmed: the attempt is spent
  return entry;
}
// After a reload, before offering a restored draft:
const earlier = pending.find(restoredIntent);
if (earlier) {
  const found = await lookUpMessage({ author: me.id, tenant: me.tenant, sendKey: earlier.key });
  if (found && sameIntent(found, earlier)) { pending.remove(earlier.key); showAsSent(found); }
  else holdAsUnresolved(earlier);                       // a miss is inconclusive
}
```

- A send still in flight when the page goes away has no guard yet and has
  already left the draft, so saving `sendGuard` is not enough: the record
  saved in `send` is what lets you find it after the reload.
- Attempts the person set aside are memory only too: `session.setAside`
  starts empty after a reload, and Check again goes with it. Keep the record
  from `send` until the attempt is settled, not merely set aside, and after a
  reload refuse that content and keep its files yourself until your lookup
  settles it.
- Save before the request leaves. Remove the record only on a confirmed
  answer, a refusal of that request marked not applied, or a lookup that
  finds the message. A `SendKeyExists` refusal doesn't count: the message may
  exist, so the record stays until the lookup settles it. A lost answer
  leaves it in place.
- A lookup that finds nothing is inconclusive: the first request may still
  land. Treat the attempt as set aside: don't send that content again as it
  was, keep its files, and let a changed draft go as a new message. A unique
  key makes a late duplicate refusable, but it can't undo effects outside
  the service, so it is a safeguard, not permission to resend.
- Where the service offers a send claim, the host can settle a restored
  attempt deliberately: cancel by its key, then read its own claim. A
  cancelled claim is a confirmed non-application, so `checkSend` returns
  `"not-sent"` and the next deliberate send goes under a fresh key. A claim
  marked sent is the found path. Never cancel an attempt whose send took no
  claim. See the service's own guide for the claim.
- Match on the whole intent: the conversation, the reply target, the text and
  exactly the same attachment references.
- Scope the store to the signed-in account and tenant, so another account
  never sees it. Store references, never file contents or credentials. Keep
  an unresolved record until it is settled; expire only resolved ones. A
  service that keeps send keys unique indefinitely gives no retention to
  expire against. If policy clears the store on sign out, an unresolved
  attempt can no longer be held after it.

`EditModel.unresolvedCreate` is memory only in the same way; after a reload,
look the record up by a reference your application assigned before saving.

### Reply to one entry

An adapter whose service records which entry a reply answers declares
`replies: 'entry'` and reads `replyTo` in `send`:

```ts
const adapter = {
  replies: 'entry',
  async send({ text, key, replyTo, signal }) {
    return toEntry(await postReply({ text, key, replyTo }, { signal }));
  },
  // open, older, newer…
};
```

`windowedConversation` takes `replies: 'entry'` in its options, and passes
`replyTo` to its `send`.

Each entry's Reply action then makes the draft answer that entry:
`session.replyTo(entryId)`. The composer shows its author and the start of its
text above the editor, or its file names when it has only files. Choosing it shows the entry, opening the window
around it when it has scrolled out. Another Reply replaces the target, and
Stop replying (`session.clearReply()`) removes it; neither touches the draft's
text, formatting or files. An internal note is marked as one. The target goes
with the send, and with the review, and clears once the reply is confirmed. A
change of target ends a review in progress and gives the send a new key.

When the entry is deleted or removed from what this reader may see, the target
keeps only its id, says the message is no longer available, and blocks the
send until it is removed. Losing access to the conversation clears it.
Without `replies: 'entry'`, Reply focuses the composer and the reply goes to
the conversation as a whole.

An entry that answers another carries `replyTo` (`entryId`, and the `author`
and `excerpt` the service lets this reader see). The pane shows it above the
entry's text, as a button that shows the original. With
`available: false` it says the original is a message the reader can't see.
Only the id goes from the client to the service; what a reader sees of the
original is the service's decision.

### Show the message the conversation is waiting on

When a ticket waits on the person, the question can scroll out of view while
they write. Set `awaiting` to the entry's id on the pane or reader, or to
`{ entryId, excerpt?, label? }`:

```ts
pane.awaiting = 'm03';
pane.awaiting = { entryId: 'm03', excerpt: 'Which browser are you using?' };
reader.awaiting = undefined;   // the application's data says it no longer waits
```

While that entry is not entirely inside the scroller, a strip above the editor,
below any reply target, names it: "Waiting for your reply", its author and the
start of its text, with a **Show message** button. The strip goes when the entry
is fully in view, or when it is taller than the scroller and covers it. An entry
that is not loaded shows the strip with your `excerpt` (without one, the label
and the button); **Show message** loads the window around it. The strip is
removed by clearing `awaiting`, `readingOnly` or `composer = false`. Sending a
reply does not clear it, since whether the ticket still waits is your data.
`label` replaces the default words; the `awaitingLabel`, `showAwaiting` and
`awaitingGone` text keys translate the rest. Setting or clearing `awaiting`
is announced once, politely; scrolling announces nothing. A reader gives it to
the pane showing its own conversation.

`pane.reveal(entryId, { block })` is what the button calls. `block` is `"start"`
(the default, near the top), `"end"` (the entry's end against the composer) or
`"nearest"` (only as far as needed). It opens the window around an entry that
is not loaded, focuses the entry, and resolves to whether it was shown; an
unknown id resolves `false`. [Try it](../playground/conversation-awaiting.html).

## Your own entry fields

`ConversationEntry<D, P>` types an entry's `data` as `D` and its `principal` as
`P`, which extends `PrincipalRef`. Return that type from the adapter and the
session, its changes, what `send` confirms and the pane's callbacks all carry
it; nothing needs annotating twice.

A support model whose message has a `kind` (`public_reply`, `internal_note`,
`system_activity`), an `author` key and a `body` maps like this:

```ts
interface Person extends PrincipalRef { readonly team?: string }
type Message = ConversationEntry<{ readonly messageKind: MessageKind }, Person>;
const kinds = { public_reply: 'message', internal_note: 'note', system_activity: 'event' } as const;

const adapter = windowedConversation(ctx, {
  set: 'Messages', order: ['seq', 'id'],
  entry: (row, order): Message => {
    const principal = people.display(String(row.author)); // your directory of display profiles
    return {
      id: String(row.id), order, cursor: '',
      time: formatTime(row.created), text: String(row.body ?? ''),
      author: principal.displayName, principal,
      kind: kinds[row.kind as MessageKind], data: { messageKind: row.kind as MessageKind },
    };
  },
});
const session = new ConversationSession({ scope, title, adapter }); // ConversationSession<Message>
const pane = new ConversationPane<Message>();
pane.session = session;
pane.entryRenderer = (entry: Message) => entry.data?.messageKind === 'internal_note' ? note(entry) : reply(entry);
```

A pane or reader typed for your entries (`new ConversationPane<Message>()`,
`new ConversationReader<Message>()`) takes sessions, renderers, context and
passage providers and reader actions of that type, and refuses others when the
code is type-checked. A plain pane accepts any session, so its callbacks must
work with any entry: a renderer that reads `Message` fields needs a pane typed
for `Message`. Discussions a reader opens through its providers have the same
entry type.

Build the principal from profiles you are allowed to show, not from the signed-in
user's token claims: the service has already decided which messages this reader
gets, and `principal` only labels them. Fields of the entity that the default
view does not show belong in `data`. The window reads one entity set, so files
held as a related collection are not read with it; give `attachments` from fields
of the message itself, or load them in your renderer.

## Open a discussion and retain drafts

Entries can supply `discussion` and/or `contexts: [{ id, label }]`. The host resolves
those links into another session configuration:

```ts
reader.contextProvider = (entry, sourceScope, signal) => ({
  scope: `${sourceScope}/${entry.discussion}`,
  title: 'Navigation discussion',
  adapter,
  maxEntries: 80,
});
```

The reader owns these context sessions, retains up to eight, and reuses the same
scope without replacing its draft. It keeps one focused discussion visible at a
time. Desktop can show main/context panes together; narrow layouts replace the
main pane. Return restores its reading anchor and source focus. Nested discussion
navigation uses the same surface and a bounded set of retained sessions.

The host integrates browser Back with `reader.returnToSource()` if desired; the
reader does not alter application history. Changing the root session or removing
the reader releases retained contexts. At the eight-context limit, return to or
reuse a retained discussion, or leave the workspace; the preview does not silently
evict drafts. Persistent reload restoration is not implemented.

Each session has its own `draft` signal. An optional `adapter.send` receives scope,
text, a `key` and an abort signal and returns a confirmed entry. The key stays the
same for every attempt to send one draft, so the adapter can make the write
idempotent; a different draft gets a new key, and so does a draft whose
earlier send was confirmed not applied. It coalesces concurrent
send calls, retains drafts on error, and preserves text edited while a send is in
flight. The adapter owns write safety/idempotency. No automatic retry or write
replay is introduced. Without `send`, the editor can retain text but sending is disabled.

Once `send` resolves, the message counts as sent: the draft clears and the key is
spent. If the entry it returned can't be shown, the session says the message was
sent and why it can't be shown, rather than reporting a failure that invites a
second send.

With `windowedConversation`, give `send` to the adapter options instead. It
writes the message and returns the row the service stored, and the adapter maps
that row with your `entry` function, so the sent message has the same order and
cursor as one read from the set:

```ts
const adapter = windowedConversation(ctx, {
  set: 'Messages', order: ['seq', 'id'], entry,
  replies: 'entry', // Reply answers one entry; leave it out if the service doesn't store which
  send: async ({ text, key, attachments, replyTo }) => createMessage({
    body: text, client_key: key,
    files: (attachments ?? []).map(file => file.reference), // the references your upload returned
    in_reply_to: replyTo,
  }), // returns the stored row
});
```

`send` receives what the session sends, without `scope`: `attachments` when the
draft has files and `replyTo` when it answers an entry. A retry after a failed
send carries the same `key`, `attachments` and `replyTo`.

### Review before sending

`review` on the session options checks every draft before it is sent, whichever
way the person sends it:

```ts
const session = new ConversationSession({ scope, title, adapter, review: async ({ text, signal }) => {
  const finding = await checkReply(text, { signal });
  if (!finding) return { action: 'send' };
  return { action: 'edit', message: finding.message, range: finding.range };
} });
```

While it runs, `session.sendState` is `reviewing`: the composer shows Reviewing…
and a Stop review action. `send` sends exactly the text that was reviewed. `edit`
keeps the draft, shows the message and selects `range` in the plain or Markdown
source editor (the rich editor takes focus). `cancel` keeps the draft and shows
its message or a default one. Changing the draft, Stop review, or closing the
session aborts the review's `signal`, and nothing is sent: an approval covers
only the text it saw. A review that throws sends nothing and shows its error.

[Try review before sending](../playground/conversation-review.html): approve,
ask for an edit or cancel, and stop a review while it runs.

## Incoming activity and deletions

Route confirmed incoming activity through the reader so focused and selected
messages are protected:

```ts
reader.receive('design', confirmedEntry);
session.remove(deletedEntryId); // confirmed deletion or access revocation
```

While following latest, the reader stays at the latest edge. While browsing, it
preserves the anchor and shows a new-activity action. If newer history is unloaded,
an isolated notification is not inserted across the gap; Latest loads a contiguous
window. A removed anchor falls back to a nearby loaded message with an explanation.
Loading and navigation do not mark anything read.

## Templates and passage discussions

`reader.entryRenderer` supplies the body of an entry using Aster's `View` type.
The wrapper continues to own identity, metadata, focus and measurement. The live
email example uses this to render long messages, attachments and expandable quotes;
source is [available here](../playground/conversations.js).

Passage discussion creation is off unless `reader.passageProvider` is supplied.
Select text in a plain-text body and right-click for **Copy** and **Discuss
passage…**. `Shift+F10` or the keyboard context-menu key opens the same menu for
the current selection. A selection-only **Selection actions** control exposes it
for touch and keyboard use without adding an action under every message.
Unselected content, custom rich content and editors retain their browser menu;
native copy shortcuts remain available. Clipboard failure leaves the selected
text available to those shortcuts. This is Aster's context menu; it does not add
items to the browser or operating system's native selection menu.

The provider receives the source scope/entry,
exact quotation and UTF-16 start/end offsets into `entry.text`, plus cancellation.
It owns the review dialog, title, audience and actual creation command, returning
session options or `undefined` on cancellation. The live example demonstrates this
contract, an attributed quote and a backlink on the unchanged source.

The default reader cannot map arbitrary custom rich-text templates to canonical
text. Passage selection is therefore disabled for custom renderers in this slice.
Durable anchors, source revisions, inherited audiences and authorization remain
host/server responsibilities; UI labels do not enforce visibility. Plain-text
offsets are not a persistence format for edited rich content.

## Read an entire discussion in an overlay

The expand action in each conversation header opens a full-window native modal
with a comfortable reading column. It uses the same session, history adapter and
entry template, with no duplicate data fetch simply to open it. The focused reader
is reading-only: the inline reply draft stays in its original composer. History
can still be loaded in either direction, and normal text selection/copy works.
The overlay fills its document's viewport; an iframe host needs explicit parent
integration to present it outside that iframe.

Escape or Close returns focus to the opener and restores the inline reading
location. The overlay remembers its own location when reopened. If its bounded
history window has evicted the inline anchor, returning loads around that anchor
(or latest when the source was following latest) before restoring it. Server
unavailability is reported through the original history feedback.

```ts
reader.showReader();             // active discussion, or the main conversation
reader.showReader('design');     // a root or retained scope
reader.closeReader();
reader.focusModeEnabled = false; // remove the expand actions
```

Supply existing guarded commands to customize the toolbar. Commands are borrowed;
cache them per session and dispose them with the application owner, rather than
constructing them each time the provider is called:

```ts
import { Command } from '@getaster/data';

const actions = new Map<string, readonly Command[]>();
reader.readerActions = session => {
  if (!actions.has(session.scope)) actions.set(session.scope, [
    new Command({
      label: 'Copy loaded messages',
      run: () => navigator.clipboard.writeText(
        session.entries.peek().map(entry => `${entry.author}\n${entry.text}`).join('\n\n')
      ),
    }),
  ]);
  return actions.get(session.scope)!;
};
```

The live example also offers Download loaded messages. These actions explicitly
operate on the current loaded window; exporting all server history would require
a separate application command. The toolbar uses the shared CommandBar for guarded,
busy and error state. Resolve, bookmark, print or domain-specific actions can use
the same hook without becoming conversation-reader features.

## Composition and accessibility

Register the preview explicitly; it is not part of the stable built-in catalog:

```ts
registry.component('Conversation', compositeElement(ConversationReader));
```

Its static property contract provides validation/editor metadata for `session`,
`contextProvider`, `passageProvider`, `entryRenderer`, `autoLoadHistory`,
`focusModeEnabled`, `composer`, `chrome`, `selfId`, `attachmentPreview`, `toaster` and `readerActions` through
the existing JS/YAML composition registry. Bind live sessions/providers from
registered code; YAML does not serialize functions or services.

History is a semantic ordered list in a labelled scroll region. Visible buttons
provide earlier/newer loading, previous/next-message navigation and Latest.
`Alt+ArrowUp/Down` moves between messages and `Alt+End` goes to the latest, outside editors. Focused content remains
mounted; historical pages are not announced as incoming messages. Status/error
presentation uses Aster's shared progress timing. Reduced motion uses immediate
scroll correction, and forced colors retain message/note boundaries.

Chrome CDP mobile emulation, cross-engine tests and native Safari automation form
the automated review. Physical touch selection, an actual phone keyboard and
manual screen-reader reading remain separate checks; short-viewport simulation
does not prove those native behaviours.


Message actions use the same compact floating controls as the grid rows.
Hover over a message or tab to its controls to copy its text or focus the
conversation's reply box. Reply preserves the current draft; it does not create
an implicit quoted reply. On touch screens, these controls stay visible with
44px targets. Discussion links remain visible below their source messages.
The focused reader provides Copy without a reply action.
## Configure the reply composer

`reader.composer` accepts an options object. Omit it for the existing plain
composer or set it to `false` to hide reply actions on this reader.

```ts
reader.composer = {
  richText: true,
  formats: ["bold", "italic", "bulletList", "codeBlock"],
  focus: true,
};
```

`richText` enables the Wordgard toolbar and the Markdown switch only for a
session created with `draftFormat: "markdown"`. Include
`@getaster/elements-preview/styles/rich-text.css` for the editor. Omit
`formats` to use all supported formatting options. Set `focus: true` to let
people open a larger composer for the same draft. The reading view remains
available independently. Control or Command plus Enter sends the reply.
Use `sendLabel` to name a different action, such as “Add internal note”.
The inline and focused composer both use that label.

Set `secondaryAction` to an Aster `Command` to show a button immediately before
Send in both composers. It runs the command without submitting the draft and
is disabled while the message is sending. For example, an app can use it to
switch between public replies and internal notes. The app owns the drafts
and their visibility.

One session has one draft, one list of files, its held replies and one send
key. If a single session serves both audiences and the adapter reads the
current mode when it sends, the two share all of that, and a reply held with
Undo send has no audience of its own: switching to Internal note before it
leaves can publish it as a note. Create one session per audience instead, each
with a fixed `kind` captured when its adapter is built, and let the switch
change which session the pane shows. Drafts, files, held replies and keys then
stay with their audience, and the sessions share the one history by reading the
same entries and passing new ones to each other's `follow` sink.

```js
const sessions = { reply: audience('ticket-reply', 'message'), note: audience('ticket-note', 'note') };
// audience(scope, kind) builds a ConversationSession whose adapter's send stores `kind`.
const toNote = new Command({ label: 'Write a note', run: () => { pane.session = sessions.note; } });
```

[Try replies and internal notes as two sessions](../playground/conversation-audiences.html).

Set `draftLabel` to name the editor for the active
draft and `tone: "caution"` to tint the composer. Changing the draft label
starts a fresh undo history in the editor.

The empty editor shows four lines of reply text, in the reading size of the
density, and grows with the draft up to ten. Set `lines` to a whole number
from 2 to 8 for a different resting height. Where the window is short it rests
at three lines at most and grows to six. While an on-screen keyboard is up it
rests at two and grows to four, so the conversation stays in view. Source and
rich text modes have the same size, so switching keeps the draft where it was.

A Markdown session gives its adapter `format: "markdown"` when sending.
The adapter must store and return that format with the confirmed entry.
Entries without the format render as plain text. A draft that uses Markdown
outside the configured rich editor stays in source mode. Changing modes
without editing leaves the draft text as written.

The mode switch remembers the choice in the reader's preferences, or in a
pane's own when the pane is used without a reader, which are
this site's and browser profile's local storage unless the app supplies
another store. The inline and focused composer share that preference.
A draft that requires source mode leaves the saved choice intact.

The same settings work in a registered YAML composition:

```yaml
type: ConversationReader
props:
  session: { bind: model.conversation }
  composer:
    richText: true
    formats: [bold, italic, bulletList, codeBlock]
    focus: true
```

If the app supplies a command or changes modes, bind `composer` to the
model's composer options signal instead of writing the options inline.
`awaiting` takes the entry id or `{ entryId, excerpt, label }` in the same way.

[Try the configurable composer](../playground/conversation-composer.html). Its
upload reports the bytes its store has taken, and a file with "fail" in its name
fails once, so Retry can be tried.
