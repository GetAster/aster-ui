# The data core

`@getaster/data` is the part of Aster UI that talks to an OData 4.01 service
and keeps what the client has read consistent. It has no DOM and no
components: elements such as the grid and the form are views over it. This
page covers the context, the transport, the store and the errors. Queries
and filters are in [[group:criteria]], the field model in [[group:schema]],
collections, groups, selections and trees in [[group:collections]], and the
in-process test service in [[group:mock]].

## The pieces

| Piece | What it does |
|---|---|
| [[type:Transport]] | One function: an [[object:ODataRequest]] in, an [[object:ODataResponse]] out. [[staticMethod:fetchTransport]] uses `fetch`; the mock service's transport calls its engine in process. |
| [[class:ODataSource]] | Speaks OData over a transport: reads `$metadata`, queries, aggregates, and single-record reads and writes. Every non-2xx answer becomes an [[class:ODataError]]. |
| [[class:RecordStore]] | The client's only copy of each record, by entity set and key, with its ETag. Each record has its own signal. |
| [[class:Collection]] | A query and the positions of its results. It holds keys, not records, and reads the records from the store. |
| [[class:DataContext]] | The entry point. It owns the source and the store, makes collections and groups, and performs every write, so that every collection hears about it. |
| [[class:TrackedQuery]] | A read-only query kept current with the service's delta protocol, in rows of its own. |

