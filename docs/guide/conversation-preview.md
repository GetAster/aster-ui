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

- **Images** (PNG, JPEG, GIF, WebP, AVIF) fit the sheet, with an Actual size
  toggle that opens on the middle of the image. SVG downloads, since it can
  carry script.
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
  Previous, Next and a page or slide list. A workbook shows a read-only table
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

The preview checks the first bytes against the claimed type before showing
anything. A file typed `image/png` that is really HTML fails to preview and
never renders. Text is only ever inserted as text. Failure text from the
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
Without a loader, files of that kind keep Download only, with "No preview for
this type" beside them, and `@getaster/elements-preview` has no dependency on
Aster Office. Leave out a format to keep it download-only. To accept these
files in the composer, add `.docx`, `.xlsx` and `.pptx` to `files.accept`.

The same rules apply as for other kinds. The file is checked as an Office
package before the engine loads, a file over `maxBytes.office` is not fetched,
and closing the sheet or moving to another file stops the download or the
opening and closes the file. A workbook's table shows what fits in a preview and
says when there is more, or when charts are left out. A document that needs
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

Each file uploads as soon as it is added. `progress` takes a fraction from 0 to
1. A file is refused before uploading, with a reason the person can read, when
its type isn't in `accept` (MIME types, `type/*` or extensions), it is larger
than `maxSize`, the draft already holds `maxFiles`, or your `check(file, files)`
returns a message. Uploading files can be cancelled, failed ones retried, and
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
pane.toaster = document.querySelector('aster-toaster');   // or reader.toaster
```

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
idempotent; a different draft gets a new key. It coalesces concurrent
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
  send: async ({ text, key }) => createMessage({ body: text, client_key: key }), // returns the stored row
});
```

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
`focusModeEnabled`, `composer`, `attachmentPreview` and `readerActions` through
the existing JS/YAML composition registry. Bind live sessions/providers from
registered code; YAML does not serialize functions or services.

History is a semantic ordered list in a labelled scroll region. Visible buttons
provide earlier/newer loading, previous/next-message navigation and Latest.
`Alt+ArrowUp/Down` moves between messages outside editors. Focused content remains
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
and their visibility. Set `draftLabel` to name the editor for the active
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

[Try the configurable composer](../playground/conversation-composer.html).
