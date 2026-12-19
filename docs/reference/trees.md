# Trees

Records that point at a parent record of the same set, such as tasks with
subtasks or folders with subfolders, can be shown as a tree. Aster UI has one
data model for this and several views over it:

- [[class:Tree]] (in `@getaster/data`) is the model: one [[class:Collection]]
  per open level, the set of open folders, child counts, reveal, move and
  filtering that keeps the path to each match.
- A tree grid is an `aster-grid` with [[attr:Grid.tree]] set to a
  [[object:GridTree]]. It shows the whole tree as indented rows, with every
  grid feature except grouping: sorting, filtering, columns, editing, row
  controls and expansion.
- `aster-tree-navigator` ([[class:TreeNavigator]]) shows one level at a time
  and slides between levels. It suits a phone, where an indented tree is too
  narrow, and a "Move to…" dialog, where the person picks a new parent.
- `aster-tree-picker` ([[class:TreePicker]]) chooses a value from a tree in a
  form field or a list editor cell. A form picks it for a foreign key into a
  tree, and a list column takes a [[class:TreeChoices]] as its `options`.

The views load the same way: a level is a collection, so it loads by page and
follows the store's changes. When a record's parent changes, it leaves one
level and joins another, wherever it is shown.

### A tree grid

Give the grid a `tree` before it connects. The grid builds a `Tree` over its
set with its `base`, the view's filters and the view's sort, and exposes it as
[[attr:Grid.treeModel]].

- The first column indents each row by its level and has an opener on rows
  that have children. Child counts come from one grouped request per level; a
  row shows an opener until the counts say it has none.
- The table is a `treegrid`, and each row carries `aria-level`,
  `aria-posinset`, `aria-setsize` and, on folders, `aria-expanded`.
- In the first column, → opens a closed folder or moves to the first child of
  an open one, and ← closes an open folder or moves to the parent. In other
  columns the arrows move between cells.
- A filter, by default, shows each match with the path to it, opened. While
  the grid finds those paths the toolbar says "Finding where the matches
  are…"; with too many matches it says "Too many matches to show where they
  are. Narrow the filter." `filterMode: "strict"` instead hides any record
  that doesn't match, with everything under it.
- [[method:Grid.reveal]] opens the path to a record, loads levels until its row
  exists, selects it and scrolls it to the top: the way to support deep links.

With [[attr:GridTree.draggable]] on and a permitted move available,
the **Move** grip sits next to the tree chevron and follows the row's
indent.
Drag the grip or the row onto another row to move underneath it. With touch
or pen, hold still to lift. Activate the grip for **Move to…** to browse
destinations. For a nested row, choose **Move to top level** in the grip menu
or use **Drop at top level** in the toolbar while dragging.

To move a nested row up one or more levels, drag its grip left along the
same row. The vertical guide shows the new depth, and the label names the
destination. Release to move the row, or press Escape to cancel.

With [[attr:GridTree.reorder]], a drop near the edge of a sibling also
changes the order. An insertion line shows the new position. The grip menu
offers **Move up** and **Move down** when a neighbour is loaded. With
`reparent: false`, moves are limited to siblings.

While dragging, a translucent picture of the row follows the pointer,
above the finger on touch, with a label under it naming the destination.
The row stays faint in its place, and the target row or insertion line is
drawn over the picture. Over a target that would accept the row, the
picture's first column takes the indent the row would have there, with a
small guide at that level: one level in under a new parent, the same level
for a reorder, fewer levels when outdented or dropped at the top. A refused
target leaves the picture at its own indent. The other columns stay in
place. The picture is hidden from assistive technology.
After a drop, the picture stays where it was let go until the move is
saved and shown. A drop onto the current
parent leaves the row where it is. A refused or failed drop shows a toast.
Reparenting saves through [[attr:GridTree.saveReparent]] when supplied.
The built-in save uses [[method:Tree.move]]. After a successful save the
Grid opens the new parent and fires [[event:Grid.moved]].

