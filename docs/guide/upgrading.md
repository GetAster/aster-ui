# Upgrading

Each section lists what a release line changed for code written against the one before, with the migration. Only changes that need action are here; [the release notes](https://github.com/GetAster/aster-ui/blob/main/CHANGELOG.md) cover everything else.

## From 0.5 to 0.8

### Conversations (`@getaster/elements-preview`)

- **`send` requests carry a `key`.**
  - *Before:* an adapter's `send` received `scope`, `text` and `signal`.
  - *Now:* it also receives `key`, the same string for every attempt to send one draft, so a retry after a lost answer is the same write. `windowedConversation`'s `send` option receives it too.
  - *Migrate:* store the key with the message and, when the service has already stored a message under it, return that one instead of writing again. A `send` that ignores `key` still compiles but can store a retry twice.
- **`open` may be asked for `"earliest"`.**
  - *Before:* `open({ at })` was `"latest"` or an entry to centre on.
  - *Now:* `at` can also be `"earliest"`, for the first page of history.
  - *Migrate:* handle `"earliest"` in an adapter's `open` (a `switch` over the three forms of `at`). `windowedConversation` already does.

### Data (`@getaster/data`)

- **`ctx.collection(computed(...))` no longer infers its query.**
  - *Before:* a `computed` passed to `ctx.collection` took its query type from the callback's return value.
  - *Now:* `ctx.collection` takes a `ReadonlySignal<Query>`, so the callback's object literal is no longer used to work out the query. Its literal values, such as `op: "eq"`, widen to `string` and the call fails to compile.
  - *Migrate:* name the type: `ctx.collection(computed<Query>(() => ({ set: "Projects", filter })))`, with `Query` imported from `@getaster/data`. Nothing changes at run time.
- **Typed filter values (0.8, TypeScript only).**
  - *Before:* any value was accepted for any field, so `value: 1234.56` on a Decimal field compiled and could already be rounded.
  - *Now:* in a typed context a `filter` value has its field's type. An Int64 or Decimal value is the exact string from its source, a field with allowed values takes one of them, and `contains`, `startswith` and `endswith` take only text fields.
  - *Migrate:* pass Int64 and Decimal values as strings (`value: "1234.56"`) and apply text operators to text fields only.
- **`ODataSource.update` never sends an update without a version (0.7).**
  - *Before:* an update for a record the client held no ETag for was sent with no precondition, so a service that treats PATCH as an upsert could recreate a record someone else had deleted.
  - *Now:* if the entity set declares `Core.OptimisticConcurrency`, nothing is sent and the call fails with a 428 `ODataError` coded `VersionRequired`. If the annotation is present but unreadable, it fails with status 0 and the code `AmbiguousConcurrency`. Otherwise the client sends `If-Match: *`, so a deleted record is answered 404 or 412 and never created.
  - *Migrate:* read the record before updating it so the client holds its ETag, or pass `ifMatch`. Handle `VersionRequired` by reloading the record.
- **Tracked-query removals can carry an `id` instead of a `key` (0.7).** A delta entry whose `@id` is not a key predicate is reported as `{ kind: "remove", id }` with no `key`. Code that reads `change.key` on every removal must also handle `change.id`.
- **Nested collections in a deep update say whether their child is new or existing (0.7).**
  - *Before:* an entry's `nested` collections were always sent as plain arrays. Under a child that already exists, a plain array is the full set of its members, so a service could delete every member the array left out.
  - *Now:* an entry with `nested` takes `mode`. `"existing"` sends each nested collection as `<navigation>@delta`; `"new"` sends it as the new child's initial set. Without `mode`, an entry whose values hold no key property and no annotation is treated as new. An entry with a key property or any annotation and a nested navigation throws before anything is sent, as does any other `mode` value.
  - *Migrate:* add `mode: "existing"` to entries for children that exist and `mode: "new"` to new children whose key you assign. Edit models are unaffected.

### Elements (`@getaster/elements`)

- **Dialogs ask before closing over unsaved edits (0.8, `Dialog.unsaved`).**
  - *Before:* closing a dialog, sheet or window discarded edits in its form.
  - *Now:* the default `"ask"` offers Keep editing and Discard changes in place when an `aster-form` in the dialog has unsaved edits.
  - *Migrate:* set `unsaved = "allow"` on a dialog that should close without asking, or give it a `beforeClose`.

## 0.8.x patch

### Data (`@getaster/data`)

- **`DataContext.create` refuses names it doesn't recognise, before anything is sent.**
  - *Before:* a flat create ignored or sent keys that weren't properties of the entity type, such as the annotations on a row read from the service.
  - *Now:* every key in `values` must be a field of the entity type or an owned navigation (whose children are created with it in one deep insert), or the call throws a `TypeError` before any request: `<Type> has no field or owned navigation "<name>"`, for example `Ticket has no field or owned navigation "@odata.etag"`. This covers `@odata.*` and other annotation keys, instance annotations such as `Name@odata.type`, and navigations that aren't owned. The same check runs on each owned child, and a collection navigation must hold an array (`<Type>.<name> takes an array of <Child> records`) and a single one an object (`<Type>.<name> takes one <Child> record`). Computed fields and values equal to the field's default are still left out silently. `EditModel` creates from its field values and is unaffected.
  - *Migrate:* build the values from the type's fields. The usual trap is a row read from the service and passed back with its annotations, for example to copy a record. Drop keys that contain `@` and navigations that aren't owned:

    ```ts
    const values = Object.fromEntries(Object.entries(row).filter(([key]) => !key.includes("@")));
    await ctx.create("Tickets", values);
    ```

    The data package exports no helper for this (`creatable` and `creatableWithChildren` apply the field rules, not a key filter), so filter as shown. Owned children copied from a row need the same filter on each of their rows.
- **`WriteOutcome.applied` can be `"partial"`.**
  - *Before:* `applied` was `"yes"`, `"no"` or `"unknown"`.
  - *Now:* when the service says it kept some of a write, `applied` is `"partial"`, and `retry` is `"no"`. A `switch` over `applied` that must be exhaustive no longer compiles.
  - *Migrate:* add a `"partial"` case. Treat it like `"unknown"`, except that sending the same write again could repeat the part that was kept: reconcile what was kept, or offer Check status, rather than Try again.
- **An edit model does not send a create again while its outcome is unknown.**
  - *Before:* after a create whose response was lost, `EditModel.save()` could send the create again and make a second record.
  - *Now:* while `EditModel.unresolvedCreate` holds the create, `save()` sends nothing and sets `formError`. Editing stays available and every change is kept. A well-formed `ValidationFailed` refusal that states no outcome does not set it.
  - *Migrate:* look the record up by a reference your application assigned before saving. If it exists, call `edit.resolve(pending.attempt, { key })`; if the service confirms it was not created, call `edit.resolve(pending.attempt, "not-applied")`. A lookup that finds nothing is not that confirmation. The guard is held in memory, so check after rebuilding the form from a reload.

### Elements preview (`@getaster/elements-preview`)

- **A conversation send that may have been stored blocks further sends until it is resolved.**
  - *Before:* after any failed `adapter.send` the draft stayed and the person could send it again, or send something else, at once. The composer ran the error and "Your draft is retained." together with no punctuation.
  - *Now:* when the failure leaves it unknown whether the message was stored (a timeout, a dropped connection, any error the data client can't read as "not applied") or only partly applied, the session guards itself: `send()` and `sendNow()` are refused, with no adapter call, until a check finds the entry, the service confirms it wasn't sent, or the person chooses **I found it** or **Set it aside**. A failure that is plainly not applied, such as a request that was never sent, behaves as before. The composer words each outcome, and `session.sendOutcome` and `session.sendGuard` expose it.
  - *Migrate:* existing adapters keep working unchanged and see the guard after an unknown outcome; the person is never stuck, since both manual choices are always offered. Add `checkSend({ key, scope, signal })` to look a send up by its key and the guard usually clears by itself, without the person doing anything. Make `send` idempotent on `key`. Return `"not-sent"` from `checkSend` only for a confirmed non-application, such as a not-applied refusal of that request or a durable cancellation; a lookup that finds nothing is `undefined`. After `"not-sent"` the next deliberate send uses a fresh key. A send the person sets aside is listed with **Check again** (`session.setAside`, `session.checkSetAside(id)`), which asks `checkSend` by that attempt's key and sends nothing. Code that retried after a failure by calling `send()` again must wait for the guard to clear first; tests that throw a bare `Error` to stand for "refused" should throw a not-applied error instead, such as `new NetworkError("unreachable", message, undefined, false)`. See [When a send fails or may have been sent](conversation-preview.md#when-a-send-fails-or-may-have-been-sent).
  - The guard is held in memory: a full browser reload loses it.
- **Custom conversation entries are drawn inside `div.ac-rendered`.**
  - *Before:* the pane placed what `entryRenderer` returned directly in the entry, so a rule could reach it through the pane's structure.
  - *Now:* the output sits in a wrapper with no box of its own (`display: contents`), except around an `.ac-email` card, where the wrapper caps the card at the text measure. The card's outer width is unchanged (78ch by default), unless the application resets `box-sizing` on every element; see below. A selector such as `.ac-entry > .ticket-email` no longer matches.
  - *Migrate:* give the root your renderer returns a class you own, and style it by that class alone:

    ```css
    /* Before: depends on where the pane puts your output */
    .ac-entry > .ticket-email { border-inline-start: 3px solid var(--aster-rule); }

    /* Now: depends only on your own markup */
    .ticket-email { border-inline-start: 3px solid var(--aster-rule); }
    ```

    ```ts
    pane.entryRenderer = (entry: Message) => html`<div class="ticket-email">${entry.text}</div>`;
    ```

  - An unlayered `* { box-sizing: border-box }` overrides the wrapper's own sizing and makes an email card 2ch narrower. Keep the width with `.ac-rendered { box-sizing: content-box; }` in the application's stylesheet.

- **A custom entry's view is kept until something it depends on changes.**
  - *Before:* the renderer ran again on every update of the pane, such as the reader scrolling or focusing a link, so a focused control inside a custom entry could lose focus.
  - *Now:* the pane keeps the view until the entry object is replaced, the `entryRenderer` is replaced, or a signal the renderer reads changes. An unrelated update does not run the renderer again.
  - *Migrate:* update a message by giving the pane a new entry object with the same `id`, never by changing the old one. Read state the view depends on, such as the viewer or their permissions, from a signal, or assign a new `entryRenderer` when it changes, which refreshes every entry:

    ```ts
    import { html } from 'lit-html';
    import { signal } from '@preact/signals-core';

    // Mutating the entry leaves the old view on screen:
    entry.text = 'Edited text';

    // Replace it. Only this entry's view refreshes:
    sink.apply({ upserted: [{ ...entry, text: 'Edited text' }] });
    // or, from the page, through the reader:
    reader.receive('design', { ...entry, text: 'Edited text' });

    // State the view reads belongs in a signal:
    const canEdit = signal(false);
    pane.entryRenderer = (entry: Message) => html`<div class="ticket-email">${entry.text}${canEdit.value ? editButton(entry) : ''}</div>`;
    canEdit.value = true; // the views refresh
    ```

### Tooling (`@getaster/elements`)

- **`aster-lint` exits 2 when it checks nothing.**
  - *Before:* a scan that found no supported file printed "0 files checked" and exited 0, and a file of an unsupported type named on the command line was skipped silently.
  - *Now:* when no supported file is found, it names the paths and the supported file endings on standard error and exits 2. When you name a file of a type it does not read, it lists that file and exits 2, also when other paths were checked and had findings. `.astro` files are now scanned. An Astro file whose markup the scanner cannot follow is an `astro-incomplete` finding, which exits 1 and cannot be silenced with `aster-allow`.
  - *Migrate:* point the command at the directories that hold the application's sources, and keep unsupported files out of the argument list, for example `bunx aster-lint src` instead of a glob that matches no source. Fix new `.astro` findings, or move expressions the scanner cannot follow into the frontmatter. There is no option to accept an empty scan.