All state is held in [Preact signals](https://github.com/preactjs/signals)
(`@preact/signals-core`). A view that reads a signal inside `effect` or
`computed` follows it; reading `.peek()` doesn't.

## One store, many collections

A record is stored once, under `(set, keyText(key))`. Two collections that
both contain project 3 hold the same key, and both read the same record
signal, so an edit shows in both without either refetching. Keys are
[[type:KeyText]] strings: the key values in key order as JSON, `'[3]'` for a
single integer key. Build them with [[staticMethod:keyText]] rather than by
hand.

Every change to the store is a [[object:StoreChange]] with the record before
and after and an [[type:Origin]]: `fetch` (a read), `save` (a write through
the context) or `external` (someone else's change, which the app reports by
calling [[method:DataContext.reload]] with origin `"external"`). The context
passes each change to every live collection, which then does one of three
things:

- The record leaves the collection if it was there and no longer matches the
  filter.
- The record moves or joins at its sort position, if the loaded rows on
  either side prove where that is.
- Otherwise the collection marks itself [[attr:Collection.stale]] and
  refetches the pages it shows. Changes that arrive together share one
  refresh.

A collection ignores the records it fetched itself, since the server put them
where they are. Placement uses the same filter and sort semantics as the
server ([[staticMethod:matches]], [[staticMethod:sortComparator]]), which a
differential test checks against aster-odata's engine.

Writes are pessimistic: the store changes only after the server accepts the
write, and the answer, with its new ETag, is what's stored. There is no
optimistic update and no rollback to manage. A PATCH is sent asking for the
representation; if the service answers 204 or sends no entity, the client reads
the record once to get its saved state and ETag. The write itself is never
sent again. When a deep update deletes a child record, DataContext removes it
from the shared store and collections after the service accepts the update.
Unlinking a record leaves it in the store. A create answered without an entity (204, or 201 with no body) is
read from the `Location` or `OData-EntityId` the service names.

### Call a bound action

Use [[method:DataContext.action]] for a collection-bound or entity-bound action that the
service declares in `$metadata`. For example, a knowledge base can expose ranked
search as an action on its article collection.

```ts
const result = await ctx.action("KbArticle", "search", {
  q: "webcam is not detected",
  maxResults: 20,
}, { signal });
```

The context resolves the action from the entity set's type and its base types,
then uses its existing transport. Supply the namespace or alias with the action
name if several actions match the short name.
Parameters are JSON values. Send exact Int64 and Decimal values as strings.

The result is the OData JSON object, including its annotations, or `undefined`
for HTTP 204. Int64 and Decimal come back as strings. Entity results can include
`@AsterData.Hidden`, with the hidden fields set to `null`. HTTP errors use
`ODataError`. An authentication wrapper applies its
existing recovery and replay policy to the POST. Aborting the request stops the
client from waiting for the response. The server may already have applied the
action. When an action changes records, reload the affected records or refresh
their collections as needed.

## What the client sends and reads

| On the wire | What the data core does with it |
|---|---|
| `Accept: application/json;odata.metadata=minimal;IEEE754Compatible=true` | Sent on every request, so Int64 and Decimal values arrive as exact strings |
| `OData-MaxVersion: 4.01` | Sent on every request; a request with a body also sends `OData-Version` (`4.0`, or `4.01` for a deep update) |
| `$metadata` in CSDL JSON | Read once by [[classMethod:ODataSource.connect]] and parsed by [[staticMethod:parseCsdl]] |
| `$filter`, `$orderby`, `$select`, `$expand`, `$skip`, `$top`, `$count=true` | Built from a [[object:Query]]; `$orderby` always ends with the key properties |
| `@odata.count`, `@odata.nextLink` (or `@count`, `@nextLink`) | The total for a collection; next links are followed until the requested `$top` is reached |
| `@odata.etag` (or `@etag`), or the `ETag` header | Kept with the record and sent back as `If-Match` on update and delete |
| `@AsterData.CountEstimated` | Marks the count as an estimate ([[attr:Page.estimated]], [[attr:Collection.estimated]]) |
| `Prefer: aster.count=exact` | Sent when a collection asks for an exact count ([[attr:CollectionOptions.exactCount]]) |
| `@AsterData.Hidden` on a record | The fields the server hides from this caller on this record ([[attr:StoredRecord.hidden]]) |
| `Prefer: return=representation` | Sent on create and update, so the answer is the stored record |
| `<navigation>@delta` | A deep update of owned child collections, in the same PATCH; never sent to a service whose `Core.ODataVersions` lists only versions before 4.01 |
| `error` object with `details` | Read into [[class:ODataError]] and its [[object:ErrorDetail]] list |
| `@odata.editLink` (or `@editLink`) | Kept with the record ([[attr:StoredRecord.editLink]]); writes go there |
| `#Namespace.Operation` members of an entity | Operation advertisements, not properties: left out of the record, so never sent in a write |
| 202 Accepted | The client never asks for asynchronous processing, so the answer is no result: an [[class:ODataError]] with status 202 and code `Accepted`. Nothing is stored; whether the work takes effect is unknown |
| A 2xx body that is cut off or is not one JSON object | An [[class:ODataError]] with code `InvalidResponse` and the response's status; nothing is stored, and an edit that was being saved stays as typed |

The `AsterData` terms are aster-odata's vocabulary (`Aster.Data.V1`). A
server that doesn't send them works too: counts are then taken as exact and no
field is hidden.

## A worked example

```ts
import { DataContext, ODataError, fetchTransport, keyText } from "@getaster/data";

const ctx = await DataContext.connect(fetchTransport("https://example.com/odata"));

// A live list of active projects, newest first. Nothing loads until asked.
const active = ctx.collection({
  set: "Projects",
  filter: { op: "eq", field: "state", value: "active" },
  orderBy: [{ field: "updatedAt", descending: true }],
});
await active.ensure(0, 50);
active.count.value;          // the server's total
active.items.value[0]?.name; // the first project, read from the store

// A write through the context reaches every collection.
try {
  const saved = await ctx.update("Projects", keyText([1]), { state: "paused" });
  // Project 1 has left `active`; a loaded "paused" list has gained it.
  await ctx.undo(saved);     // pinned to the version this save produced
} catch (e) {
  if (e instanceof ODataError && e.isConflict) {
    // Someone changed project 1 first. The store already holds their version.
  } else throw e;
}

ctx.release(active);         // stop syncing it
```

## Limits

- There is no change feed. Writes made through this context reach every
  collection; another user's writes reach the store only when the app reads
  the record again ([[method:DataContext.reload]] with origin `"external"`)
  or refreshes. The demo does this from the mock's
  [[method:MockService.onChange]].
- A collection that has loaded only part of its results doesn't react to a
  change to a record outside its loaded rows, unless the change moves the
  record into the loaded range. Its count can then differ from the server's
  until the next [[method:Collection.refresh]].
- Writes are one record per request, apart from a deep update of the
  collections a record owns. The client sends no `$batch`.
- The client doesn't `$expand` navigations. Related records are read with
  their own queries or [[method:DataContext.lookup]].
- Only OData 4.01 JSON is read. Atom, CSDL XML and `odata.metadata=full`
  aren't. Control information is read in both spellings, `@odata.etag` or
  `@etag`, `@odata.count` or `@count`, `@odata.nextLink` or `@nextLink`.

## The aster-model command

`@getaster/data` installs one command-line tool, `aster-model`, for Bun or
Node. It reads a service's `$metadata` and works on a file in your project;
it adds nothing to the code that runs in the page.

```sh
aster-model pull <url> [--out src/metadata.json] [--header "Name: value"]…
                       [--watch] [--interval 2000] [--force]
```

`pull` fetches `<url>/$metadata` (a query string on `<url>` is kept as one)
with `Accept: application/json` and saves it
as the JSON that [[staticMethod:createMockService]] and
[[staticMethod:parseCsdl]] read. It is the replacement for exporting the
metadata by hand. The file is written as received, indented by two spaces:
members keep the order the service sent, because the order of a type's
properties is the order grids and forms show them, and numbers keep their exact
text, so an Int64 or Decimal default is never rounded. Pulling the same model twice leaves the file untouched, so a
diff shows only real model changes.

| Flag | Meaning |
|---|---|
| `--out <file>` | Where to write. Default `src/metadata.json`; folders are created. |
| `--header "Name: value"` | A request header, such as `Authorization`. Repeat it for more. |
| `--watch` | Keep running and poll; rewrite the file only when the metadata changed. Polls send `If-None-Match` when the service gives an ETag. |
| `--interval <ms>` | Poll period for `--watch`. Default 2000. |
| `--force` | On a failed first request, report it and exit 0 instead of 1. |

A request that fails, a non-2xx answer, or a body that is not CSDL JSON metadata
never touches the existing file: the tool prints the status and the start of
the body, keeps the file, and exits 1 (or 0 with `--force`, so a dev start can
carry on offline). Under `--watch` a failed poll is reported once and polling
continues. A usage error exits 2.

### aster-model types

```sh
aster-model types <metadata.json | url> [--out src/aster-model.d.ts] [--header "Name: value"]…
```

`types` reads a metadata file, or fetches a service URL as `pull` does, and
writes TypeScript declarations for it. It uses the same parser as the data
core, so the types describe what a [[class:DataContext]] holds. The output is
sorted and depends only on the metadata, and the file is not rewritten when it
would not change.

- One exported interface per entity type, with the type's and each property's
  `Core.Description` (and `Core.LongDescription`) as TSDoc and the key in the
  type's comment. Names that are reserved words or not identifiers are escaped;
  two namespaces that share a type name are qualified.
- Values follow the [[group:schema]] table: String, Guid, Date, TimeOfDay,
  DateTimeOffset, Duration and Binary are `string`; Boolean is `boolean`; Byte,
  SByte, Int16, Int32, Single and Double are `number`; Int64 and Decimal are
  `string` (exact decimal text, never `number`).
- A nullable property is `T | null`. A property that is `Core.Computed` or
  `Core.Immutable` is `readonly`.
- `Validation.AllowedValues` becomes a union of literals, such as
  `"active" | "paused"`.
- Navigations are optional properties typed by the target, an array for a
  collection and `T | null` otherwise: they are present only when a response
  expanded them.
- An `AsterEntitySets` augmentation maps each entity set name to its
  interface, which is what types [[method:DataContext.collection]].

Include the generated file in your `tsconfig.json`; the template's `src` folder
already is. Its `bun run types` script runs `types` over `src/metadata.json`,
and its dev server runs `pull --watch` and `types` when `ASTER_ODATA_URL` is
set (headers in `ASTER_ODATA_HEADERS`, one `Name: value` per line).

## class:DataContext

Construct one with [[classMethod:DataContext.connect]], or with
`new DataContext(source, { now, dayZone, reachabilitySource })` when you already have an
[[class:ODataSource]]. Use one context per service and user: it is the
single place that knows every live collection, so writes made around it (for
example straight through [[class:ODataSource]]) won't reach the views.

```ts
import { DataContext, keyText } from "@getaster/data";
import { createMockService } from "@getaster/mock";

const mock = await createMockService({ metadata, data });
const ctx = await DataContext.connect(mock.transport, { now: () => Date.parse("2026-10-15T09:00:00Z") });

const people = ctx.collection({ set: "People", orderBy: [{ field: "name" }] });
await people.loadAll();
const saved = await ctx.update("People", keyText([4]), { email: "ada@example.com" });
```

## attr:DataContext.source

The [[class:ODataSource]] the context reads and writes through. Plain, read
only. Use it for requests the context doesn't offer, such as an aggregate
over a set ([[method:ODataSource.aggregate]]); writes made through it
directly bypass the store and every collection.

## attr:DataContext.store

The context's [[class:RecordStore]]. Plain, read only. Read records from it
by key, or subscribe to its changes; write through the context's methods
instead of `store.put`, so the server sees the change first.

```ts
const project = ctx.store.record("Projects", keyText([1]));   // a signal
effect(() => console.log(project.value?.entity.name));
```

## attr:DataContext.now

A plain function returning epoch milliseconds, `Date.now` unless
`connect` or the constructor was given `now`. Every collection and
[[class:Groups]] the context makes resolves [[object:RelativeDate]]s in its
filter against it: a collection once per query, refresh or reload, a group or
summary at each request. A frozen clock makes "today" stable in tests and demos.

## attr:DataContext.dayZone

Where [[object:RelativeDate]]s count days: `"UTC"` unless `connect` or the
constructor was given `dayZone`, an IANA time zone such as
`"America/Los_Angeles"`. Plain string, fixed for the context. An unknown zone
throws a `RangeError` when the context is made.

The day zone is the application's business day, chosen once. It is separate
from the display time zone ([[object:RegionalFormats]]), which formats values
and never changes a query, so a user who changes their display settings sees
the same records. It also doesn't follow the device: a viewer who travels keeps
the application's day. An application that wants each viewer's own day passes
`Intl.DateTimeFormat().resolvedOptions().timeZone` when it makes the context.

A saved filter stores `{ relative: "today" }`, not a date, so it resolves in the
day zone of the application that opens it.

The date picker's "today" follows the same zone in a scope with a context.

## attr:DataContext.dayChanged

Today in [[attr:DataContext.dayZone]] as `YYYY-MM-DD`, as a read-only signal.
It changes at each day start in the zone, within a minute of it; a page that was
asleep or throttled catches up when its timers run again. Page rules and the
date picker read it, so they move on at midnight. An open collection keeps the
day it resolved until it is refreshed; to move a view on at midnight, refresh
it when this changes:

```ts
effect(() => { ctx.dayChanged.value; void tasks.refresh(); });
```

## classMethod:DataContext.connect

Reads `$metadata` through the transport and returns a context over it.

- `transport`: how to reach the service ([[type:Transport]]).
- `options.now`: the clock for relative dates; `Date.now` by default.
- `options.dayZone`: where relative dates count days
  ([[attr:DataContext.dayZone]]); `"UTC"` by default.
- `options.reachabilitySource`: network events from the host, for
  [[attr:DataContext.reachability]].
- `options.serviceRoot`, `options.continuation`: where the service's own links
  may lead ([[object:ODataSourceOptions]]).

Resolves to the new context, whose [[attr:DataContext.reachability]] is
`"reachable"`. Rejects with a [[class:NetworkError]] when the transport gets no
response, with an [[class:ODataError]] when `$metadata` doesn't answer 200, and with a [[class:SchemaError]] when the
document isn't CSDL JSON the parser can read; an XML document is reported
as unsupported. One request is sent.

```ts
const ctx = await DataContext.connect(fetchTransport("https://example.com/odata"));
ctx.schema.set("Projects").type.key;   // ["id"]
```

## attr:DataContext.reachability

A `ReadonlySignal<"reachable" | "unreachable" | "unknown">` for whether the
service answers. It starts `"unknown"` on a new context. Every request the
context makes updates it: a [[class:NetworkError]] sets `"unreachable"`, and
any HTTP response sets `"reachable"`, including 4xx and 5xx responses and
authentication errors, because the service did answer. An aborted request
changes nothing. An effect on the signal that throws is reported through
`reportError` and does not change the request's result.

Give the context a `reachabilitySource` to follow the browser's connectivity
events without the data core touching the DOM. It is an object with
`subscribe(listener)`, where `listener` receives `"online"` or `"offline"` and
`subscribe` returns the unsubscribe function. `"offline"` sets `"unreachable"`.
`"online"` sets `"unknown"` until the next request answers.
[[method:DataContext.dispose]] unsubscribes from the source and stops
observing requests.

```ts
const network = {
  subscribe(listener: (state: "online" | "offline") => void) {
    const online = () => listener("online");
    const offline = () => listener("offline");
    addEventListener("online", online);
    addEventListener("offline", offline);
    return () => {
      removeEventListener("online", online);
      removeEventListener("offline", offline);
    };
  },
};
const ctx = await DataContext.connect(fetchTransport(root), { reachabilitySource: network });
effect(() => banner.hidden = ctx.reachability.value !== "unreachable");
```


## attr:DataContext.writeOutcomes

A signal of the outcomes of writes whose view went away while they were in
flight, as [[object:UnobservedWrite]] entries in the order they finished. An
[[class:EditModel]] disposed mid-save reports here when its answer arrives,
so a shell can still say what happened (with the service's reference). Writes
are not aborted when a view closes, because aborting doesn't undo a write.
Each entry stays until its `dismiss()` is called.

```ts
effect(() => {
  for (const w of ctx.writeOutcomes.value) showToast(w.outcome, { onClose: w.dismiss });
});
```

## method:DataContext.reportWriteOutcome

`reportWriteOutcome(set, key, outcome)` adds an [[object:WriteOutcome]] that
nobody is left to show to [[attr:DataContext.writeOutcomes]]. Edit models call
it themselves; a custom writer whose view closed before its write finished
calls it the same way. `key` is `undefined` for a create.

## object:UnobservedWrite

- `set`: the entity set written to.
- `key`: the record, for a write to an existing one.
- `outcome`: the [[object:WriteOutcome]].
- `dismiss()`: removes the entry.
## attr:DataContext.schema

The parsed [[object:Schema]], the same object as `source.schema`. Plain and
immutable. Read entity sets with [[method:Schema.set]].

## method:DataContext.collection

Makes a [[class:Collection]] and subscribes it to the store. It sends nothing
yet: load it with [[method:Collection.ensure]], [[method:Collection.view]] or
[[method:Collection.loadAll]].

- `query`: a [[object:Query]], or a `ReadonlySignal<Query>` to follow.
- `options`: [[object:CollectionOptions]]. `now` defaults to the context's
  clock.

Given a signal, each new query value that differs from the current one (by
content, not identity) goes through [[method:Collection.setQuery]]: the rows
are dropped at once and, if the collection had loaded, the first page loads
again. The signal must stay on one entity set; a query on another set throws.
Call [[method:DataContext.release]] when the view goes away.

With a generated model (`aster-model types`, see
[the command](#the-aster-model-command)) the sets it lists are typed: a
misspelt field in `filter`, `orderBy` or `select` is a compile error, and
`items` and `recordAt` give typed rows (Int64 and Decimal as `string`). A
`filter` value has its field's type: a number for a number field, one of the
listed values for a field with allowed values, and for Int64 and Decimal the
exact string from its source, since a JavaScript number may already be
rounded. A relative date goes with a date field, and `contains`,
`startswith` and `endswith` with a text field. Values that arrive at run
time, such as parsed input, are still checked by the service. A path
in `orderBy` or `select` follows to-one navigations only (`customer/name`),
`via` takes a to-one navigation and `any`/`all` a to-many one. Each field of
a row is typed as declared and as possibly absent: `select`, or a view that
narrows it later (a grid does, through [[method:Collection.setQuery]]), decides
which fields load, so the type promises none of them.
Without one, or for a set the model does not list, nothing changes. A query
with `compute` columns stays untyped, since its aliases are not in the model.
Typing is by declaration only: it adds no code to the page. A typed query
needs the set name as a literal; a query built into a `Query` variable, or a
signal, is untyped.

```ts
// src/aster-model.d.ts declares Projects, from `aster-model types`
const projects = ctx.collection({ set: "Projects", orderBy: [{ field: "nmae" }] });
//                                                          ^ '"nmae"' is not assignable to ... Did you mean '"name"'?
```

```ts
ctx.collection({ set: "Invoices", filter: { op: "ge", field: "amount", value: 1234.56 } });
//                                                                      ^ 'number' is not assignable to 'string'
ctx.collection({ set: "Invoices", filter: { op: "ge", field: "amount", value: "1234.56" } });
```

```ts
import { computed, signal } from "@preact/signals-core";

const personId = signal(4);
const leads = ctx.collection(
  computed(() => ({ set: "Projects", filter: { op: "eq", field: "leadId", value: personId.value }, orderBy: [{ field: "name" }] })),
);
await leads.loadAll();
personId.value = 7;   // rows cleared; the first page of person 7's projects loads
```

## method:DataContext.groups

Makes a [[class:Groups]] and sends its first `$apply` request at once.

- `query`: a [[object:Query]] or a signal of one. Its `filter` limits the
  records counted; a sort on `field` sets the groups' direction.
- `field`: the field to group by.
- `aggregates`: [[object:Aggregate]]s computed per group; none by default.

Throws an `Error` when the set has no field `field`. The groups recount after
every save or external change to the set. [[method:DataContext.release]]
doesn't apply to them: call [[method:Groups.dispose]].

```ts
const byHealth = ctx.groups({ set: "Projects" }, "health", [{ field: "budget", method: "sum", as: "budget" }]);
```

## method:DataContext.ownedBy

Returns a [[type:SessionData]] handle for a Lifetime. The lifetime owns
each resource opened through the handle and releases it even when the
factory fails. The original context stays borrowed. An optional activity
signal suspends reads while false. Reads deferred or cancelled while
suspended run on resume; otherwise the loaded data is reused.

Session diagnostics warn when the synchronous part of a mount factory
acquires collections or groups directly from the borrowed context. On
teardown, a second warning reports only those directly acquired
collections that the factory left live. Shell work, other sessions and
acquisitions after an asynchronous boundary are outside that check.
Diagnostics run unless `process.env.NODE_ENV` is `"production"`.
Bundlers that replace this value in production builds turn them off.
Applications that load the package modules directly in a browser get
diagnostics by default.

## type:SessionData

A subset of [[class:DataContext]] with the same collection overloads
and groups signature. A session mount supplies it when its scope has
a context. Use this handle for resources acquired by the page and pass
shared inputs by reference.

## method:DataContext.release

After release the collection keeps the rows it has but no longer moves records
in or out, and no longer follows its query signal. Releasing a collection that
isn't live does nothing.

## method:DataContext.lookup

- `set`: the entity set.
- `key`: the record's [[type:KeyText]].
- `fields?`: scalar fields to load, in addition to the key. Invalid field names throw.

Returns a computed signal of the record's entity, `undefined` until it's in
the store. A complete record already in the store sends nothing. A partial cached
record is completed when `fields` is omitted. For a single-property
key, the keys missing from one set within the same microtask are fetched in
one request, `$filter=<key> in (...)`; a composite key costs one request per
record. The answer goes into the store as a `fetch`. If the request fails, a
later lookup of the same key asks again; a key the server doesn't have stays
`undefined` and isn't asked for again.

With `fields`, a partial cached record requests missing fields. Hidden fields are
already answered and are not requested again. Selected lookups in one microtask
union their fields and keys into one `$select` request per set, including composite
keys. A simultaneous lookup without `fields` retains its full-read behavior.
Results merge through the record store with their selected and hidden field state.
The returned signal remains the entity; permission-sensitive callbacks must also
check the stored record's `known` and `hidden` sets.

```ts
const lead = ctx.lookup("People", keyText([project.leadId as number]));
html`<span>${computed(() => lead.value?.name ?? "")}</span>`;
```

## method:DataContext.create

- `set`: the entity set.
- `values`: the new record's properties, and for an owned navigation the
  children created with it (see "Creating a record with its children").
- `by`: optional; the writer, passed on as the change's `origin.by`, so it can
  recognise and ignore the echo of its own save.

Sends only what the server needs: computed fields and values equal to the
field's `$DefaultValue` (or `null` when it has none) are left out
([[staticMethod:creatable]]). A name that is neither a field nor an owned
navigation throws a `TypeError` naming it, before anything is sent. Resolves to a [[object:Saved]] once the
server's answer is in the store, so every collection the record belongs to
has it. When the outcome is unknown, sending the same create again can make a
second record; check first ([[attr:EditModel.unresolvedCreate]] guards this
for an edit model). Rejects with an [[class:ODataError]]: a 400 with
[[method:ODataError.fieldErrors]] for invalid values, a 403 for a property the
caller may not set, a 409
([[attr:ODataError.isDuplicate]]) for a key that's taken. When the service
accepted the create but the record can't be read back and the answer doesn't
say which record it is, rejects with an [[class:UnconfirmedWriteError]]: the
record exists, so don't send the create again.

```ts
const saved = await ctx.create("Projects", { name: "Website refresh", state: "active", leadId: 4, budget: "25000.00" });
saved.key;                  // '[201]': the key the server assigned
saved.record.entity.id;     // 201
```

### Creating a record with its children

A navigation annotated `AsterData.Owned` holds children that can't exist
without their parent. Give it an array (or one record, for a single-valued
navigation) in `values` and the create is one deep insert: the parent and its
children are written together or not at all.

```ts
const saved = await ctx.create("Invoices", {
  number: "INV-7",
  lines: [{ quantity: 2, notes: [{ text: "gift wrap" }] }, { quantity: 1 }],
});
saved.change.values;   // the record's values and its `lines`, as sent
```

Each child is checked against its own entity type the same way as the parent,
at every level: computed fields and default values are left out. A key that is
not a field of the type nor an owned navigation, including a navigation that
is not owned, throws a `TypeError` naming it; nothing is sent when any child at
any level fails the check. Children are never added to a record by naming a
related record that already exists; use a deep update through a
[[class:RecordEdit]] to change an existing record's children.

Undoing a create ([[method:DataContext.undo]]) deletes the new record, and the
service removes its owned children with it. Undoing that delete creates the
record again from its own fields only; the children are not restored.

## method:DataContext.action

- `set`: the entity set.
- `name`: the action's short, namespace-qualified or alias-qualified name.
- `parameters`: the action's JSON body, excluding the binding parameter.
- `options.key`: the record's [[type:KeyText]] for an entity-bound action.
  Omit it for an action bound to the collection.
- `options.ifMatch`: the ETag to send as the `If-Match` precondition, when required
  by the service or when the action should run only against a particular version.
  The action sends no precondition of its own, except for a record whose last
  write left its version unconfirmed (see [[attr:Saved.unconfirmed]]).
- `options.signal`: an optional `AbortSignal` for this request.

Returns the response object or `undefined` for HTTP 204. The action uses the
context's transport and health tracking. It does not change the record store
automatically. Reload affected records or refresh their collections after a
successful action that changes data.

## method:DataContext.update

- `set`, `key`: the record to change. It must be in the store.
- `changes`: the properties to send, and only those. Leave out computed
  fields yourself ([[staticMethod:writable]]).
- `by`: optional; the writer, as for [[method:DataContext.create]].
- `ifMatch`: optional; an ETag to send instead of the stored record's. The
  precondition is this one if given, else the stored record's ETag, else the
  rule under [[method:ODataSource.update]] (`If-Match: *`, or a refusal where
  versions are needed).
- `deltas`: optional; changes to owned child collections by navigation name,
  sent in the same PATCH as `<navigation>@delta`. Each entry is
  `{ removed: keyValues }`, `{ values }` for an existing child (its key and
  changed properties) or a new one, or `{ values, nested }` for a new child
  with new children of its own. Say what an entry with `nested` is with
  `mode`:
  - `mode: "existing"`: the child exists, and its `nested` entries are changes
    to its own collections, sent as `<navigation>@delta`. The service applies
    exactly those and leaves their siblings alone (an empty list changes
    nothing).
  - `mode: "new"`: the child is new, and its `nested` entries are its initial
    set, sent as plain arrays.
  - No `mode`: an entry whose `values` hold no key property and no annotation
    (no name containing `@`) is new. An entry with a non-null key property or
    any annotation, `@odata.type` included, needs `mode` when `nested` holds a
    navigation; without it the call throws before anything is sent. The
    client never guesses that a child exists. A `removed`, `link` or `unlink`
    inside the initial set of a new child throws too.
  - Any other `mode` value, at any depth, throws before anything is sent.

  ```ts
  await ctx.update("Invoices", keyText([1]), {}, undefined, undefined, {
    lines: [
      // An existing line: its notes entries are changes; other notes stay.
      { values: { Id: 3, Quantity: 7 }, mode: "existing",
        nested: { notes: [{ removed: { Id: 31 } }, { values: { Text: "Checked" } }] } },
      // A new line with a key you assign: its notes are its initial set.
      { values: { Id: 90, Quantity: 1 }, mode: "new",
        nested: { notes: [{ values: { Text: "First" } }] } },
    ],
  });
  ```

  Compatibility: calls without `nested`, and new children with no key
  property or annotation, behave as before. An entry with a key property or
  an annotation and `nested` but no `mode`, which used to send a plain array,
  now throws; add `mode`. A plain array under an existing child is its full
  replacement set: Web Data 0.6.1 deleted the members left out, and it
  accepted a nested removal in such an array (200) while deleting the omitted
  sibling instead of the removed one.

Resolves to a [[object:Saved]] whose `change` records each sent field's old
and new value. Rejects with an `Error` when the record isn't loaded, and with
an [[class:ODataError]] from the server. On a 412 (someone else saved first)
or a 404 (it was deleted), the record is read again into the store with
origin `external` before the error is rethrown, so open edit models see the
server's version and can offer to rebase.

If the service answers 204, or without an entity, the record is read once;
should that read fail, the write still counts as done (see
[[attr:Saved.unconfirmed]]).

```ts
const saved = await ctx.update("Projects", keyText([2]), { health: "behind", behindDays: 3 });
saved.change;   // { kind: "update", set: "Projects", key: [2], changes: { health: { from: "on-track", to: "behind" }, … } }
```

## method:DataContext.remove

- `set`, `key`: the record to delete. It must be in the store.
- `by`: optional; the writer.
- `ifMatch`: optional; an ETag to send instead of the stored record's.

Sends `DELETE` with `If-Match`, then removes the record from the store and so
from every collection. Resolves to the `delete` [[type:ChangeSet]], whose
values are the record as it was, without its hidden fields, so undoing it
doesn't write their `null` back. Errors are as for
[[method:DataContext.update]], including the reload on 412 and 404.

```ts
const deleted = await ctx.remove("Notes", keyText([2]));
await ctx.undo(deleted);   // creates it again, without its computed fields
```

## method:DataContext.reload

- `set`, `key`: the record.
- `origin`: `"fetch"` (default), or `"external"` when you're reloading because
  someone else changed it; edit models treat an external change as theirs to
  merge or raise as a conflict.

Resolves to the stored record, or `undefined` after a 404, in which case the
record is removed from the store. Other failures reject with an
[[class:ODataError]] and leave the store alone.

```ts
mock.onChange((c) => {
  if (c.external) void ctx.reload(c.set, keyText([Number(c.key)]), "external");
});
```

## method:DataContext.run

- `change`: a [[type:ChangeSet]].
- `by`: optional; the writer.
- `ifMatch`: optional; pins an update or delete to that ETag.

A `create` runs [[method:DataContext.create]] with its values, an `update`
sends each field's `to` value (computed fields left out), and a `delete`
removes the record. An update's `owned` changes are ignored. Resolves to what
that method resolves to: a [[object:Saved]] for create and update, the delete
[[type:ChangeSet]] for delete. Use it to replay a stored change.

## method:DataContext.undo

- `saved`: the [[object:Saved]] a create or update resolved to, or a
  [[type:ChangeSet]].
- `by`: optional; the writer.

Runs the inverse change. Given a `Saved`, the inverse carries that save's
ETag, so if anyone has changed the record since, the server answers 412 and
nothing is overwritten. Undoing a create needs the `Saved`, which holds the
key the server assigned; given only the create's change set it throws. An
update with `owned` changes can't be undone this way.

```ts
const saved = await ctx.update("Projects", keyText([1]), { state: "paused" });
await ctx.undo(saved);   // state is "active" again, or a 412 if someone saved in between
```

## method:DataContext.track

- `definition`: a [[object:TrackedQueryDefinition]]: one set, with an optional
  `filter`, `select` and `sort`.
- `options`: [[object:TrackOptions]]; `signal` cancels the initial load.

Reads the query with `Prefer: odata.track-changes`, following every
`@odata.nextLink`, and resolves to a [[class:TrackedQuery]] once the whole
sequence has been read. A service that declines tracking is not an error:
the query resolves in snapshot mode with the reason
([[attr:TrackedQuery.mode]], [[attr:TrackedQuery.refusal]]).

Aborting `options.signal`, or disposing the context, before the first read
completes rejects with the abort reason and publishes nothing. The promise
rejects before any request if the definition uses a relative date, selects an
unknown property, or sorts by a field left out of an explicit selection. A 401, 403, 410 or other failure of the first read
rejects as it would for any read.

A tracked query keeps its own rows. It never writes the context's
[[class:RecordStore]], so a tracked snapshot can't overwrite a record saved
through the context, and a save doesn't change a tracked row. Show tracked
data in a view that reads [[attr:TrackedQuery.records]].

```ts
const tracked = await ctx.track(
  { set: "Orders", filter: { op: "ge", field: "amount", value: 10 }, select: ["id", "amount"], sort: [{ field: "amount", descending: true }] },
  { signal },
);
const stop = effect(() => render(tracked.records.value));
await tracked.refresh();   // applies one complete set of changes

// When the view closes:
stop();
tracked.dispose();
```

## attr:DataContext.liveTracked

How many [[class:TrackedQuery]]s the context currently owns. A tracked query
leaves the count when it is disposed, or when its first read fails.

## method:DataContext.dispose

Stops tracking for this context. It cancels in-flight tracked reads, clears
their rows and checkpoints at once, including a first read still in flight,
and makes later `track()` calls reject. Call it on logout or an account switch:
a context serves one principal. Release collections separately with
[[method:DataContext.release]].

It also stops following the `reachabilitySource` and the requests'
outcomes, so [[attr:DataContext.reachability]] keeps its last value.

## object:TrackedQueryDefinition

What a tracked query reads.

- `set`: the entity set.
- `filter`: optional [[type:Criteria]]. Relative dates are refused: the
  defining query is sent again for every rebaseline and must mean the same
  thing each time.
- `select`: optional direct properties. The key properties are added, so every
  row can be identified; the rows' `known` set lists what was selected.
- `sort`: optional [[object:SortKey]]s over selected fields. The default is
  key order.

The service tracks complete single-table queries on PostgreSQL and MariaDB,
without `$expand`, `$compute`, `$apply`, `$top`, `$skip` or `$count`. The
definition has no fields for those. A query the service still declines
resolves in snapshot mode.

## object:TrackOptions

- `signal`: cancels the first read of [[method:DataContext.track]].
- `limits`: `{ maxPages, maxBytes }` bounds one request sequence; 1000 pages
  and 64 MiB by default. Exceeding either is a [[class:TrackingProtocolError]].
- `retries`: how many times one refresh retries a 429 or 503; 5 by default.
- `maxRetryDelayMs`: the longest `Retry-After` honoured; 60 000 by default.
- `wait`: `(ms, signal) => Promise<void>`, the delay between retries.
  `setTimeout` by default; replace it to test without sleeping.

## class:TrackedQuery

A read-only query result. Call [[method:TrackedQuery.refresh]] to fetch the
changes since the last checkpoint, or to read a snapshot again. Make one with
[[method:DataContext.track]].

- The rows, the checkpoint (the service's delta link) and the mode change
  together, after a whole request sequence has been read. Page by page
  results are never visible.
- A changed entity in a delta replaces only the properties it carries; the
  row keeps the others. The ETag is the entry's own, and the row's hidden
  fields stay unless the entry lists others.
- Row order is the client's: the baseline honours the query's order, but
  deltas don't promise one, so [[attr:TrackedQuery.records]] is sorted by the
  definition's `sort`, then by key.
- A row's `key` identifies it within this query: the key properties as text,
  or the key predicate of its `@id` when the projection left them out. It is
  not a [[type:KeyText]] of the store.
- A tombstone removes the row from this query's result whatever its reason
  (`deleted`, `changed`, or none: aster-odata sends none). Reasons a service
  does send are reported by [[method:TrackedQuery.refresh]].
- A 410 may mean that history expired or that the caller's access changed, so
  the rows stop showing until a new authorised read completes. A 401 or 403
  clears them and leaves the status `"error"`. A 429 or 503 keeps the last
  complete checkpoint and retries within the configured limit, waiting for
  `Retry-After` when the service sends it and one second otherwise.
- A refresh that is superseded by `dispose()` publishes nothing.

## attr:TrackedQuery.records

A `ReadonlySignal<readonly TrackedRow[]>` in the definition's `sort` order. A
[[object:TrackedRow]] is a [[object:StoredRecord]] (`entity`, `etag`, `known`,
`hidden`) plus its `key`. A hidden field is `null` and absent from `known`, as
everywhere else.

## attr:TrackedQuery.status

A `ReadonlySignal` of `"current"`, `"refreshing"` (reading deltas, or a
snapshot again), `"rebaselining"` (reading the query in full) or `"error"`.
After an error, [[attr:TrackedQuery.error]] holds it; rows are kept unless
the failure was a 401, 403 or 410.

## attr:TrackedQuery.error

A `ReadonlySignal` of the last failure, cleared by the next successful refresh.

## attr:TrackedQuery.mode

`"tracked"`, or `"snapshot"` when the service declined: then
[[method:TrackedQuery.refresh]] reads the query in full each time, and the
mode returns to `"tracked"` if a later read is accepted. Read it in an
`effect` to follow changes.

## attr:NetworkError.reason

`"unreachable"` when the host could not be reached or the connection dropped,
`"timeout"` when the transport's `timeout` elapsed.

## attr:NetworkError.sent

Whether the request may have reached the service. `false` only when the
transport knows nothing left, so a write certainly didn't happen.
[[staticMethod:fetchTransport]] always reports `true`: once a request is
dispatched, a dropped connection can't be told from one that was never made,
and a browser that reports itself offline can still reach a service on the
same machine or network. A custom transport that has proof the request never
left, for example because it refused to dispatch it, passes `false` as the
fourth constructor argument: `new NetworkError("unreachable", undefined, cause, false)`.

## attr:TrackedQuery.definition

The [[object:TrackedQueryDefinition]] the query was opened with.

## attr:TrackedQuery.disposed

`true` once [[method:TrackedQuery.dispose]] has run, or the context that owns the
query has been disposed. A disposed query reads no more.

## attr:TrackedQuery.refusal

Why the service declined, in snapshot mode; `undefined` while tracked. A
[[object:TrackingRefusal]]: `message` is the sentence from
`@AsterData.ChangeTrackingRefused` (a generic one when the service sent a read
with no delta link) and `code` is `@AsterData.ChangeTrackingRefusedCode` when
the service sent one.

## object:TrackingRefusal

`{ message, code? }`. aster-odata's codes are `"setNotTracked"` (the set is not
tracked; `$metadata` says so), `"formatNotSupported"` (for example
`odata.metadata=none`), `"unavailable"` (no baseline could be established right
now; ask again later) and `"queryNotTrackable"` (any other reason). A code from
a newer service is passed through as the string it sent, so switch on the ones
you handle and treat the rest as "not tracked". A service with no tracking at
all may send no code. A request the plain read would refuse is an error, not a
refusal.

## method:TrackedQuery.refresh

Reads every page of the changes since the checkpoint, then applies upserts and
tombstones and advances the checkpoint in one step. The successor delta link is
accepted only from the final page, which may be empty. Every request carries
`Prefer: odata.track-changes`.

A call while a refresh is running, including one waiting out a `Retry-After`,
returns that refresh. Resolves to a [[object:TrackedRefresh]]. Rejects when the
refresh fails or is cancelled; the rows and checkpoint are then those of the
last complete refresh, except after a 401, 403, or a 410 that the rebaseline
couldn't recover.

## object:TrackedRefresh

What one refresh did: `upserted`, a count; `removed`, the removal entries from
the changes, or the previous keys absent from a full read, each with the
`reason` the service gave (`"deleted"` or `"changed"`) when it gave one;
and `rebaselined`, true when the rows were replaced by a full read.

## method:TrackedQuery.dispose

Cancels requests and waits in flight, clears the rows and the checkpoint, and
stops the query being owned by its context. Safe to call twice.

## object:TrackedRow

A [[object:StoredRecord]] and its `key` in the tracked query.

## object:TrackingLimits

`{ maxPages?, maxBytes? }`; see [[object:TrackOptions]].

## class:TrackingProtocolError

The service's answer broke the delta protocol or exceeded the limits. Its
`reason` is `"cycle"` (a link repeats an earlier page), `"pages"`, `"bytes"`,
`"shape"` (not the JSON the protocol describes), `"successor"` (a final changes page
without a successor delta link, or a delta link on a page that has a next
link) or
`"identity"` (an entry with neither its key properties nor an `@id`, or a
removal whose key properties and `@id` name different rows).

## class:DeltaExpiredError

An [[class:ODataError]] with status 410 from a tracked read: the checkpoint is
no longer usable, and the defining query has to be read again. `location` is the defining query's URL when the
service sent one, service-relative; it is `undefined` when the service sent
none (it does not know the original query for a link it can't identify) or
the link is outside the source's boundary. [[class:TrackedQuery]] ignores it
and rebuilds the request from its saved definition.

## class:RetryLaterError

An [[class:ODataError]] with status 429 or 503 from a tracked read.
`retryAfterMs` is the `Retry-After` header in milliseconds, or `undefined` if
the header is absent or unreadable.

## method:ODataSource.trackedRead

- `query`: a [[object:Query]] of one set, without `relationship` or `compute`.
- `options`: `{ signal, limits }`.

The protocol layer under [[method:DataContext.track]]. Sends the query with
`Prefer: odata.track-changes` and follows every next link, with the page and
byte limits and a check for links that repeat. Resolves to the rows and the
final page's delta link (service-relative), or, when the service declined, the
rows of the ordinary read and its [[object:TrackingRefusal]]. A 410 rejects with a
[[class:DeltaExpiredError]], a 429 or 503 with a [[class:RetryLaterError]].

## method:ODataSource.changes

- `deltaLink`: the link the last complete sequence returned.
- `options`: `{ set, signal, limits }`.

Reads the changes since `deltaLink` with the same preference and bounds.
Resolves to the entries in the order the service sent them (upserts, and
removals with their reason when there is one) and the successor link from the
final page. A removal is identified by its key properties when it carries them
(aster-odata sends them beside `@id`, written as a read writes them, so an
Int64 key may be digits or a string) and otherwise by `@id`. An `@id` that is
not a key predicate is opaque: the entry carries `id` and no `key`, and the
tracked query matches it to the row that arrived with that `@id`; one that
names no row it holds is ignored. Link objects (`$link`, `$deletedLink`) are
skipped, since a tracked read never expands a navigation. When the key
properties and a usable entity ID disagree on a key component the reader can
compare, the read fails with a
[[class:TrackingProtocolError]] (`"identity"`) rather than guess which row to
delete. A page sequence with no successor is a
[[class:TrackingProtocolError]]. Both removal spellings (`@removed` and
`@odata.removed`) and the OData 4.0 `$deletedEntity` form are read, as are
short control names (`@nextLink`, `@deltaLink`, `@id`).

## method:ODataSource.resolveLink

- `link`: a link the service sent.

Returns it as a service-relative URL, or throws a [[class:LinkBoundaryError]].
This is the only way a link reaches the transport, for next links of ordinary
reads and aggregates as well as tracked ones.

## object:ODataSourceOptions

Where the service's own links may lead.

- `serviceRoot`: the service root, absolute (`https://example.com/odata`) or
  origin-relative (`/odata`). With an absolute root, an absolute link must
  match its origin and path, and a root-relative link must stay under its
  path. An origin-relative root accepts root-relative and service-relative
  links.
  [[staticMethod:fetchTransport]] and the mock service's transport carry their
  root, so a source over them needs nothing more.
- `continuation`: a function from a link to a service-relative URL, replacing
  the rule. Throw to refuse.

A source over a bare transport function (a wrapper that logs requests, say)
accepts only service-relative links such as `Orders?$skiptoken=x`. Pass
`{ serviceRoot }` to [[classMethod:DataContext.connect]] if the wrapper needs to
follow absolute or root-relative links; use an absolute root to follow
absolute links. Before 0.5 a wrapper transport followed any link the service sent; now it
follows service-relative links unless you set a root. Whatever is accepted is passed on without decoding or
reordering its query, so `$skiptoken` and `$deltatoken` stay opaque. Refused:
another origin, port, scheme, user info or path, `//host`, dot segments (also
percent-encoded), backslashes, control characters and fragments.

## staticMethod:serviceLinks

- `serviceRoot`: optional; as for [[object:ODataSourceOptions]].

Returns the default continuation resolver for that root, for composing into
your own `continuation`.

## class:LinkBoundaryError

A link the service sent that leads outside the source's boundary.

## object:Saved

What [[method:DataContext.create]] and [[method:DataContext.update]] resolve
to. Keep it to undo the save ([[method:DataContext.undo]]) or to log it.

## attr:Saved.key

The record's [[type:KeyText]], including a key the server assigned on create.

## attr:Saved.record

The record as the server returned it and as it is now stored, with its new
ETag. When the service accepted the write but the record could not be read
back and the answer gave no ETag, it is built from the values sent and
[[attr:Saved.unconfirmed]] is `true`.

## attr:Saved.unconfirmed

`true` when the write was accepted and its new version is unknown. The record
is then read again before anything more is written to it, deleted, or sent a
bound action: if that read fails nothing is sent, and the failure is an
[[class:ODataError]] with code `VersionUnconfirmed`; if the service holds a
different value for a field the write would overwrite, the request is rejected
as a 412 so the usual conflict handling applies. A delete or a bound action
takes the whole record, so for them every user-editable field is compared with
what was last known (not computed, not a key, not hidden from the caller); a
change to any of them is a 412 and nothing is sent. A bound action then sends
the fresh ETag as `If-Match` unless you passed your own. A write is never sent a second time.

## attr:Saved.change

A [[type:ChangeSet]]: plain data that survives `JSON.stringify`. A create
holds the values sent; an update holds `{ from, to }` for each field sent.

## type:Method

The HTTP methods the source sends. The data core itself never sends `PUT`; it
is in the type for transports and the mock, which accept it.

## object:ODataRequest

What a [[type:Transport]] receives. Write a transport of your own to add
authentication headers, log traffic or route requests, then delegate:

```ts
const base = fetchTransport("https://example.com/odata");
const withAuth: Transport = (request) =>
  base({ ...request, headers: { ...request.headers, authorization: `Bearer ${token()}` } });
const ctx = await DataContext.connect(withAuth);
```

## attr:ODataRequest.method

One of [[type:Method]].

## attr:ODataRequest.url

A transport prefixes it with the service root and a slash. A next link the
server sends as an absolute URL is cut back to this relative form before it's
sent.

## attr:ODataRequest.headers

The data core sends lower-case names: `accept` always, `content-type` with a
body, `if-match`, and `prefer` (`return=representation`, or
`aster.count=exact`).

## attr:ODataRequest.body

JSON text, present on `POST` and `PATCH`.

## attr:ODataRequest.signal

Optional AbortSignal. FetchTransport honours it during the HTTP request;
Authentication also uses it while waiting for recovery. Custom transports should
honour it. Cancelling a dispatched write does not undo server work.

## object:ODataResponse

What a [[type:Transport]] resolves to. A status of 400 or more makes the
source throw an [[class:ODataError]] built from the body.

## attr:ODataResponse.status

The HTTP status code.

## attr:ODataResponse.headers

The source reads `etag` from here when the body has no `@odata.etag`, and
passes it to an [[class:ODataError]] on failure ([[attr:ODataError.etag]]).

## attr:ODataResponse.body

The response text, JSON for everything the source reads. An error body that
isn't JSON still becomes an [[class:ODataError]], with the status as its code.

## type:Transport

Any function of this shape works: the data core never depends on `fetch`
directly. [[staticMethod:fetchTransport]] is the one for a real server, and
[[attr:MockService.transport]] the one for tests. A transport should resolve
with the response for every HTTP status and reject only when no response
came back, and then with a [[class:NetworkError]] so
[[attr:DataContext.reachability]] sees it. A rejection reaches the caller as it
is, not as an [[class:ODataError]].

```ts
// Records every request a test makes.
const sent: string[] = [];
const ctx = await DataContext.connect((r) => {
  sent.push(`${r.method} ${r.url}`);
  return mock.transport(r);
});
```

## staticMethod:fetchTransport

- `serviceRoot`: the service's root URL, such as
  `https://example.com/odata`. Requests go to `<serviceRoot>/<url>`.
- `init`: optional `RequestInit` merged into every request, for options such
  as `credentials: "include"` or `mode`.
- `options.timeout`: milliseconds a request may take, response body
  included, before it rejects with a [[class:NetworkError]] whose `reason` is
  `"timeout"`. No timeout by default.

Returns a [[type:Transport]] that also carries `serviceRoot`, which a source
over it uses as the boundary for the service's links. Response header names are lower-cased. A
failed `fetch`, such as an unreachable host or a dropped connection, rejects
with a [[class:NetworkError]] whose `cause` is `fetch`'s own error. Aborting
through a signal rejects with the abort error, never a [[class:NetworkError]].

`init.headers` and request headers are merged case-insensitively; request values
take precedence. Request, configured and timeout signals are combined. For changing
credentials and session recovery, wrap the transport with [[class:Authentication]].

```ts
const transport = fetchTransport("https://example.com/odata", { credentials: "include" }, { timeout: 15_000 });
const ctx = await DataContext.connect(transport);
```

## class:NetworkError

An `Error` for a request that got no HTTP response. [[staticMethod:fetchTransport]]
raises it, and a custom [[type:Transport]] should too, so that
[[attr:DataContext.reachability]] can tell a lost network from a service that
answered with an error. It is not an [[class:ODataError]]: there is no status.

- `reason`: `"unreachable"` when the host could not be reached or the
  connection dropped, `"timeout"` when the transport's `timeout` elapsed.
- `cause`: the error `fetch` raised, or the abort reason for a timeout.
- `sent`: whether the request may have reached the service
  ([[attr:NetworkError.sent]]).

Before 0.5, `fetchTransport` rejected with `fetch`'s own `TypeError`. Code that
tests for `TypeError` to detect a lost connection should test
`e instanceof NetworkError` instead.

```ts
try {
  await ctx.update("Projects", keyText([2]), { name: "Apollo" });
} catch (e) {
  if (e instanceof NetworkError) showBanner(e.reason === "timeout" ? "The service is slow to answer." : "You appear to be offline.");
  else throw e;
}
```

## class:ODataError

`message` is the server's error message, which is meant for people. Branch on
`status` and `code`, not on the message.

```ts
try {
  await ctx.update("Projects", keyText([2]), { name: "" });
} catch (e) {
  if (!(e instanceof ODataError)) throw e;
  if (e.isConflict) showConflict(ctx.store.get("Projects", keyText([2])));
  else if (e.status === 400) showFieldErrors(e.fieldErrors());   // { name: ["Project can't be blank."] }
  else showBanner(e.message);
}
```

An adapter that talks to its own service can report that service's answer in
the same terms: `new ODataError(status, code, message, details?, target?,
etag?, { reference?, outcome?, externalEffects?, databaseRolledBack?,
wellFormed? })`. `outcome` is `"not-applied"`, `"unknown"` or `"partial"`;
pass `wellFormed: true` only when `code` and `message` are the service's own.

## attr:ODataError.status

The HTTP status. The ones the data core and its edit models treat specially
are 404 (gone), 409 ([[attr:ODataError.isDuplicate]]), 412
([[attr:ODataError.isConflict]]) and 428 (a write the service wants a version
for; an update the client holds no version for is refused with a 428 coded
`VersionRequired` before it is sent).

## attr:ODataError.code

The service's error code, such as `ServiceUnavailable`. When the body had no
error object, the status as text (`"503"`).

The client raises a few codes of its own, without a request or for an answer
it cannot use: `VersionRequired` and `AmbiguousConcurrency` (an update it holds
no version for), `DeepUpdateUnsupported` (related changes for a service that
lists only OData versions before 4.01), `InvalidEditLink`, `InvalidResponse`
and `Accepted` (a 202).

## attr:ODataError.target

The error object's `target`, when the server named what the error is about.
Per-field problems are usually in [[attr:ODataError.details]] instead.

## attr:ODataError.details

The error object's `details`, in order; empty when there were none. See
[[object:ErrorDetail]] and [[method:ODataError.fieldErrors]].

## attr:ODataError.etag

Read from the response's `ETag` header. `undefined` on other statuses and
when the server sent none.

## attr:ODataError.reference

The service's reference for the request, for a person to quote to support:
the response's `X-Aster-Operation-Id` header, else the error object's
`@AsterData.OperationId`. `undefined` when the answer carried neither, and
always for an error the client raised without an answer.

## attr:ODataError.outcome

What the service said became of the write: `"not-applied"`, `"partial"` (it
kept some of it) or `"unknown"`; `undefined` when the answer said nothing the
client relies on. Read from the error object's `@AsterData.Outcome`
(`NotApplied`, `Partial`, `Unknown`). The older `@AsterData.NotApplied: true`
counts as `"not-applied"` only when `@AsterData.Outcome` is absent. Signals
that contradict each other, a value the client doesn't know, "not applied" on
a status other than a 4xx or 503 (or, with an explicit
`@AsterData.Outcome`, a 501 for a request the service refused before running
it, or a 507 `ResponseTooLarge` for a batch member it skipped), and possible external effects beside "not
applied" all read as `"unknown"`, so no malformed answer can make a resend
look safe. Errors the client raises before sending (status 0, or a version
check it made itself) are `"not-applied"`. A JSON error that is cut off
reads as `"unknown"` too, and an entry in `details` that can't be read never hides a
stated outcome.

## attr:ODataError.notApplied

`true` when [[attr:ODataError.outcome]] is `"not-applied"`. `false` means a
failed write may have taken effect, in whole or in part;
[[attr:EditModel.outcome]] reports that as `applied: "unknown"` or
`"partial"`.

## attr:ODataError.externalEffects

`true` when the error object carries `@AsterData.ExternalEffects: true`: the
service ran code that may have had effects outside its databases. Possible,
not confirmed.

## attr:ODataError.wellFormed

`true` when the answer was an OData error object with a `code` string and a
`message` string, both with text. If `details` is an array, every entry must be
an object; a `details` value that isn't an array is ignored. It describes the shape only, not what the
error means: whether a refusal can be corrected also depends on its code
(see `WriteOutcome.correctable`). `false` for an error page from a proxy, a
JSON shape that isn't an OData error, an empty code or message, and errors
the client raised itself; their `code` and `message` are then the client's.

## attr:ODataError.binding

For a failed action on a record, the name the service's metadata gives the
record's parameter, such as `in`. A target that starts with it (`in/BeginDate`)
names a property of that record. `undefined` for any other request.

## attr:ODataError.databaseRolledBack

`true` when the error object also carries `@AsterData.DatabaseRolledBack:
true` with an unknown outcome and external effects: every database change
was rolled back, and only the effects elsewhere are in doubt.

## method:ODataError.fieldErrors

Returns an object from each `target` to its messages, in the order the server
listed them. For a deep update, targets name the child, such as
`answers[2]/label`. An error with no details but a top-level `target`, such
as a 403 for a property the caller may not set, maps that target to the
error's own message.

```ts
e.fieldErrors();   // { name: ["Project can't be blank."], "answers[2]/label": ["Label is too long."] }
```

## attr:ODataError.isConflict

`true` when `status` is 412. After [[method:DataContext.update]] or
[[method:DataContext.remove]] fails this way, the store already holds the
server's current version.

## attr:ODataError.isDuplicate

`true` when `status` is 409.

## class:UnconfirmedWriteError

The service accepted a write, but the record could not be read back. The write
is committed; `cause` is the read's failure. [[method:DataContext.create]]
rejects with it when it can't tell from the answer which record was created,
so that nothing sends the create again. [[method:DataContext.update]] and a
create whose answer names its record resolve instead, with `unconfirmed` set
on the [[object:Saved]].

- `etag`: the new version, when the answer named it.
- `location`: where the service said the record is (`Location`, else
  `OData-EntityId`).

## object:ErrorDetail

One entry of the server's `error.details`. aster-odata sends one per broken
validation rule, targeted at its field.

## attr:ErrorDetail.code

A stable code for the problem, for translating the message.

## attr:ErrorDetail.message

The server's message, written for the person who made the change.

## attr:ErrorDetail.target

Absent when the problem isn't about one field; such details are left out of
[[method:ODataError.fieldErrors]].

## attr:ErrorDetail.params

Values for a translated message, such as the limit that was broken. Absent
when the server sent none, or sent something other than an object.

## class:ODataSource

Most code goes through [[class:DataContext]] instead, which keeps the store
and collections in step. Use the source directly for one-off reads that
shouldn't touch the store, or in tools. It is stateless apart from its schema
and transport: `new ODataSource(schema, transport, options)` builds one from a schema
you already have; `options` is [[object:ODataSourceOptions]].

Every failure the server reports is an [[class:ODataError]]. Problems found
before a request is sent are thrown as they are: a [[class:CriteriaError]] for
a bad filter, sort or `$select`, a [[class:SchemaError]] for an unknown entity
set, and an `Error` for a missing key value or an unknown navigation in
`deltas`.

```ts
const source = await ODataSource.connect(fetchTransport("https://example.com/odata"));
const page = await source.query({ set: "Projects", orderBy: [{ field: "name" }] }, { top: 20, count: true });
page.records.length;   // up to 20
page.count;            // the total, if the server gave one
```

## attr:ODataSource.schema

The [[object:Schema]] the source builds URLs and literals from. Plain and
immutable.

## classMethod:ODataSource.connect

- `transport`: how to reach the service.
- `options`: [[object:ODataSourceOptions]], for the boundary of the service's links.

Sends `GET $metadata` with `Accept: application/json` and parses the answer
with [[staticMethod:parseCsdl]]. Rejects with an [[class:ODataError]] for a
status other than 200 and a [[class:SchemaError]] for a document it can't
read.

## method:ODataSource.query

- `query`: the [[object:Query]]. Its filter must have no unresolved relative
  dates ([[staticMethod:resolveRelative]]).
- `range.skip`: rows to skip; `$skip` is sent only when it's above 0.
- `range.top`: the most rows wanted. Without it, every row is read, following
  next links to the end.
- `range.count`: ask for `$count=true`.
- `range.exact`: with `count`, send `Prefer: aster.count=exact`.

Resolves to a [[object:Page]]. When the server pages its answer, the source
follows `@odata.nextLink` until it has `top` rows, so one call can be several
requests. Records are not put in any store.

```ts
const page = await source.query(
  { set: "Tasks", filter: { op: "eq", field: "done", value: false }, select: ["id", "title"] },
  { skip: 100, top: 100, count: true },
);
// GET Tasks?$filter=done%20eq%20false&$orderby=id&$select=id%2Ctitle&$skip=100&$top=100&$count=true
```

## method:ODataSource.aggregate

- `set`: the entity set.
- `request.filter`: optional [[type:Criteria]], resolved.
- `request.groupBy`: fields to group by; none means one row over the whole
  set.
- `request.aggregates`: [[object:Aggregate]]s; each row also always has
  `count`.
- `request.orderBy`: optional sort of the rows. These keys aren't checked
  against the schema.

Resolves to the rows, plain objects in OData JSON form, so a Decimal sum is
a string. One request: `$apply` built by [[staticMethod:toApply]]. Throws a
[[class:CriteriaError]] before sending for an unknown or non-filterable
field. [[class:Groups]] is the live version of this.

```ts
const rows = await ctx.source.aggregate("TimeEntries", {
  filter: { op: "eq", field: "billable", value: true },
  groupBy: ["projectId"],
  aggregates: [{ field: "hours", method: "sum", as: "hours" }],
});
// [{ projectId: 1, count: 412, hours: "1630.50" }, …]
```

## method:ODataSource.get

- `set`: the entity set.
- `key`: the key's values in key order ([[type:KeyValues]]).

Resolves to the record with its ETag and hidden fields. Rejects with an
[[class:ODataError]] with status 404 when there is no such record.

```ts
const record = await source.get("Projects", [3]);
record.etag;   // W/"…"
```

## method:ODataSource.action

Calls the bound action using the same arguments as [[method:DataContext.action]],
with the record key expressed as [[type:KeyValues]] instead of [[type:KeyText]].

## method:ODataSource.create

- `set`: the entity set.
- `values`: the properties to send, as given. [[method:DataContext.create]]
  filters them first; this method doesn't.

Sends `POST` with `Prefer: return=representation` and resolves to the created
record as the server stored it.

## method:ODataSource.update

- `set`, `key`: the record ([[type:KeyValues]]).
- `changes`: the properties to send.
- `etag`: sent as `If-Match`; a tag the server issued is sent even when the set
  declares no `Core.OptimisticConcurrency`. An update never creates a record,
  so with `undefined` the precondition depends on the set:
  - the set has `Core.OptimisticConcurrency` (an empty list included): nothing
    is sent, and the call fails with a 428 [[class:ODataError]] coded
    `VersionRequired`, because the record's version is not known;
  - the annotation is there but is not a list of properties, so the client
    can't tell whether versions are needed: nothing is sent, and the call fails
    with a status 0 `ODataError` coded `AmbiguousConcurrency`;
  - otherwise `If-Match: *` is sent, so a record that is gone is answered 404
    or 412, never created.

  The client never makes up a tag, never takes one from a property name and
  never reads the record first. A service that answers 428 even to
  `If-Match: *` fails the call with a 428 `VersionRequired` as well, and the
  record is unchanged. The record is addressed by its edit link when the
  service sent one, else by its full key.
- `deltas`: optional owned-collection changes by navigation name, as
  described under [[method:DataContext.update]]. A navigation the type
  doesn't have throws an `Error`. They need OData 4.01: when the service's
  `Core.ODataVersions` lists only earlier versions, the client makes no
  request, not even for `changes`, and fails with an [[class:ODataError]]
  coded `DeepUpdateUnsupported`. Its status 501 is the client's own, not an
  answer from the service. A [[class:RecordEdit]] keeps its edits; a direct
  call keeps nothing, so hold on to the values yourself. When the list is
  absent or has an entry that isn't a version, the client can't tell, and
  sends the deltas.

Resolves to the record as the server stored it. A deep update is one request,
which the server applies entirely or not at all.

```ts
await source.update("Fields", [12], { label: "Colour" }, etag, {
  answers: [
    { removed: [40] },
    { values: { id: 41, label: "Red" } },
    { values: { fieldId: 12, key: "blue", label: "Blue", position: 3 } },
  ],
});
// PATCH Fields(12) with { "label": "Colour", "answers@delta": [{ "@removed": { "reason": "deleted" }, "@id": "Answers(40)" }, …] }
```

## method:ODataSource.delete

- `set`, `key`: the record ([[type:KeyValues]]).
- `etag`: sent as `If-Match` when given.

Resolves with nothing once the server answers 2xx.

## object:Page

What [[method:ODataSource.query]] resolves to.

## attr:Page.records

The rows in server order, each with its entity, ETag and hidden fields. At
most `top` of them.

## attr:Page.count

`@odata.count` as a number. A server may leave it out for a large result,
even when asked; see [[attr:Collection.counted]] for how a collection copes.

## attr:Page.estimated

Present, and `true`, only when the count is an estimate. Without `exact`, a
server that estimates counts for large sets sends an estimate instead of the
true total.

## staticMethod:keyOf

- `type`: the entity type.
- `entity`: a record holding every key property.

Returns its [[type:KeyText]]. Throws an `Error` when a key property is
missing or null.

```ts
keyOf(ctx.schema.set("Projects").type, { id: 7, name: "Billing" });   // '[7]'
```

## staticMethod:keyText

- `key`: the key's values in key order.

Returns `JSON.stringify(key)`. Values must be in their OData JSON form: an
Int32 key is a number and an Int64 key a string, so `keyText([1])` and
`keyText(["1"])` are different keys.

```ts
keyText([1]);            // '[1]'
keyText(["EU", 2026]);   // '["EU",2026]'
```

## staticMethod:keyValues

- `type`: the entity type.
- `entity`: a record holding every key property.

Returns the key values in `type.key` order. Throws an `Error` when one is
missing or null, such as a new record before the server has assigned its key.

## staticMethod:keyFromText

- `text`: a [[type:KeyText]].

Returns the key values, for building a URL or a filter on the key. Throws a
`SyntaxError` for text that isn't JSON.

```ts
const [id] = keyFromText(selection.key.value!);
```

## type:KeyText

The text form of a [[type:KeyValues]]: a JSON array. Use it as a map key,
as a [[class:Selection]] key and with every store and context method. Make
it with [[staticMethod:keyText]] or [[staticMethod:keyOf]]; read it back
with [[staticMethod:keyFromText]].

## type:KeyValues

In the order of [[attr:EntityType.key]], in OData JSON form.

## class:RecordStore

[[class:DataContext]] makes one and owns it; you rarely construct one
(`new RecordStore(schema)`). Records are frozen. Each `(set, key)` has one
signal for the lifetime of the store, so a view can hold a record's signal
before the record arrives and after it's deleted.

A record's signal and the change listeners are updated in one batch, so
collections have placed or removed a record before any view reacts to either.

```ts
const stop = ctx.store.subscribe((change) => {
  if (change.origin.kind === "external") toast(`${change.set} ${change.key} changed elsewhere`);
});
```

## method:RecordStore.record

- `set`: the entity set; an unknown one throws a [[class:SchemaError]].
- `key`: the record's [[type:KeyText]].

Returns a read-only signal of the [[object:StoredRecord]]. Reading it inside
`effect` or `computed` follows the record's edits, its removal and its
arrival. It doesn't fetch anything; see [[method:DataContext.lookup]] for
that.

## method:RecordStore.get

The record now, without following it (the signal's `peek()`), or
`undefined` if it isn't stored. Use it in event handlers and other code that
shouldn't subscribe.

## method:RecordStore.put

- `set`: the entity set.
- `record`: the record, with its ETag and hidden fields.
- `origin`: where it came from ([[type:Origin]]).
- `fields`: optional; the `$select` it was read with.

Returns the record's key. Without `fields` the record replaces what was
stored. With `fields` it is merged over the stored record, so a narrow read
never blanks fields it didn't fetch; [[attr:StoredRecord.known]] then says
which fields are current. Throws when the set is unknown or a key property is
missing.

Data read or written through the context is stored for you. Call `put` for
records that arrive another way, such as a push from your own server, and
choose the origin that says where they came from.

## method:RecordStore.putAll

Same parameters as [[method:RecordStore.put]], with an array of records.
Returns their keys in order. Listeners hear each change only after every
record is in place, so a collection placing the first record sees the rest.

## method:RecordStore.remove

- `set`, `key`: the record.
- `origin`: where the removal came from.

Sets the record's signal to `undefined` and reports the change. Does nothing
when the record isn't stored.

## method:RecordStore.subscribe

- `listener`: called with each [[object:StoreChange]], synchronously, inside
  the batch that changes the record.

Returns a function that unsubscribes. A listener that writes to signals is
fine; one that awaits sees the batch already applied.

## attr:RecordStore.schema

The [[object:Schema]] the store keys records by.

## object:StoredRecord

What the store holds for each record, and what reads and writes resolve to.
All of it is frozen.

```ts
const stored = ctx.store.get("Projects", keyText([2]))!;
stored.entity.name;          // "Brand refresh"
stored.etag;                 // W/"…"
stored.hidden?.has("budget"); // true if the server hides the budget from this user
```

## attr:StoredRecord.entity

The record's properties in OData JSON form ([[type:Entity]]). A hidden field
holds `null` here, which means "not yours to see", not empty.

## attr:StoredRecord.etag

The version the server gave. Update and delete send it as `If-Match`.

## attr:StoredRecord.editLink

The edit URL the service sent (`@odata.editLink` or `@editLink`), as sent.
Update, delete, bound actions and reloads of the record go there instead of to
the key-convention URL. It must resolve inside the service root, by the rule
for continuation links; a link outside it fails the operation with an
[[class:ODataError]] (code `InvalidEditLink`, status 0) before anything is sent. An answer without an edit
link leaves the stored one in place after a save.

## attr:StoredRecord.known

Collections whose filter or sort reads a field outside `known` refresh rather
than place the record on stale data. Key fields are always known. Stored
fields count as current when the new read has the same ETag, or when the set
has no ETags at all.

## attr:StoredRecord.types

Optional readonly map of dynamic property names to their OData type annotations,
such as `{ LineTotal: "#Decimal" }`. `ODataSource` preserves these independently
of entity values. A calculated collection retains only its configured aliases'
annotations in its local result; these annotations never extend shared schema
or enter canonical records. Decimal and Int64 values remain exact strings.

## attr:StoredRecord.hidden

A record with hidden fields always has `known`, and a hidden field is never
in it, so collections, page rules and edit models treat the field as unknown
and never send its `null` back.

## object:StoreChange

What [[method:RecordStore.subscribe]] listeners receive. A record that is new
to the store has no `before`; a removed one has no `after`.

## attr:StoreChange.set

The entity set's name.

## attr:StoreChange.key

The record's [[type:KeyText]].

## attr:StoreChange.before

The record before the change; `undefined` when it wasn't stored.

## attr:StoreChange.after

The record after the change; `undefined` when it was removed.

## attr:StoreChange.origin

See [[type:Origin]].

## type:Origin

- `fetch`: a read. `collection` is the collection that fetched it, which
  doesn't re-place it. A record new to the store from another query is placed
  only where it's a loaded row, since the server's count already included it.
- `save`: a write through the context. `by` is the writer passed to
  `create`, `update` or `remove`, so an edit model can ignore the echo of its
  own save.
- `external`: someone else's change, reported with
  [[method:DataContext.reload]]. Edit models compare it with their unsaved
  values and raise a conflict where both changed a field.

Groups recount on `save` and `external`, not on `fetch`.

## Relationship-addressed reads

`Query.relationship` identifies an immediate navigation by parent `set`, complete
ordered `key` tuple and `navigation`. `Query.set` remains the target set used for
record identity and query-field validation. `ODataSource.query` requests
`ParentSet(key)/navigation` and preserves that address for subsequent pages.
Missing constraints never become unfiltered target-set requests.

The range argument accepts `signal`; the source forwards it to the transport
for the first request and continuations. Collections abort on query replacement,
refresh and final release, and retain generation checks so late transport answers
cannot enter the store even when a transport ignores cancellation.
`DataContext.release` now cancels pending reads as well as stopping synchronization.
Applications that share a relationship window between presentations must coordinate
its ownership and release it after the final consumer unmounts.

### Selecting related scalar fields

`Query.select` accepts to-one navigation paths such as `owner/name`. These are
compiled into `$expand=owner($select=name,id)` alongside the root `$select`.
Repeated navigation prefixes share one expansion, and keys are included at each
level. Returned selected scalars are stored under the same slash-separated property name
in each returned entity;
expanded records and undeclared child fields are not passed through as values.
A null relationship yields null selected fields. An omitted field remains unknown;
target hidden-field annotations mark the corresponding full path hidden.
To-many selected paths are rejected, since they do not describe one scalar value.

## class:Preferences

A person's remembered settings: small JSON values by key, read from memory and
kept in a store you can choose. The grid's views, a split's size, a sidebar's
folded groups and the conversation composer's mode are all preferences. Set a
`preferences` property on an element, or use `providePreferences(element,
preferences)` to share a store with its descendants. Elements without either
use the application default, which is this browser's `localStorage`
([[staticMethod:localPreferences]]) until you set one with
[[staticMethod:setDefaultPreferences]].

Make one with [[classMethod:Preferences.from]] over a [[object:PreferenceBackend]],
[[classMethod:Preferences.fromSync]] when the backend loads at once, or
[[classMethod:Preferences.memory]] for settings that last only as long as the page.

- Reads are synchronous and see every write at once, saved or not. They come
  from memory unless the backend offers `read`.
- A key's last write wins. Saves are serialised: one is in flight, and writes
  made meanwhile are coalesced into the next, so an older save never lands
  after a newer one. A save starts in a microtask, not inside `set`.
- A save that fails keeps its changes and sets [[attr:Preferences.error]]; the
  next change or [[method:Preferences.flush]] retries them.
- Values are JSON data: `null`, booleans, finite numbers, strings, arrays and
  plain objects. `set` stores a copy and `get` returns a copy. A property whose
  value is `undefined` is left out; `set(key, undefined)` removes the key;
  anything else (functions, symbols, bigints, `NaN`, infinities, cycles, class
  instances, `undefined` in an array) throws a `TypeError` and changes nothing.
  Values a backend returns that are not JSON data are ignored when it loads.

### Supplying your own store

Implement [[object:PreferenceBackend]] over any store, build the preferences
before the page mounts, and provide them on the root element. Optional: with
the [Tauri Store plugin](https://v2.tauri.app/plugin/store/) configured, load
the store before mounting the UI:

```ts
import { Preferences, type PreferenceBackend } from "@getaster/data";
import { providePreferences } from "@getaster/elements";
import { load } from "@tauri-apps/plugin-store";

const store = await load("preferences.json", { autoSave: false });
const backend: PreferenceBackend = {
  load: async () => Object.fromEntries(await store.entries()),
  async save(changes) {
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) await store.delete(key); else await store.set(key, value);
    }
    await store.save();
  },
};

const preferences = await Preferences.from(backend);
providePreferences(document.body, preferences);
```

IndexedDB works the same way: `load` reads every record into an object and
`save` writes or deletes the changed keys in one transaction. Throw or reject
from `save` when it fails; the preferences keep the changes and report the
error. Await `preferences.flush()` in the host's close flow before the window
closes. An element
inside the root uses these preferences; one with its own `preferences`
property uses that instead. [[staticMethod:setDefaultPreferences]] sets the
store for elements that find none, for an app without a root element to
provide it on.

Aster stores each value under a fixed key: `aster-grid:<name>`,
`aster-split:<name>`, `aster-sidebar:<name>` and
`aster-conversation:composer-mode`. To keep a person's existing settings,
read these keys with `localPreferences().get(key)` and store the values under
the same keys.

## classMethod:Preferences.from

Loads `backend` and resolves to preferences over it. Rejects when the backend's
`load` does.

## classMethod:Preferences.fromSync

As [[classMethod:Preferences.from]] for a backend whose `load` answers at once,
so the preferences are ready without waiting. Throws a `TypeError` when `load`
returns a promise.

## classMethod:Preferences.memory

Preferences with no backend: they last as long as the page, never error and
flush at once.

## method:Preferences.get

The stored value for `key`, or `undefined`, returned as a copy without
waiting. It includes writes not yet saved; for a key with no unsaved write it
uses the backend's `read` when there is one.

## method:Preferences.set

Stores `value` under `key`, replacing any earlier value, and schedules a save.
`undefined` removes the key. Throws a `TypeError` for a value that is not JSON
data, leaving the stored value as it was.

## method:Preferences.remove

Removes `key` and schedules a save. Does nothing for a key that is not stored.

## method:Preferences.flush

Resolves when every change made so far is saved, starting a save, or a retry
after a failure, if none is in flight. Rejects with the save's error when a
save fails, leaving the changes pending.

## attr:Preferences.error

A signal of the last save's failure, `undefined` while saves succeed. It clears
when a later save succeeds. Read it to show that settings are not being kept.

```ts
effect(() => { if (preferences.error.value) showBanner("Settings could not be saved."); });
```

## object:PreferenceBackend

The store behind [[class:Preferences]].

- `load()`: everything stored, as an object by key, or a promise of one. Called
  once, when the preferences are made.
- `save(changes)`: applies `changes`, an object whose values are a key's new
  value, or `undefined` to remove the key. May return a promise. Throw or reject
  when it fails; the preferences retry the same changes later. Calls never
  overlap. Each carries the latest unsaved value or removal for each key, and
  after a failure the next change or [[method:Preferences.flush]] retries
  unsaved work.
- `read(key)` (optional): the stored value for one key, synchronously. Offer it
  when other code can change the store behind the preferences' back, as with
  browser storage; a key with no unsaved change then reads from it instead of
  from memory. Without it, reads come from memory, which `load` filled.

## staticMethod:localPreferences

`localPreferences()` from `@getaster/elements` makes preferences over this
browser's `localStorage`. It is the application default until
[[staticMethod:setDefaultPreferences]] replaces it.
It reads and writes each value under its `aster-…` key in the form the
element stores it. It never throws: where storage is blocked it reads as empty
and its saves fail into [[attr:Preferences.error]]. A key with
no unsaved change reads storage as it is now, so values another tab or other
code wrote are seen.

## staticMethod:setDefaultPreferences

`setDefaultPreferences(preferences)` from `@getaster/elements` sets the
preferences used by elements that find none on themselves or an ancestor;
`undefined` returns to this browser's `localStorage`. Prefer
`providePreferences(element, preferences)`, which scopes preferences to an
element and everything inside it, and is how a root composition or workspace
supplies them.