The toolbar has Expand all and Collapse all in a tree grid, unless
[[attr:GridToolbar.expandAll]] is false. Expand all opens every folder on the
levels' loaded pages, up to `openLimit`; it announces when it stops there.
`autoOpen` opens a starting depth when the tree first builds, and the same
limit applies. `showOpener: false` removes the disclosure buttons while keeping
the indent; `folderIcon` and `nodeIcon` put a template before a folder's or a
leaf's title.

A tree grid can share a [[class:Selection]] over the same entity set to get
`cascadeSelection`. The selection's collection is a flat membership query for
the set (load it first, so its keys are known), not the grid's data binding:
the tree still owns its level collections. Choosing a row then applies to its
loaded descendants, and each ancestor is chosen only when all its loaded
children are; a folder with some chosen descendants shows a mixed checkbox in
[[attr:Grid.selectionColumn]]. Range selection doesn't cascade. For a tree
without a shared selection, the owned active-row selection still works.

### A tree navigator

The navigator shows the children of one node as a list. Each row has a choose
button, named by `chooseLabel` and the node's name ("Move under Write the
brief"), and, on folders, an open button that slides in the level below. A
breadcrumb, Back and Forward move between levels, and Backspace goes up one
level when focus isn't in a text input. After each move, focus goes to the
level's heading, so a screen reader says where the person is.

Choosing fires `choose` with the node's key, and Escape fires `cancel`; the
navigator doesn't close or change anything itself. `choosable` can refuse a
node with a reason (it stays openable), which is how a move dialog stops a
task being moved under itself.

### Example

A tree grid of tasks, with a Move to… dialog that uses a navigator over a
second tree limited to the task's project:

```ts
import { computed } from "@preact/signals-core";
import { html } from "lit-html";
import { keyText, Tree, type DataContext, type Entity, type KeyText } from "@getaster/data";
import type { Grid, GridTree, GridView } from "@getaster/elements";

declare const ctx: DataContext;

const TREE: GridTree = { parentField: "parentId", draggable: true };
const VIEW: GridView = { columns: [{ field: "title" }, { field: "due", width: 140 }], sort: [{ field: "id" }], filters: {}, frozen: 0 };

const grid = html`<aster-grid .ctx=${ctx} .set=${"Tasks"} .tree=${TREE} .view=${VIEW}
  .label=${"Tasks"} .editable=${true}></aster-grid>`;

async function moveDialog(task: Entity, grid: Grid) {
  const tree = new Tree(ctx, {
    set: "Tasks",
    parentField: "parentId",
    base: computed(() => ({ op: "eq", field: "projectId", value: task.projectId ?? null })),
    orderBy: computed(() => [{ field: "id" }]),
  });
  const key = keyText([task.id!]);
  const blocked = new Set([task.id, ...(await tree.descendants(key)).map((e) => e.id)]);
  return html`<aster-tree-navigator .tree=${tree} .label=${"Top level"} .chooseLabel=${"Move under"} .headingLevel=${3}
    .choosable=${(e: Entity) => (blocked.has(e.id) ? "A task can't move under itself or its own subtasks." : undefined)}
    @choose=${async (e: CustomEvent<KeyText>) => {
      await grid.treeModel?.move(key, e.detail);
      await grid.reveal(key);
      tree.dispose();
    }}
    @cancel=${() => tree.dispose()}></aster-tree-navigator>`;
}
```

### Limits

- The set needs a single-field key and a parent field holding that key; a
  `Tree` throws otherwise. A cycle in the parent links makes
  [[method:Tree.ancestors]] throw.
- A tree grid can't also be grouped, and a `page` feature doesn't page it:
  levels keep loading as their rows come into view.
- The tree's level page size and its match/open limits are host settings on
  [[object:GridTree]]; the navigator's own tree is configured through
  [[object:TreeOptions]].
- The navigator shows one level at a time. [[attr:TreeNavigator.search]]
  narrows the rows already loaded for that level; it does not query the server
  or walk the whole tree, so a node in a page not yet loaded is not found. It
  has no multi-select.

## object:GridTree

What [[attr:Grid.tree]] takes. It is passed to the [[class:Tree]] the grid
builds, together with the grid's `base` and the view's filters and sort.

```ts
const tree: GridTree = { parentField: "parentId", filterMode: "strict", draggable: true };
```

## attr:GridTree.parentField

A field of the set's entity type, such as `"parentId"`. Its value on a
top-level record is `rootValue`; on any other, the parent record's key. Moving
a row writes this field.

## attr:GridTree.rootValue

The `null` default applies only when the parent field's metadata gives no root
value: without `rootValue` here, the tree uses the field's own `rootValue`
from the metadata, else `null`. Set it when top-level records hold something
else, such as `0`.

## attr:GridTree.filterMode

`"keepAncestors"` (the default) shows every record that matches the view's
filters, plus the ancestors on the path to it, and opens those paths.
`"strict"` shows only matching records, and hides a parent that doesn't match
together with everything under it, even matching descendants. See
[[type:FilterMode]].

## attr:GridTree.draggable

`true` enables the grip, move menu and drag for supported operations.
Default off. Moves save immediately. A save callback can enable its
operation without enabling inline editing. An explicit
`policy.editable: false` vetoes all tree moves and hides the grip,
move menu and drop targets. `draggable`, `reparent` and `canMove`
can restrict moves further.

## attr:GridTree.reparent

`false` permits only sibling ordering through [[attr:GridTree.reorder]].
Default `true`. Changing a parent requires an editable Grid or
[[attr:GridTree.saveReparent]].

## attr:GridTree.dropOnLeaves

`false` accepts drops on folders and the top level only. Default `true`. A
drop on a known leaf is refused with a reason.

## attr:GridTree.canMove

`(move: GridTreeMove, tree: Tree) => string | undefined`. Return a reason to
refuse a move, or `undefined` to allow it. The grid checks while pointing at a
destination, while choosing in the menu, and again before saving. Keep the
callback synchronous and use loaded records through `tree.entity(key)`.

A reparent supplies `{ kind: "reparent", key, fromParent, toParent }`. A reorder
supplies `{ kind: "reorder", key, parent, anchor, position }`. Parent keys are
`undefined` at the top level. For example, a host can compare the top-level
ancestors of the source and destination and return a reason when they differ.
Enforce the same constraint on the server.

## attr:GridTree.reorder

`(move: GridTreeReorder) => Promise<void>`. This callback enables sibling
ordering. The move uses the sibling's key (`anchor`) and `position` of
`"before"` or `"after"`. Save the move to the data store and reject the
promise to report a failure. The grid refreshes the affected level on success.

Use a view sorted by the stored order and use `canMove` to refuse sibling
moves when the active sort or filter makes the placement ambiguous. Save
any changes to sibling positions together. YAML compositions can supply both
callbacks through a registered factory or input.

## attr:GridTree.saveReparent

`(move: GridTreeReparent) => Promise<void>`. Saves a parent change through
application code, such as a bound service action on a read-only set.
Without this callback, an editable Grid updates the parent field directly.
A configured callback owns the save. Reject its promise to report a failure.
The Grid reloads the moved record and refreshes the visible tree after success.
If that refresh fails, the Grid reports that the move was saved and the
view needs a refresh.

```ts
grid.tree = {
  parentField: "parentId",
  draggable: true,
  saveReparent: ({ key, toParent }) => moveCategory(key, toParent),
};
```

The Grid checks for invalid destinations before calling the callback.
The service action must enforce authorization and reject cycles when saving.

## type:GridTreeMove

What [[attr:GridTree.canMove]] receives: a `GridTreeReparent` or a
`GridTreeReorder`, told apart by `kind`.

## object:GridTreeReparent

A move to a new parent: `kind` is `"reparent"`, `key` is the row, and
`fromParent` and `toParent` are parent keys, `undefined` at the top level.

## attr:GridTreeReparent.kind

Always `"reparent"`.

## attr:GridTreeReparent.key

The key of the row that moves.

## attr:GridTreeReparent.fromParent

The key of the row's current parent, or `undefined` at the top level.

## attr:GridTreeReparent.toParent

The key of the new parent, or `undefined` for the top level.

## object:GridTreeReorder

A move among siblings: `kind` is `"reorder"`. The row `key` goes `before` or
`after` the sibling `anchor` under `parent`.

## attr:GridTreeReorder.kind

Always `"reorder"`.

## attr:GridTreeReorder.key

The key of the row that moves.

## attr:GridTreeReorder.parent

The key of the shared parent, or `undefined` at the top level.

## attr:GridTreeReorder.anchor

The key of the sibling the row is placed beside.

## attr:GridTreeReorder.position

`"before"` or `"after"` the `anchor`.

## attr:GridTree.autoOpen

How many levels below the top open when the tree first builds. Default `0`.
`1` opens the top level's folders, `2` also opens theirs, and so on. The work
stops at [[attr:GridTree.openLimit]] and at each level's first loaded page. The
initial open is asynchronous: the rows arrive as each level loads.

## attr:GridTree.showOpener

`true` (default) shows a disclosure button on folders. `false` removes the
buttons while keeping the level indent; Expand all and Collapse all still
work. A leaf has no opener either way.

## attr:GridTree.folderIcon

A template shown before a folder's title, such as a folder SVG. Default:
nothing. It is a lit-html `TemplateResult`, so it is JavaScript-only and not
carried by the YAML catalog. The icon is decorative; the title names the row.

## attr:GridTree.nodeIcon

A template shown before a leaf's title. Default: nothing, as
[[attr:GridTree.folderIcon]].

## attr:GridTree.cascadeSelection

`true` makes a pick apply to the row's loaded descendants, and settles each
ancestor on whether all its loaded children are chosen. Default `false`. It
needs a multiple shared [[class:Selection]] over the same set (a flat
membership collection, loaded first); range selections don't cascade. With
[[attr:Grid.selectionColumn]] a partly chosen folder shows a mixed checkbox.

## attr:GridTree.pageSize

Rows loaded per level. Default: the data core's 100. It reaches
[[attr:TreeOptions.pageSize]].

## attr:GridTree.matchLimit

Matches beyond this make keep-ancestors give up with its "too broad" message.
Default: the data core's 8000. It reaches [[attr:TreeOptions.matchLimit]].

## attr:GridTree.openLimit

Folders opened at most to show where matches are, and the bound on Expand all
and `autoOpen`. Default `200`. It reaches [[attr:TreeOptions.openLimit]].

## class:TreeNavigator

Tag: `aster-tree-navigator`. Bind `tree` to a [[class:Tree]]; everything else is
optional. The navigator reads the tree's levels with [[method:Tree.level]] and
doesn't change its open state, so it can share a tree with other views. Give
the navigator a tree of its own when it should start at the top regardless of
what is open elsewhere.

Structure and ARIA: a `section` named by `label` (or "Navigate"); Back and
Forward buttons; a breadcrumb `nav` named "Path", whose current item has
`aria-current="location"`; a heading (`role="heading"` at `headingLevel`) named
by the parent node, or by `label` at the top; and a list labelled by that
heading. The level's first page loads when it is shown and further pages as
the list scrolls near its end, with "Loading…", "Nothing here." and "20 of
85…" shown as status rows.

Keyboard: the buttons are in the Tab order; Escape fires `cancel`; Backspace
goes up a level unless focus is in an input or a text area. With
[[attr:TreeNavigator.search]], Escape first clears a non-empty search and only
then fires `cancel`.

Opening a level slides it in from the right and the old one out to the left,
in 240 ms; going back reverses it. Under `prefers-reduced-motion: reduce`
nothing moves.

Events: `choose` and `cancel`.

```ts
html`<aster-tree-navigator .tree=${tree} .label=${"All tasks"} .chooseLabel=${"Edit"}
  @choose=${(e: CustomEvent<KeyText>) => openEditor(e.detail)}></aster-tree-navigator>`;
```

## method:TreeNavigator.go

Use it to start the navigator somewhere other than the top, such as at a
task's current parent.

- `key`: the node whose children to show, or `undefined` for the top level.

Resolves once the path is known. It loads the node's ancestors with
[[method:Tree.ancestors]], then shows the level with the usual slide, forward
when the new path is at least as deep as the current one. It doesn't add a
Back step. Does nothing without a `tree`.

```ts
const nav = dialog.querySelector<TreeNavigator>("aster-tree-navigator")!;
await nav.go(task.parentId === null ? undefined : keyText([task.parentId]));
nav.focus();
```

## method:TreeNavigator.focus

Focuses the heading that names the level shown, which is also where focus goes
after every move. Call it after opening a dialog that holds the navigator.

## attr:TreeNavigator.tree

The [[class:Tree]] to navigate. Reactive. Default `undefined`, which renders
nothing. The navigator doesn't dispose the tree; the page does, when it is done
with it.

## attr:TreeNavigator.display

A field name of the tree's entity type. Default `""`, which uses the type's
title field from the metadata, or else the key field. A node not loaded yet
shows "…".

## attr:TreeNavigator.label

Also the navigator's accessible name, and the heading at the top level.
Default `""`, which names the navigator "Navigate" and its top level "Top
level".

## attr:TreeNavigator.choosable

A function from a node's record to a reason it can't be chosen, or `undefined`
when it can. A refused node keeps its open button, so the person can still go
below it; its choose button has `aria-disabled="true"`, the reason as its
tooltip, and pressing it does nothing. Called for each row on every render, so
it can read signals. Default `undefined` (every node can be chosen).

```ts
nav.choosable = (e) => (blocked.has(e.id) ? "A task can't move under itself or one of its own subtasks." : undefined);
```

## attr:TreeNavigator.path

Keys of the opened nodes, from the top level down to the parent of the level
shown; `[]` at the top. Read-only. It changes with every move, Back and
Forward, and reading it in a render or an effect follows it.

## attr:TreeNavigator.headingLevel

A number for `aria-level`, such as 3 inside a dialog whose title is a level 2
heading. Default `2`.

## attr:TreeNavigator.chooseLabel

The button's accessible name is this text and the node's name, so make it the
action: "Move under", "Edit". The visible button shows the node's name and an
icon. Default `"Choose"`.

## attr:TreeNavigator.search

Whether the bar carries a search field that narrows the rows of the level
shown. Default `false`, which draws no field. Matching is case-insensitive on
the row's displayed name and applies to the rows already loaded for that level;
scrolling to load further pages is unchanged, and the field clears when the
person moves to another level. While a search is active the list shows
"Nothing matches." when no loaded row matches, and the trailing "N of M…" row
is suppressed. `aria-label` names the field "Search" plus the navigator's
label. Reactive.

## event:TreeNavigator.choose

Fired when the person presses a node's choose button and `choosable` allows
it. The `detail` is the node's key ([[type:KeyText]]). It bubbles. The
navigator stays as it is; the page decides what happens next.

```ts
html`<aster-tree-navigator .tree=${tree}
  @choose=${(e: CustomEvent<KeyText>) => void moveUnder(e.detail)}></aster-tree-navigator>`;
```

## event:TreeNavigator.cancel

Fired on Escape anywhere inside the navigator, with no `detail`. When a search
field has text, the first Escape clears it instead. The navigator stops the
Escape key from reaching its ancestors, so an enclosing dialog doesn't see it:
close the dialog from this event.

```ts
html`<aster-tree-navigator .tree=${tree} @cancel=${() => dialog.close()}></aster-tree-navigator>`;
```
