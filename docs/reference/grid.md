# Grids

`aster-grid` shows the records of one entity set as a table that a person can
shape: sort, filter, group, hide, reorder, resize and freeze columns, save the
result as a named view, and edit rows in place. The page decides where the
data comes from, the starting view, and what a row can do. The same element
covers a handful of rows and 100,000: only the rows near the viewport are in
the DOM, and pages of rows load as they come into view.

This page covers the grid element, the view it is shaped by, and the objects
the page passes in for lookups, cell renderers, row menus, row controls and
expansion. A grid over a self-referencing set can also be a tree grid; that is
covered with the other tree views in [[group:trees]].

### Shared table and tile views

Bind the same [[class:Collection]] and [[class:Selection]] to a flat table and a
[[class:TileGrid]]. `ctx` must be the data context that owns the collection and
selection. The grid infers `set` from the binding. Both views read and update the
same selection, including pick order and its optional limit.

```ts
import { Selection } from "@getaster/data";

const records = ctx.collection({ set: "Devices", orderBy: [{ field: "name" }] });
const picks = new Selection(ctx.store, records, {
  multiple: true, ordered: true, maxOrdered: 3,
});
table.ctx = ctx;
table.collection = records;
table.selection = picks;
tiles.collection = records;
tiles.selection = picks;
tiles.virtualized = true;
```

The supplied collection's query wins on initial binding, including its filter,
sort and `$select`. Its existing filter becomes the base; table filter-row
criteria and `base` are additional constraints. Header sorts and filter edits
update that same collection. Showing a related scalar column adds its to-one navigation projection to the
same paged query. Other column layout changes do not change the query.
An external `setQuery` replaces the base, reflects its sort in the table and
clears the table's additional filter-row criteria. A query controlled by a signal
should have one owner: do not also write a conflicting query from that signal.

Detach the inactive view when switching paged views: one collection has one
active viewport/prefetch range. Keep the component instances to preserve their
column/filter UI and per-view scroll state. A borrowed collection is never
released on disconnect; its owner eventually calls `ctx.release(records)`.
Before removing an editable table, await [[method:Grid.finishEditing]]; false
means keep it visible with the draft/error. Expansion editors still use their
existing `collapse`/unsaved-change contract. The host owns the switch, saves
scroll offsets, and can transfer the active record using `activeKey`,
[[method:Grid.focusKey]] and [[method:TileGrid.focusTile]]. These focus methods
do not alter a shared selection. The large-device playground demonstrates this.

With a supplied selection, arrows move focus, Space selects/toggles, ordinary
click selects (ordered mode toggles), Ctrl/Meta-click toggles, and Shift-click/
Shift-arrow replaces the range with loaded keys between its endpoints. Ranges
never enumerate unknown pages. Ordered picks display ranks, expose Move earlier/
later buttons, and support Alt+Up/Down. Over-limit changes are rejected in full
and announced. F2 enters selection buttons on a read-only table; Shift+F2 does
so on an editable table, whose ordinary F2 retains inline editing. Escape
returns to grid navigation. Visible pick buttons also support touch.
[[attr:GridChrome.selectionPicks]] controls in-cell buttons, and
[[attr:Grid.selectionColumn]] gives selection a leading checkbox column.
[[attr:Grid.selectionAppearance]] chooses row or cell highlighting.

The borrowed binding supports flat rows. Grouped grids and an explicit
`collection` throw with tree or grouped data. A tree grid may share a
[[class:Selection]] over the same set (a flat membership query, not a data
binding) to enable cascade selection; its own rows still come from the tree's
level collections. A borrowed collection without a selection supports
navigation and editing without choosing records.

### Binding a grid

In its owned-data mode, a grid needs three things: a [[class:DataContext]] as `ctx`, an entity set
name as `set`, and a view. Without a `view`, the grid uses
[[staticMethod:defaultView]] for the set's entity type. Everything else is
optional.

The grid builds its query from the view with [[staticMethod:viewQuery]]: the
view's filters, inside the page's `base` criteria, and the view's sort. It
creates a [[class:Collection]] for that query with pages of 100 rows, and the
collection follows the view: a change of sort or filter replaces the rows and
scrolls back to the top.

Every property is backed by a signal. Setting one re-renders the grid, and
reading one inside an `effect` or another Aster element's render tracks it, so
`grid.selected` can drive a detail view. The exceptions are `tree` (read once,
when the grid first has a context and a set), `rules` and `rowMenu` (read when
a row starts editing or a menu opens), and `collection` and `treeModel`, which
are plain getters.

### Chrome and toolbar

The Sort, Filters, Advanced filter and Columns tools use distinct icons with
accessible names and hover text. Sort uses paired direction arrows; Advanced
filter adds adjustment marks beside its funnel to distinguish it from Filters.
Active filter counts and grouping summaries remain visible. Saved views retain
their text. Row controls use their `icon` with `label` as the
accessible name and hover text; use `actionIcons.edit` and `actionIcons.remove`
for those familiar actions. Keep confirmation dialogs explicit about the outcome.

A grid shows a toolbar — row count, Sort, Filters, Advanced filter, Columns
and Views — and a column header row. A host hides either with
`showToolbar: false` and `showHeader: false`; every grid keeps today's full
chrome by default. The structured objects are the contract and the `show*`
properties are sugar for them:

| Sugar | Sets in `chrome` | Default |
|---|---|---|
| `showToolbar` | `chrome.toolbar` | `true` |
| `showHeader` | `chrome.header` | `true` |
| `showFilterRow` | `chrome.filterRow` | `"auto"` |
| `showHeaderMenu` | `chrome.headerMenu` | `true` |
| `showPagingBar` | `chrome.pagingBar` | `true` |

`chrome.filterRow` is `"auto"` by default: the row shows when the view has
filters or the Filters button turned it on. `true` forces it open; `false`
removes it, and the Filters button with it. One object hides several surfaces:
`grid.chrome = { toolbar: false, header: false }`.

`chrome.headerMenu: false` removes each header's menu button and the header
row's Shift+F10 menu; the row menu's column submenu remains.

The toolbar's own controls are a `toolbar` object. These default to
`true`: `count`, `sort`, `filters`, `advanced`, `columns`, `views` (only shown
with `persist`), and `expandAll` (tree grids). `add` shows an Add button after Views, and
`extra` is a host view at the end of the toolbar; both default to nothing.
`toolbar` is object-only; hiding the toolbar is `showToolbar: false`.

A hidden header is visually hidden, not removed: its `columnheader` cells stay
in the accessibility tree, pointer and keyboard cannot reach it, and
`aria-rowcount` keeps counting the header row. A hidden toolbar keeps the row
count announced through a visually hidden live region described by the grid.
Hiding chrome never changes what the data allows.

```ts
grid.showToolbar = false;
grid.showHeader = false;
grid.chrome = { ...grid.chrome, filterRow: false };
grid.toolbar = { count: false, advanced: false, extra: html`<aster-command-bar …></aster-command-bar>` };
```

The data forms travel through the YAML composition catalog unchanged; `extra`
does not, because a template is a JS value:

```yaml
children:
  table:
    type: Grid
    props:
      showToolbar: false
      showHeader: false
      toolbar: { count: false, advanced: false }
```

### The view is data

A [[object:GridView]] holds everything the person can change: the columns in
display order (each a [[object:GridColumn]] with an optional pixel width and a
hidden flag), the sort keys, the filters by column, one optional grouping
field, and how many leading columns are frozen. The page gives the starting
view. The person's changes produce new view objects; the grid never mutates
the one it was given.

- With `persist`, the person's current view and their named views are kept in
  the grid's [[class:Preferences]] (this browser's local storage unless you
  supply another store), and a Views button appears in the toolbar.
- With `publish`, the view, the selected record and the total are published to
  the page scope, so page rules and other elements can read them.
- "Reset to the page's view" in the Columns and Views panels goes back to the
  first view the page gave.

A stored view is reconciled with the columns the page offers now: columns that
no longer exist drop out, new ones join at the end hidden, and filters, sort
keys and a grouping on missing columns are dropped. A change to the page's
columns therefore never breaks a saved view.

### Capabilities: what the page allows

Sorting, filtering, grouping, editing, selecting, column resizing, moving,
hiding and freezing are capabilities the page may restrict. Capability
configuration lives in [[object:GridPolicy]], keyed by
field name, and never in [[object:GridView]]: the view is the person's data,
so a saved view cannot carry another person's restrictions, and view
reconciliation stays blind to policy. The scalars are sugar for the
structured object, and the object is the documented form:

| Sugar | Sets |
|---|---|
| `grid.sortable = false` | `policy.sortable = false` |
| `grid.sortable = ["id", "createdAt"]` | that allowlist in `policy.sortable` |
| `grid.filterable = false` | `policy.filterable = false` |
| `grid.groupable = false` | `policy.groupable = false` |
| `grid.resizable = ["date"]` | that allowlist in `policy.resizable` |
| `grid.movable = false` | `policy.movable = false` |
| `grid.hideable = false` | `policy.hideable = false` |
| `grid.freezable = false` | `policy.freezable = false` |
| `grid.selectable = false` | `policy.selectable = false` |
| `grid.editable = true` | `policy.editable = true` |

A capability entry is a boolean, a list of field names, or a predicate
`(field) => boolean` in JavaScript. Composition catalogs carry the plain-data
forms (boolean or list); predicates stay JavaScript, as renderers do.
`editable` is also the switch that turns row editing on (default off); the
other entries default on and only take capability away. An effective
capability is a conjunction, in this order:

1. **Schema ceiling.** [[attr:EntitySet.nonSortable]] and
   [[attr:EntitySet.nonFilterable]] refuse sorting and filtering; computed and
   immutable fields remain read-only in an edit.
2. **Structural ceiling.** A lookup column sorts only when its related display
   path is known (see [[attr:GridColumn.sortField]]); a shared-data grid keeps
   flat rows and cannot group; a text field over 500 characters cannot group;
   the last visible column cannot be hidden; at least one visible column must
   stay unfrozen.
3. **Host policy.** The global entry, narrowed by `policy.fields[name]`.
   A field entry can only take away what the global entry permits.

A refused affordance hides or disables with a reason. A header whose column
cannot sort says why in its title and to assistive technology; the Sort panel
leaves out columns it cannot sort and names the reason on a stored sort it can
only clear; a filter cell that cannot filter says "Not filterable" with the
reason; the column menu disables Group by, Freeze, Move, Width and Hide with
the reason; the Columns panel disables the checkbox or move button that would
change a refused column; an edit attempt names the field the page refuses.

Policy drift is expected: a persisted view may sort, filter, group, hide or
freeze on a field the page now refuses. The stored view is never rewritten.
[[staticMethod:viewQuery]] leaves a refused sort or filter out of the derived
query, the grid leaves a refused grouping level out of the grouping model,
shows a column the page no longer allows hiding, and cuts the frozen run at
the first column it may not freeze. The grid announces the drop and shows a
dismissible note naming the field and the reason, outside the toolbar so
hiding the toolbar cannot hide it. When the page allows the field again, the
stored intent applies again. A dismissed note returns only when the set of
dropped entries changes.

### Features: how a permitted capability behaves

Policy says what may happen; `features` says how. A [[type:GridFeature]] is a
plain descriptor with no enabled flag — switching a capability off is policy's
job, and whether its chrome shows is chrome's. The list defaults to `[]`,
which keeps today's behaviour. One descriptor per kind is allowed.

| Descriptor | Options | Sugar | Default |
|---|---|---|---|
| `{ kind: "sort" }` | `multi` | `multiSort` | `multi: true` |
| `{ kind: "edit" }` | `mode`: `"row"` or `"cell"` | `editMode` | `"row"` |
| `{ kind: "select" }` | `appearance`, `column`, `deselectOnRepeat` | `selectionAppearance`, `selectionColumn` | `"row"`, no column, keep selection on repeat |
| `{ kind: "group" }` | `autoOpen` | — | `0` |
| `{ kind: "page" }` | — | — | off (infinite scroll) |

`multiSort: false` makes every sort action replace the sort instead of adding
a key, and removes "Add to the sort"; a view that already holds several keys
keeps them. A `page` descriptor switches the grid to paged loading and shows
the paging bar (see [[attr:GridChrome.pagingBar]]). The select descriptor's
`appearance` and `column` are covered with the selection properties.

```ts
grid.features = [{ kind: "sort", multi: false }, { kind: "edit", mode: "cell" }];
grid.multiSort = true; // sugar: removes the sort descriptor's multi: false
```

### Narrow widths

A grid responds to its own width, not the window's, at the library's
shared breakpoints:
**narrow** (560 px and below) and **medium** (840 px and below). Without
configuration, a grid at the narrow breakpoint draws each row as a card of
labelled values, and its frozen columns are those of the view at every width.

`responsive` changes either, per breakpoint. It is plain data and defaults to
`{}`, which keeps that behaviour.

| Entry | Option | Meaning | Default |
|---|---|---|---|
| `narrow` | `layout` | `"cards"`, or `"rows"` to keep the table and scroll sideways | `"cards"` |
| `narrow` | `frozen` | The most columns that stay frozen at the narrow breakpoint and below | the view's count |
| `medium` | `frozen` | The most columns that stay frozen at the medium breakpoint and below | the view's count |

`frozen` only lowers the view's count (`frozen` in the `GridView`), which is
the wide value; a person's own freezing is untouched, and a grid never freezes
more at a narrow width than at a wider one. A column released this way scrolls
with the others, and the divider moves to the last column still frozen. A cap of
`0` frees every frozen column. `narrowLayout` is sugar for
`responsive.narrow.layout`.

```ts
// Wide: the view's two frozen columns. Medium and phone: one. Phone: rows.
grid.responsive = { narrow: { layout: "rows", frozen: 1 }, medium: { frozen: 1 } };
grid.narrowLayout = "cards"; // sugar: back to cards, the caps stay
```

```yaml
children:
  comparison:
    type: Grid
    props:
      responsive:
        narrow: { layout: rows, frozen: 1 }
        medium: { frozen: 1 }
```

A composition that gives `narrowLayout` something other than `cards` or `rows`,
a breakpoint other than `narrow` or `medium`, a `layout` under `medium`, or a
`frozen` that isn't a non-negative integer fails validation with the file and
line. See the [grid at narrow widths](../playground/responsive-grid.html) example.

### What the person can do

- **Sort.** Pressing a header sorts by that column, ascending and then
  descending. Shift adds the column to the sort unless `multiSort` is off;
  with several keys each header shows its number. A change of sort is
  announced, such as "Sorted by Date, descending".
- **Column menu.** Each header has a menu button: a Sort group (Ascending,
  Descending, Not sorted, and "Add to the sort"), Group by, "Freeze up to"
  this column, Move and Width submenus, Hide, and Columns…. An action the
  page refuses stays in the menu, disabled, and says why.
- **Sort panel.** The toolbar's Sort button shows one row per sortable column.
  Its direction button adds the column to the sort, then reverses that column's
  direction; unsorted rows reveal it on hover (and always show it on touch). A ✕
  removes just that column and appears on sorted rows (on touch it is always
  present). Numbers beside the
  toggle show each key's priority when more than one is active. Choosing
  another column adds another key; Clear sorting starts over. Sorted columns
  that are hidden still get a row so the panel always shows the sort in use.
- **Columns chooser.** One ordered list contains every offered column, including
  hidden columns. Check a column to show it, or uncheck it to hide it without
  changing its position. Drag its handle to reorder, or focus the handle and
  press Alt+Up or Alt+Down. The grid keeps at least one column visible and
  respects the page's hiding and moving policies. Changes use the current view
  and its existing persistence behavior.
- **Move and resize.** Dragging a header moves its column; dragging its right
  edge resizes it (never under 48 px), and a double-click on the edge returns
  it to sharing the space.
- **Filter row.** The Filters button shows a row under the header. Booleans
  and fields with allowed values get a choice with "Any". A lookup column gets
  a multi-value picker, which makes an `in` filter. Text columns filter by
  "contains", ignoring case. Number and date columns take `5`, `>5`, `>=5`,
  `<5`, `<=5` or a range `1..3`, and dates also accept text such as
  `>=1 Oct 2026`, with a calendar button. Typing applies after a 300 ms pause,
  or at once on Enter or on leaving the input; text that doesn't parse shows a
  message and isn't applied. Turning Filters off clears every filter. A page's
  [[attr:Grid.filterOperators]] narrows the operators a field may use.
- **Group.** "Group by" from the column menu groups the rows by that field.
  Group rows show the value and a count from one grouped request; a group's
  rows load when it is opened. "Grouped by Status ✕" in the toolbar stops it.
- **Columns and Views panels.** Columns lists every column with a checkbox
  and up and down buttons. Views (with `persist`) lists the named views and
  saves the current one under a name.

The toolbar shows the row count as a polite live region: "1,204 rows",
"1,204 rows in 4 groups", "300+ rows" when the server gives no count, or
"About 12,000 rows" when the count is an estimate. Tree grids hide the count
by default. When enabled, it describes the top-level rows.

### Rows, cells and editing

A cell shows its field's value formatted by type: dates and timestamps as
dates, Booleans as "Yes" or blank, numbers aligned right. A value the server
hides from this person shows as "Hidden", never blank. Two properties change
what a cell shows:

- `lookups` shows a foreign key by a field of the related record (a person's
  name instead of `personId`), and makes the column's editor, filter and group
  labels use that name too.
- `fieldPresentation.fields[name].display` replaces the content of a column's cells with the page's own
  template.

With `editable`, Enter, F2 or a double-click edits a row in place. The row gets
an [[class:EditModel]] and each cell becomes the control the field's metadata
calls for. Enter saves, Escape reverts, and focus leaving the row saves it.
Only one row is edited at a time. With [[attr:Grid.editMode]] set to `"cell"`,
only the pressed cell becomes a control. `rules` adds page rules to the row being
edited, with the row published as `row` in a child scope.

A row can also expand into content the page supplies (`expansion`), and carry
floating buttons (`rowControls`). `rowMenu` adds the page's actions to the
context menu of a row.

### Presentation and appearance

`presentation` is the grid's one declarative home for per-column presentation
and for row and cell styling. The JS-only `fieldPresentation` callbacks
remain the escape hatch for content that needs code; presentation covers the
plain-data cases so they travel through YAML composition unchanged.

| Part | What it configures |
|---|---|
| `columns[field].title` | Header text, overriding the metadata title. The override is also used by menus, filters and messages. |
| `columns[field].align` | `"start"`, `"center"` or `"end"` for the header and cells; numeric columns default to the end. |
| `columns[field].valueMap` | Raw value → display text, optionally with a tone, classes and a status icon. |
| `columns[field].format` | A date (`medium`, `short`, `iso`) or number (decimal, integer, percent, currency) display format. |
| `columns[field].cellClass` | Classes for this column's cells: static, rules, or a JS-only predicate. |
| `rowClass` | Classes for every record row: static, rules, or a JS-only predicate. |
| `cellClass` | Classes for every record cell, before the column's own hook. |
| `hilites` | Status rules that add a tone and classes to rows or to one column's cells. |

Every part is optional. `{}` renders exactly as an unconfigured grid: metadata
titles, type alignment, allowed-value labels and default formatting.
Presentation changes display only: queries, sorting, filtering and CSV export
keep the raw typed values.

A class hook is one name, an ordered list mixing names and
`{ when?, test?, class }` rules, or a predicate. A rule's `when` is plain
data; `test` is the JS-only form for match logic, and the two combine with AND
when both are present. A JS-only predicate may also sit in the list, so a
static class, plain-data rules and code-only matching can coexist. The
composition catalog rejects functions, so a YAML configuration carries only
the static and rule forms.

A hilite has a `scope` (`"row"`, the default, or `"cell"`), a `field` (required
for cell scope and naming the column it marks), a plain-data `when`, a JS-only
`test`, a `tone` and extra `class`. Match operators are `eq`, `ne`, `lt`,
`lte`, `gt`, `gte`, `in`, `between` (an inclusive two-value range), `contains`,
`empty` and `notEmpty`. Numbers and numeric text compare numerically, so a
Decimal value stored as `"7.50"` meets a YAML threshold of `8`; text compares
lexically and case-insensitively for `contains`.

Styling composes deterministically. Classes accumulate in this order, with
duplicates removed: the grid `cellClass` hook, the column `cellClass` hook, a
value-map entry's class, then cell-scoped hilites in declared order. Rows get
the `rowClass` hook, then row-scoped hilites. A tone is a separate last-wins
choice: a value-map tone is the cell's base tone, and each matching hilite with
a tone replaces it. The result is `data-tone` on the row or cell, which the
theme styles; classes are added alongside the built-in `aster-grid-*` classes.
A row-scoped hilite marks the row, not its cells; a cell-scoped hilite marks
only the named column.

For content, a renderer wins, then a formatter, then a value-map entry, then a
lookup display or the formatted value. A value map is keyed by the raw value
written as text (`String(value)`, so `active`, `7.50` or `null`). Metadata
allowed values remain the base: an entry the map omits shows its allowed-value
label, and a value with neither keeps the default display text. A format
applies only to the matching field type and format kind; on another type it is
ignored. Alignment sets `data-align`; the CSS owns the text alignment.

### Labels and geometry

`labels` is one optional string bag for the grid's own text: toolbar and panel
labels, header and column-menu labels, paging counts, loading, error and empty
states, announcements, and the drift note. A missing entry keeps today's
string. `{name}` placeholders (`{count}`, `{field}`, `{page}`, …) are filled by
the grid; `GRID_LABEL_DEFAULTS` lists every key and its default. This is a
stopgap so a host can reword or translate the grid before a full i18n engine;
it carries no plural rules, number locale or text direction.

Geometry is CSS. A placement tunes component sizes with the published
[[constant:COMPONENT_VARS]] properties; the grid reads
`--aster-grid-header-height`, `--aster-grid-toolbar-height`,
`--aster-grid-row-min-height`, `--aster-grid-tree-indent` and
`--aster-grid-summary-height`. The first, row height and tree indent are
floors; toolbar and summary default to `auto`, following their content. The
grid also writes stable internal intent variables that a page may read but not
set: `--grid-columns` (the column track list), `--frozen-N` (each frozen
column's sticky offset), `--level` (a row's depth, zero-based) and
`--stack-grow` (stack growth intent).

For a list page with a toolbar above the Grid, give the parent a bounded block
size and use `grid-template-rows: auto minmax(0, 1fr)`. The Grid host takes the
remaining track and scrolls its rows internally. In a Composite placement,
`place("table", { fill: true })` fills that track. [Composite placement](composition.md)

Inside `.aster-app`, the Grid viewport contains scrolling on axes where it
has room to scroll. An axis with no scroll range passes scrolling to the
surrounding pane. Outside `.aster-app`, the default is the browser's `auto`
behaviour. Set `--aster-grid-overscroll` on the Grid or an ancestor to replace
the default. Use `auto` to let scrolling continue into the parent at the edges
of a Grid that scrolls internally.

```css
aster-grid.embedded-grid {
  --aster-grid-overscroll: auto;
}
```

The variable accepts CSS `overscroll-behavior` values, including two-value
forms such as `contain auto` to keep horizontal scrolling within the Grid and
allow vertical scrolling to continue. A parent pane that contains overscroll
can still stop scrolling before it reaches the page. With `auto`, browser
gestures such as pull-to-refresh may also reach the page. An invalid value
resolves to the CSS initial behaviour, `auto`.

### Keyboard and ARIA

The grid is one tab stop with `role="grid"` (or `treegrid` when grouped or a
tree). The active cell is its `aria-activedescendant`, and the row of the
active cell is the selection in owned-data mode. With a shared selection, focus
and picks are independent (see above).

| Where | Keys |
|---|---|
| Rows | Arrows move between cells; Page Up and Page Down move by a viewport; Home and End go to the first and last column, and with Ctrl or Cmd to the first and last cell; F2 edits; Enter edits, or expands the row when the grid has `expansion`; Shift+F10 or the Menu key opens the row menu |
| ↑ on the first row | The filter row when it shows, else the header |
| Header row | ← and →, Home and End; ↓ to the filter row, then the rows; Enter or Space sorts, Shift adds to the sort; Shift+F10 or the Menu key opens the column menu |
| Filter row | Enter or F2 goes into the filter; Escape there returns to its cell |
| Group row | → opens, ← closes, Enter or Space toggles |

Keys typed in a cell editor, a filter, an open panel, row controls or expanded
content belong to it. `aria-rowcount` is -1 while the total isn't known
exactly. Only the first sort key sets `aria-sort`.

When the grid itself is narrower than 560 px (a container query, not the
viewport width), each row is drawn as a card of labelled values unless
[`responsive`](#narrow-widths) keeps rows. It is the same element with the same
keys.

### Example

A grid of time entries: newest first, the date and person columns frozen, the
person and project shown by name, the person's view kept in the browser, and
rows editable with a rule that locks approved entries.

```ts
import { html, render } from "lit-html";
import type { DataContext, FieldRules } from "@getaster/data";
import type { GridView, Lookup } from "@getaster/elements";
import "@getaster/elements";

declare const ctx: DataContext;

const view: GridView = {
  columns: [
    { field: "date", width: 140 },
    { field: "personId", width: 150 },
    { field: "projectId" },
    { field: "hours" },
    { field: "status" },
  ],
  sort: [{ field: "date", descending: true }],
  filters: {},
  frozen: 2,
};

const lookups: Readonly<Record<string, Lookup>> = {
  personId: { set: "People", display: "name" },
  projectId: { set: "Projects", display: "name" },
};

const approved = { op: "eq", field: "row.record.status", value: "approved" } as const;
const rules: Readonly<Record<string, FieldRules>> = {
  hours: { readOnly: { when: approved, reason: "Approved time can't be changed." } },
};

render(
  html`<aster-grid .ctx=${ctx} .set=${"TimeEntries"} .view=${view} .lookups=${lookups}
    .label=${"Time entries"} .publish=${"time"} .persist=${"time"}
    .editable=${true} .rules=${rules} .empty=${html`No time entries match.`}></aster-grid>`,
  document.querySelector("main")!,
);
```

### Sorting, grouping and opening groups

A new sort, filter or grouping keeps the rows on screen, where they are,
until the first rows of the new result replace them; the grid is never empty
in between. The kept rows are inert: a click or a key does not reach them,
while the header, filter row and toolbar keep working, so a second sort can
follow at once. `aria-busy` is `true` meanwhile. After 400 ms the kept rows
dim. If the new query fails they go, and the failure shows. The new result
starts at the top with its first row active, as before.

Changes a person asks for show how the rows got where they are, where
motion is on (see [[staticMethod:motionAt]]):

- **A few nearby rows** that keep their order, as when a filter removes some
  of them, slide to their new places, and the new ones fade in.
- **A wholesale change,** where rows would cross each other's paths or most of
  what shows is new, as with most sorts and regroupings, crossfades: a
  picture of the previous rows dissolves into the new ones. With more than
  40 rows on screen the new rows fade in from the grid's background instead.
- **Opening a group or a tree node** makes room below it; the rows below
  slide down, and its rows fade in as they arrive. **Closing** it slides the
  rows below back up. Expand all opens nodes without motion.
- **A row the person saves into a new place,** because the edit changed what it
  is sorted by, slides there with its neighbours, and the keyboard stays on it.

With motion or without, a group that opens shows neither placeholders nor
its "Loading…" note for the first 400 ms, so rows that arrive by then
appear without a flash of loading. A slower load shows both after that, and
a failed one shows its Retry as soon as it fails.

The grid's own controls (the header, the column menu, the toolbar, group rows)
are deliberate. A page change counts when it is made inside
[[staticMethod:deliberate]]: `view` and `base` set inside it, or a
`setQuery` on the grid's shared collection.

```ts
import { deliberate } from "@getaster/data";

grid.view = { ...grid.view, groupBy: ["platform", "online"] };            // no motion
deliberate(() => { grid.view = { ...grid.view, groupBy: ["platform"] }; }); // animates
```

Without motion the rows still wait for their replacement, then appear at once.
Nothing else moves rows with motion: the first load, loading more rows while
scrolling, a refresh, and changes that arrive from elsewhere (another user, a
live feed, another view) appear in place without it, so a person reading the
grid is not pulled along. The changed values still flash. Motion never moves
focus, `aria-activedescendant` or the selection, and never scrolls. It uses the
`reorder` effect, so `grid.motion = { effects: { reorder: "off" } }` turns it
off for one grid.

### Limits

- Grouping supports ordered levels; self-referencing tree mode is separate.
  Text fields longer than 500 characters aren't offered for grouping. Group
  metadata loads completely per open branch; record pages and DOM stay bounded.
- Owned-data mode selects the active row. Supply `collection`/`selection` for
  explicit single/multiple/ordered picks. Borrowed bindings currently require flat
  rows; grouping/tree data remains owned by the grid.
- A lookup column sorts only when the entity type has a single-valued
  navigation whose one key field is that column; it then sorts by
  `<navigation>/<display>` on the server. Without one, the column doesn't sort.
- A lookup column's editor and filter load every record of the related set
  (500 per request) the first time either is used.
- `persist` restores stored views only when the page sets `view` before the
  grid connects. With no `view`, the grid falls back to the default view and
  nothing is read from or written to storage.
- Changing `set` on a live grid keeps the current view; give it a view for the
  new set too, or use a new element.
- Toolbar text and messages are in English, and counts are formatted with
  British English number formatting.

## class:Grid

A collection-backed table view with virtualized rows, filtering, sorting,
editing and grouping. Bind it to a shared [[class:DataContext]] so other views
can read the same records.

[Try the interactive Grid explorer](../examples/grid.html) ·
[Get started with a working example](../guide/getting-started.html) ·
[Connect a grid and form](../guide/connected-views.html) ·
[Open the project grid](../playground/first-grid.html)

Tag: `aster-grid`. Bind it with properties, not attributes: `ctx`, `set` and
optionally `view` are what it needs to show rows. The element renders nothing
until it has a context, a set and a view.

Events: `moved` (a row was dragged to a new parent in a tree grid). Everything
else the grid reports is through signals: `selected`, `expanded`, and what it
publishes with `publish`.

The topic above describes the toolbar, the header menu, the filter row and the
keyboard. Behaviour worth knowing when building a page on it:

- Rows load by page as they come into view, through [[method:Collection.view]].
  While one load is in flight, only the newest wanted range waits; ranges
  scrolled past are dropped. With a `page` feature the grid loads and shows one
  page at a time, and [[attr:GridChrome.pagingBar]] controls which.
- [[method:Grid.scrollToRow]] and [[method:Grid.scrollToCell]] reveal a position
  without moving focus or the active cell; [[method:Grid.focusIndex]] and
  [[method:Grid.focusKey]] make it active and focus the grid.
- Row heights are measured, so wrapped text and expanded rows work. When a
  measured height replaces the estimate above the viewport, the grid adjusts
  the scroll position so the rows on screen stay put. The grid applies resize
  notifications on the next animation frame so changes to visible rows and
  the viewport can settle without a resize observer loop.
- A new query (filter, sort, grouping or `base`) scrolls to the top and moves
  the active cell to the first row, unless it is in the header or filter row.
  `selected` keeps its key until the person moves.

```ts
import type { DataContext } from "@getaster/data";
import type { Grid } from "@getaster/elements";
import "@getaster/elements";

declare const ctx: DataContext;

const grid = document.createElement("aster-grid") as Grid;
grid.ctx = ctx;
grid.set = "Projects";
grid.label = "Projects";
grid.view = {
  columns: [{ field: "name" }, { field: "state" }, { field: "health" }],
  sort: [{ field: "name" }], filters: {}, frozen: 0,
};
grid.style.height = "300px";
document.body.append(grid);
```

## method:Grid.expand

Use it from a row control or a deep link. It needs `expansion` to be set.

- `key`: the row's key text, such as `"[42]"` (see [[type:KeyText]]).

Returns `true` when the row is open afterwards, including when it was already
open (focus then stays where it is). Returns `false` when there is no
`expansion`, the record isn't loaded in the store, `canExpand` refuses it, the
`limit` is reached (the toolbar and the live region say so), or, with `single`,
the row already open has unsaved changes. In that last case the open row shows
the unsaved-changes question and nothing else opens until it is answered.

On success, [[method:Expansion.content]] is called once to build the row's
editor, the key is appended to `expanded`, and focus moves to the content's
first field (or its first button), once it has rendered.

```ts
const edit: RowControl = { label: "Edit", icon: actionIcons.edit, run: () => grid.expand(row.key) };
```

## method:Grid.collapse

- `key`: the expanded row's key.
- `how`: `"ask"` (the default) asks first when the editor's `dirty` signal is
  true; `"discard"` calls the editor's `discard()` and closes; `"save"` awaits
  the editor's `save()` and closes only if it resolves to `true`.

Resolves to `true` when the row is closed, or wasn't open. Resolves to `false`
when the grid is asking (the row shows "This task has unsaved changes." with
Save, Discard and Keep editing, and focus moves to the question) or when the
save failed. Closing calls the editor's `dispose()`, removes the key from
`expanded`, and returns focus to the row's first control, or to the grid.

Escape calls `collapse(key)` with `"ask"`: inside expanded content, or on the
grid when the expanded row is the active one. A double-click on an expanded
row closes it when it has no unsaved changes, and does nothing when it has.

```ts
declare const icons: Record<"edit" | "save" | "cancel", TemplateResult>;

const controls = (row: RowState): RowControl[] =>
  row.expanded
    ? [
        { label: "Save", icon: icons.save, run: () => void grid.collapse(row.key, "save") },
        { label: "Cancel", icon: icons.cancel, run: () => void grid.collapse(row.key, "discard") },
      ]
    : [{ label: "Edit", icon: actionIcons.edit, run: () => grid.expand(row.key) }];
```

## method:Grid.reveal

Only for a tree grid (`tree` set). It calls [[method:Tree.reveal]], which opens
each ancestor and loads pages of each level until the row exists, then makes
the row active and scrolls it to the top of the viewport. In owned-data mode
this selects the row when selection is allowed. With a shared
[[class:Selection]], call `selection.select(key)` separately.

- `key`: the record's key.

Resolves to `false` in a grid without a tree, or when the record isn't in the
tree (filtered out, or not under its root). Use it for deep links and after
adding or moving a record.

```ts
const saved = await edit.save();
if (saved) {
  await grid.treeModel?.expand(parentKey);
  await grid.reveal(saved.key);
}
```

## method:Grid.focus

Focuses the grid's scrolling table, the element that holds the active cell,
rather than the custom element itself. `options` are passed on, such as
`{ preventScroll: true }`.

## attr:Grid.ctx

The [[class:DataContext]] the grid reads through: its collections, its record
store, and `ctx.lookup` for lookup columns. Required; until it is set the grid
renders nothing. Default `undefined`.

## attr:Grid.set

The name of an entity set in the context's schema, such as `"TimeEntries"`.
Required. When no `view` is set by the time the grid has a context and a set,
it takes [[staticMethod:defaultView]] of the set's type. Default `""`.

Set it once. Changing it on a live grid starts a new collection but keeps the
current view, which names the old set's columns.

## attr:Grid.base

[[type:Criteria]] combined (with `and`) beneath the view's filters, such as
"this project's entries only". The person can't see or remove it. Reactive: a
new `base` gives a new query and scrolls back to the top. Default `undefined`
(no limit).

In a tree grid it limits the whole tree, as [[object:TreeOptions]] `base`
does. Pass the consumed criteria of a [[class:SharedFilters]] here to make the
grid follow a page's shared filter.

```ts
html`<aster-grid .ctx=${ctx} .set=${"TimeEntries"} .base=${{ op: "eq", field: "projectId", value: 7 }}></aster-grid>`;
```

## attr:Grid.view

A [[object:GridView]]. The person's changes replace it with new objects, so
reading it gives the view as the person has shaped it. Reactive in both
directions: setting it re-renders the grid and re-queries.

Only the first view set becomes the Reset target; setting another later
changes the current view but not what Reset returns to. With `persist`, set
`view` before the grid connects so the stored view can be reconciled against
it (see `persist`). A view the page sets after the grid connects replaces the
person's view, and is then stored as their current one.

Default `undefined`: the grid then uses [[staticMethod:defaultView]].

## attr:Grid.label

The grid's accessible name (`aria-label` on the table), and the start of the
toolbar's name ("Time entries view"). Give every grid one. Default `""`.

## attr:Grid.chrome

A [[object:GridChrome]]: which chrome the grid shows. Every field is optional
and uses its documented default when omitted. Default `{}`. Setting it
re-renders the grid and moves the active cell off a row that was hidden.

```ts
grid.chrome = { toolbar: false, header: false, filterRow: "auto", pagingBar: true };
```

## object:GridChrome

The chrome shown by a grid, as one structured object. The `show*` properties
are sugar for its fields: `showToolbar`, `showHeader`, `showFilterRow` and
`showPagingBar` write here, and reading them reports `true` unless the field
is `false`.

## attr:GridChrome.toolbar

Whether the toolbar above the table is rendered. Default `true`. When hidden,
flat grids and tree grids with an enabled count announce it in a visually
hidden live region.

## attr:GridChrome.header

Whether the column header row is shown. Default `true`. `false` hides it
visually while keeping the row, its `columnheader` cells and the row-count
arithmetic in place; pointer and keyboard cannot reach it.

## attr:GridChrome.filterRow

`"auto"` (default) shows the filter row when the view has filters or the
Filters button turned it on. `true` always shows it; `false` removes it and
hides the toolbar's Filters button. Hiding the row does not clear filters.

## attr:GridChrome.headerMenu

Whether each header shows its menu button. Default `true`. `false` removes the
button and the header row's Shift+F10 / Menu key route to the column menu; a
column's options are still reachable from a row's context menu. The rest of
the header stays: sorting, dragging and resizing are independent capabilities.

## attr:GridChrome.pagingBar

Whether the paging bar is shown. Default `true`. The bar appears only in paged
mode — when [[type:GridFeature]] has a `page` descriptor and the grid is flat;
without one the grid loads rows as they scroll and renders no bar. Hiding the
bar does not leave paged mode: one page at a time still loads and shows.

## attr:GridChrome.selectionPicks

Shows in-cell pick buttons for a shared [[class:Selection]] when selection is
allowed and the leading checkbox column is off. Single-selection tree grids
default to row highlighting without pick buttons. In forced colours, an outline
marks the selection. Flat grids and trees with
multiple selection keep their pick buttons by default. Set `selectionPicks: true`
to show the buttons in a single-selection tree, or `false` to hide them on any
grid. Row click, Space and programmatic selection still work when the buttons
are hidden. The leading checkbox column is configured separately through
[[attr:Grid.selectionColumn]].

## attr:Grid.toolbar

A [[object:GridToolbar]]: which controls the toolbar renders. Every field is
optional. Most default to `true`; `extra` defaults to nothing. Object-only —
there is no boolean form; hide the toolbar with `showToolbar` or
`chrome.toolbar`. Reactive. Default `{}`.

```ts
grid.toolbar = { count: false, advanced: false, views: false };
```

## object:GridToolbar

The controls shown in a grid's toolbar.

## attr:GridToolbar.count

Show the count in the toolbar. The default is `true` for flat grids and
`false` for tree grids. Use `count: true` to show a count such as
“3 rows at the top level” in a tree. It counts roots under the current
filter. Opening a branch leaves that number the same.

Use `count: { text: "7 queues total" }` to show a count that the host already
knows. This is display text. The grid continues to calculate paging and
accessible row positions from its own rows. The same shape works in YAML.
With either count option enabled, a tree search that keeps ancestors shows
its match count in this slot. Ancestors shown only for context do not count.

## attr:GridToolbar.sort

Show the Sort panel button. Default `true`. Hiding it does not remove header
sorting.

## attr:GridToolbar.filters

Show the filter-row toggle. Default `true`. It is omitted when
`chrome.filterRow` is `false`.

## attr:GridToolbar.advanced

Show the advanced filter button and its dialog. Default `true`.

## attr:GridToolbar.columns

Show the Columns panel button. Default `true`.

## attr:GridToolbar.views

Show the Views panel button. Default `true`; the button appears only with
`persist`, as before.

## attr:GridToolbar.expandAll

Show Expand all and Collapse all in a tree grid. Default `true`; a flat grid
never shows them. Expand all opens every folder on the levels' loaded pages up
to [[attr:GridTree.openLimit]] and says when it stops there.

```ts
grid.toolbar = { expandAll: false };
```

## attr:GridToolbar.add

Set `{ label, run, opensDialog? }` to show a plus button after **Views**.
Use a specific accessible label such as **Add queue**. The `run(opener)`
callback receives the button so a dialog can return focus to it.
Set `opensDialog: true` when the action opens a dialog. Omit the option
when addition is unavailable. YAML compositions can supply the handler
through an input or a registered factory.

## attr:GridToolbar.extra

A host [[type:View]] placed at the end of the toolbar, after the built-in
controls, such as an `aster-command-bar` built from the grid's `view`,
`selected` and `activeKey`. It follows the existing `empty` and `fieldPresentation`
hook pattern; function values are JS-only, so the YAML catalog does not carry
it. Default: nothing.

## attr:Grid.showHeader

Sugar for `chrome.header`. Default `true`; `false` visually hides the header
row while keeping it in the accessibility tree (see
[[attr:GridChrome.header]]).

## attr:Grid.showToolbar

Sugar for `chrome.toolbar`. Default `true`; `false` hides the toolbar and keeps
the row count announced (see [[attr:GridChrome.toolbar]]).

## attr:Grid.showFilterRow

Sugar for `chrome.filterRow`. `false` removes the filter row, `true` forces it
open, and the default `"auto"` follows filters (see
[[attr:GridChrome.filterRow]]). Reading it returns `false` only when the row is
off.

## attr:Grid.showHeaderMenu

Sugar for `chrome.headerMenu`. Default `true`; `false` removes the per-header
menu button and the header's keyboard menu (see
[[attr:GridChrome.headerMenu]]).

## attr:Grid.filterOperators

Per-field operator allowlists for filtering, by column field, default `{}`.
Each list narrows the operators the field's metadata offers; it can never add
one. The filter row refuses a cell whose control needs an operator the page
does not allow, and reports an operator typed into a number or date cell that
the page refuses. The advanced filter dialog offers only the listed operators,
and refuses to apply a saved expression that uses another.

```ts
grid.filterOperators = { hours: ["gt", "ge", "le"], note: ["startswith"] };
```

[[attr:FilterBuilder.operators]] carries the same hook to a standalone dialog.
The advanced filter lists only the fields the grid may filter; see
[[attr:FilterBuilder.fields]].

## attr:Grid.columnMenu

A function from a column's field name to [[type:MenuItem]]s, shown before the
built-in column options in the header menu, the keyboard menu and a row
menu's column submenu. It is called each time a menu opens. Default: a
function returning no items. Follows the [[attr:Grid.rowMenu]] pattern, so
function values are JavaScript-only and the YAML catalog does not carry them.

```ts
grid.columnMenu = (field) => [
  { label: `Copy ${field} name`, run: () => void navigator.clipboard.writeText(field) },
];
```

## attr:Grid.showPagingBar

Sugar for `chrome.pagingBar`. Default `true`; the bar is rendered only in
paged mode (see [[attr:GridChrome.pagingBar]]).

## attr:Grid.publish

With a name, the grid publishes these values to its [[class:PageScope]] under
that name, and withdraws them when it disconnects:

| Value | What |
|---|---|
| `key` | The selected record's key text |
| `selected` | The selected record, live from the store, typed by the set's entity type |
| `any` | Whether a row is selected |
| `view` | The current [[object:GridView]] |
| `total` | The row count, or `undefined` until known |

With a shared selection, `keys`, `records`, `count` and `many` are also published,
and `key`/`selected` are the first pick rather than the active row. Hidden markers
follow that selected record. Detaching withdraws these values, allowing the
alternate tile view to publish under the same key.

A page rule can then read `time.selected.status` or `time.total`. The name also
labels the rules of an edited row (`<publish>.row`) in explanations. Nothing is
published without a page scope above the grid. Default `""` (nothing
published).

```ts
import { effect } from "@preact/signals-core";
import { provideScope } from "@getaster/elements";

provideScope(page, scope);
render(html`<aster-grid .ctx=${ctx} .set=${"TimeEntries"} .publish=${"time"} .label=${"Time"}></aster-grid>`, page);
const status = scope.value("time.selected.status");
effect(() => console.log("Selected entry is", status.value));
```

## attr:Grid.persist

With a name, the grid keeps the person's current view and their named views in
its [[attr:Grid.preferences]] under the key `aster-grid:<name>`, and shows the
Views button. The stored views are read when the grid connects, reconciled with
the columns of the page's view, and written whenever the view or the named
views change. Where the store can't save, the view still applies until the page
closes. Default `""`.

Use a name that is unique per grid on the site. With the default store, which is
this browser's `localStorage`, views are per browser, not per user account.

The stored view is restored only when the page has set `view` before the grid
connects; with no `view`, `persist` reads and writes nothing.


## attr:Grid.preferences

The [[class:Preferences]] that `persist` reads and writes. Unset, the grid uses
the nearest preferences provided on it or an ancestor with
`providePreferences(element, preferences)`, and otherwise this browser's
`localStorage` ([[staticMethod:localPreferences]]), under the key
`aster-grid:<name>`. Setting it re-reads the stored views from the new
store. A JavaScript object, so it is not part of a YAML composition's plain
data: a composition receives one as a registered instance. See
[[class:Preferences]] for supplying your own store.

## attr:Grid.lookups

A record from a column's field name to a [[object:Lookup]]. For each lookup
column:

- The cell shows the related record's `display` field, fetched through
  [[method:DataContext.lookup]], with a placeholder until it arrives.
- An edited row's cell is a picker over the related set.
- The filter row offers a multi-value picker, which filters with `in`.
- Group rows show the related name; no value shows as "None".
- The column sorts by the related field when the entity type has a
  single-valued navigation whose key is this column, and doesn't sort
  otherwise.

Reactive. Default `{}`.

```ts
grid.lookups = {
  personId: { set: "People", display: "name" },
  projectId: { set: "Projects", display: "name" },
};
```

## attr:Grid.rowMenu

A function from a row's record and key to [[type:MenuItem]]s. Right-click,
Shift+F10 or the Menu key opens a menu with these items first, then a
separator and the active column's options as a submenu ("Hours column"). On a
row that isn't loaded yet, only the column's options show. It is called each
time the menu opens. Default: a function returning no items.

```ts
grid.rowMenu = (entity, key) => [
  ...(entity.status === "draft"
    ? [{ label: "Submit", run: () => void ctx.update("TimeEntries", key, { status: "submitted" }) }]
    : []),
  { label: "Delete entry", run: () => void ctx.remove("TimeEntries", key) },
];
```

## attr:Grid.tree

A [[object:GridTree]]. Set it before the grid connects: it is read once, when
the grid first has a context and a set, and the grid then builds a
[[class:Tree]] over the set with the view's filters and sort and the grid's
`base`. Setting it later has no effect. Default `undefined` (a flat grid).

See [[group:trees]] for how a tree grid behaves.

```ts
html`<aster-grid .ctx=${ctx} .set=${"Tasks"} .tree=${{ parentField: "parentId", draggable: true }}
  .editable=${true} .label=${"Tasks"}></aster-grid>`;
```

## attr:Grid.treeModel

The [[class:Tree]] a tree grid built, or `undefined` in a flat grid and before
the grid has a context and a set. Use it to open, close, move or list records
in the tree the grid shows: [[method:Tree.expand]], [[method:Tree.move]],
[[method:Tree.descendants]]. Read-only, and a plain getter, not a signal. The
grid disposes the tree when it disconnects.

```ts
await grid.treeModel?.move(taskKey, newParentKey);
await grid.reveal(taskKey);
```

## attr:Grid.rowControls

A function from a [[object:RowState]] to the row's [[object:RowControl]]s.
It runs while the grid renders, so the controls follow the row's state and
any signal the function reads. Return `undefined` to use Grid's defaults
or return an empty array to hide the controls on that row. Leaving the
property unset uses the defaults on every row.

Grid's default is **Close details** on an expanded row. When the editor
supplies `dirty`, `save` and `discard`, a dirty row shows **Save**,
**Revert changes** and **Cancel**. Save closes after a successful write.
Revert calls `discard` and leaves the row open. Cancel calls `discard` and
closes the row. The controls wait for a pending save.

The buttons sit in a cell of their own after the last column. They show on
hover, on the selected row and on the active row. With a mouse, hovering
another row hides the selected row's, unless it's expanded or holds keyboard
focus. Each is named by its
`label`. Only the active row's buttons are in the Tab order: Tab reaches them
from the grid, ← and → move between them, and Escape returns to the grid. A
click on a control doesn't select or expand the row.

```ts
grid.rowControls = (row) => {
  if (row.expanded) return undefined;
  return locked.value
    ? [{ label: "View", icon: icons.view, run: () => grid.expand(row.key) }]
    : [{ label: "Edit", icon: actionIcons.edit, run: () => grid.expand(row.key) }];
};
```

## attr:Grid.expansion

An [[object:Expansion]]. With it, a double-click or Enter on a row expands it,
and a double-click on an expanded row with no unsaved changes closes it,
instead of editing it in place (F2 still edits when `editable`), and
[[method:Grid.expand]] works. The content spans every column under the row.
Several rows can be open unless `single` or `limit` says otherwise. Default
`undefined`.

```ts
grid.expansion = {
  noun: "task",
  limit: 3,
  content: (row) => taskEditor(ctx, row.key, row.entity),
};
```

The content need not be an editor. A detail row, such as a fund's benchmarks
in a nested grid, gives only `view`, and `dispose` to release what it made:

```ts
grid.expansion = {
  noun: "fund",
  content: (row) => {
    const benchmarks = ctx.collection({ set: "Benchmarks", filter: { op: "eq", field: "fundId", value: row.entity.id } });
    return {
      view: html`<aster-grid .ctx=${ctx} .collection=${benchmarks} .label=${"Benchmarks"} .view=${benchmarkView}></aster-grid>`,
      dispose: () => ctx.release(benchmarks),
    };
  },
};
```

## attr:Grid.expanded

A read-only signal of the expanded rows' keys, oldest first. Read
`grid.expanded.value` in a render or an effect to follow it, for example to
mark open rows elsewhere on the page or to keep a URL in step.

```ts
effect(() => {
  const open = grid.expanded.value;
  document.title = open.length ? `Tasks (${open.length} open)` : "Tasks";
});
```

## attr:Grid.policy

The page's capability configuration, as [[object:GridPolicy]], default `{}`.
Keyed by field name, never stored in the view. Policy narrows what the schema,
the grid's structure and page rules allow; `editable` is also the switch that
enables row editing, default off. See
[Capabilities: what the page allows](#capabilities-what-the-page-allows) for
the precedence order, the drift behaviour and the sugar table.

```ts
grid.policy = {
  sortable: ["date", "hours"],
  filterable: (field) => field !== "note",
  editable: true,
  selectable: false,
  fields: { status: { editable: false } },
};
```

```yaml
table:
  type: Grid
  props:
    policy:
      sortable: [date, hours]
      editable: [hours]
      selectable: true
      fields:
        status: { editable: false }
    # Scalar sugar for a single entry:
    filterable: [status, note]
```

## attr:Grid.sortable

Sugar for `policy.sortable`. `false` removes sorting from every column,
an array lists the columns that may sort, and a predicate decides per field.
Default: sorting is allowed (subject to the schema and structure).
`grid.sortable` reads the policy entry back; a predicate reads back as `true`.
Composition catalogs accept the boolean and array forms only.

```ts
grid.sortable = ["date", "hours"];
```

## attr:Grid.filterable

Sugar for `policy.filterable`. `false` removes filtering from every column and
disables the Filters and Advanced filter buttons; an array or predicate limits
the filter row per field, with the refusal shown in each cell. Default:
filtering is allowed (subject to the schema). Composition catalogs accept the
boolean and array forms only.

```ts
grid.filterable = (field) => field !== "note";
```

## attr:Grid.groupable

Sugar for `policy.groupable`. `false` removes grouping from every column,
an array lists the columns that may group, and a predicate decides per field.
The column menu's Group by is then disabled with the reason, and a grouping
the view already stores is left out of the model and reported by the drift
note. A grid over a shared collection or a tree grid cannot group whatever
the policy says. Default: grouping is allowed.

```ts
grid.groupable = ["status", "personId"];
```

## attr:Grid.resizable

Sugar for `policy.resizable`. `false` removes every header resize handle and
disables the Width submenu with the reason; an array or predicate limits it
per column. A stored width is kept. Default: every column can be resized.

```ts
grid.resizable = ["date", "hours"];
```

## attr:Grid.movable

Sugar for `policy.movable`. `false` stops header drag-to-move and disables the
Move submenu and the Columns panel's arrows with the reason; an array or
predicate limits it per column. Other columns may still be moved around a
refused one. Default: every column can be moved.

```ts
grid.movable = (field) => field !== "personId";
```

## attr:Grid.hideable

Sugar for `policy.hideable`. `false` disables Hide and the Columns panel
checkbox with the reason; an array or predicate limits it per column. The last
visible column can never be hidden. A column a saved view hides while the page
refuses hiding is shown, and the drift note names it. Default: every column
can be hidden.

```ts
grid.hideable = ["note", "status"];
```

## attr:Grid.freezable

Sugar for `policy.freezable`. `false` disables "Freeze up to" with the reason;
an array or predicate limits it per column. Freezing through a column freezes
every visible column before it, so all of them must be freezable. At least one
visible column stays unfrozen. A stored frozen run is cut at the first column
the page refuses, and the drift note names it. Default: every column can be
frozen.

```ts
grid.freezable = ["date", "personId"];
```

## attr:Grid.features

How permitted capabilities behave, as [[type:GridFeature]] descriptors.
Default `[]`, which keeps today's grid. Object-only list; the matching
properties (`multiSort`, `editMode`, `selectionAppearance`,
`selectionColumn`) are sugar for one descriptor each. A feature never grants
a capability policy refuses.

```ts
grid.features = [{ kind: "sort", multi: false }, { kind: "page" }];
```

## type:GridFeature

One descriptor: how a capability behaves, never whether it is enabled.

- `{ kind: "sort", multi?: boolean }`: whether Shift adds another sort key,
  default `true`.
- `{ kind: "edit", mode?: "row" | "cell" }`: edit a whole row or one cell,
  default `"row"`.
- `{ kind: "select", appearance?: "row" | "cell", column?: boolean, deselectOnRepeat?: boolean }`.
  Set `deselectOnRepeat: true` on a grid bound to a single [[class:Selection]]
  with `fallback: false`. Click the selected row or its selection control,
  or press Space on the focused selected row, to clear the selection.
  Keyboard focus stays on the row. The option defaults to `false`.
- `{ kind: "group", autoOpen?: number }`: open the first `autoOpen` top-level
  groups in query order after a new grouping model loads. Set it before the
  grid applies the grouping. The count must be a non-negative integer and
  defaults to `0`. Nested groups start collapsed. Refreshing, sorting or
  filtering an existing grouping does not repeat the initial opening.
- `{ kind: "page" }`: load and show one page at a time instead of scrolling
  through the set, with the paging bar [[attr:GridChrome.pagingBar]] controls;
  [[attr:Grid.pageSize]] sets its size. Flat grids only; a grouped or tree
  grid keeps loading by viewport.

```ts
const features: GridFeature[] = [
  { kind: "sort", multi: false },
  { kind: "edit", mode: "cell" },
  { kind: "select", appearance: "cell", column: true, deselectOnRepeat: true },
  { kind: "page" },
];
```

## attr:Grid.multiSort

Sugar for a `sort` feature's `multi`; default `true`. `false` makes a header
press, a column-menu action and the Sort panel's direction button replace the
sort rather than add a key, and removes "Add to the sort". It does not rewrite
a view that already holds several keys.

```ts
grid.multiSort = false;
```

## attr:Grid.editMode

Sugar for an `edit` feature's `mode`: `"row"` (default) edits the whole row as
described in [[attr:Grid.editable]]; `"cell"` turns only the pressed cell into
a control. Enter saves, Escape reverts, and focus leaving the row saves. A
cell the page or the metadata refuses starts nothing in cell mode, and the
row's refusal note names only the field being edited. In a tree grid, row
dragging also needs `"row"` mode.

```ts
grid.editable = true;
grid.editMode = "cell";
```

## attr:Grid.selectionAppearance

Sugar for a `select` feature's `appearance`; default `"row"`. `"row"`
highlights a selected record across the row. `"cell"` leaves the row plain and
marks the selected record's cell in the active column, so a screen of dense
values keeps its banding. Selection semantics do not change: the row still
carries `aria-selected`, and the keyboard and [[class:Selection]] pick order are
the same.

```ts
grid.selectionAppearance = "cell";
```

## attr:Grid.selectionColumn

Sugar for a `select` feature's `column`; default `false`. `true` adds a leading
checkbox column. With a shared multiple [[class:Selection]], the header is a
select-all for the loaded rows: checked when every loaded row is chosen, mixed
when some are, and clearing it keeps picks on rows that aren't loaded. Each
row's checkbox toggles that record, names it, and shows its ordered position
when the selection is ordered. With an owned or single selection the column
shows which row is chosen; the header has nothing to select in bulk. The
column is a fixed 44 px at the left of a table. In narrow cards the checkbox
sits beside the first field. The column lives outside [[object:GridView]], so
saved views contain only data columns.

```ts
grid.selectionColumn = true;
```

The row checkbox is pointer-first: Space and Ctrl/Meta-click on the grid remain
the keyboard routes, and F2 enters the checkbox for a shared selection. Tab
reaches the header checkbox, and Space selects or clears the loaded rows.

## object:GridPolicy

What the page allows, by capability and field. Entries are a boolean, a list
of field names, or a predicate. The capability entries are `sortable`,
`filterable`, `groupable`, `resizable`, `movable`, `hideable`, `freezable`
`summarizable`, `discoverable` and `editable`; `selectable` is a plain boolean because selection has no field
dimension. A `fields` entry narrows the global entry for one field and can
never widen it.

```ts
const policy: GridPolicy = {
  sortable: true,
  filterable: ["status", "note"],
  groupable: ["status"],
  resizable: ["date"],
  movable: false,
  hideable: ["note"],
  freezable: ["date"],
  editable: ["hours"],
  selectable: true,
  fields: { hours: { sortable: false }, status: { editable: false } },
};
grid.policy = policy;
```

`summarizable` is shared with navigator summary authoring. A global permission
can be narrowed with `fields[name].summarizable`; use `fields.$count` to control
row counting separately. For example:

```ts
grid.policy = { summarizable: true, fields: { secret: { summarizable: false } } };
```

This policy does not add summary authoring to the ordinary Grid or remove its
configured `summaries`.

## object:FieldPolicy

Overrides for one field's capabilities: `sortable`, `filterable`, `groupable`,
`resizable`, `movable`, `hideable`, `freezable`, `summarizable`, `discoverable` and `editable`, each with the
same forms as the global entry. Absent leaves the global answer unchanged.

```ts
grid.policy = { editable: true, fields: { date: { editable: false, resizable: false } } };
```

## attr:Grid.editable

Sugar for `policy.editable`, default `false`. `true` lets the person edit rows
in place: Enter, F2 or a double-click starts (with `expansion`, only F2), Enter
saves, Shift+Enter is a new line in long text, Escape reverts and ends, and
focus leaving the row saves it. [[attr:Grid.editMode]] chooses whole-row or
single-cell editing. An array or predicate limits editing to those
fields: a refused field stays text while the row is edited, with the reason
under the row. The page rules' read-only reasons and the `computed`/
`immutable` checks still refuse on top of policy; policy never overrides them.

Each edited cell is the control the field calls for (text, check, select,
date, or a picker for a lookup column); computed fields stay as text. Focus
goes to the pressed cell's control, or the row's first editable one. Starting
another row saves the current one first and stays on it if the save fails. A
row with errors stays in edit with focus on the first invalid field; a form
error shows under the row; a change by someone else to a field being edited
offers "Keep mine" and "Take theirs".

In a tree grid, row dragging also needs `editable`. [[attr:RowState.editable]]
passes this flag to row controls and expansion content.

## attr:Grid.rules

Page rules for the fields of the row being edited, by field name, as
[[object:FieldRules]]. When a row starts editing, the grid creates a child of
its page scope, publishes the row's edit there as `row`, and applies these
rules, so a rule reads its own record (`row.record.status`) or the values being
typed (`row.values.projectId`). Read when a row starts editing; a change
applies to the next row edited. A read-only reason shared by several cells
shows once under the row. Default `{}`. Rules need a page scope above the grid.

```ts
const approved = { op: "eq", field: "row.record.status", value: "approved" } as const;
grid.rules = {
  hours: { readOnly: { when: approved, reason: "Approved time can't be changed." } },
  date: { readOnly: { when: approved, reason: "Approved time can't be changed." } },
};
```

## attr:Grid.empty

A template or plain text shown in place of the rows when the query matches
nothing (the count is 0). Default: nothing, which shows the `empty` label. Say
what the person can do, such as clearing a filter. In YAML, give text.

```ts
grid.empty = html`No time entries match. <a href="#time">Clear the filters</a> to see them all.`;
grid.empty = "No time entries match. Clear the filters to see them all.";
```

## attr:Grid.loading

A template shown in the content area while the first page loads and there is
nothing to show yet. Default: the built-in presentation with
[[attr:Grid.loadingMessage]]. A refresh with rows already visible keeps them
and reports progress through `aria-busy`, rather than replacing them.

```ts
grid.loading = html`<p role="status">Loading time entries…</p>`;
```

## attr:Grid.loadingMessage

The text of the built-in loading presentation. Default `"Loading…"`. Ignored
when [[attr:Grid.loading]] is set. The `loading` entry in [[attr:Grid.labels]]
rewords this default text; an explicit `loadingMessage` wins over the label bag.

## attr:Grid.error

The root collection failure, as a template function receiving the error and a
`retry` callback that calls [[method:Grid.refresh]]. Default: a
"Couldn’t load rows." banner with a Retry button. It appears outside the rows,
above the table, and leaves already-loaded rows in place. Group, summary and
tree errors keep their own messages in the toolbar. The grid doesn't ask for
the failed rows again by itself, and neither does any other grid showing the
same collection: retry, a refresh or a new query does, and so does going to one
of those rows with [[method:Grid.focusIndex]] or [[method:Grid.scrollToRow]]. While nothing has
loaded, the row count stays empty rather than saying "Loading…".

```ts
grid.error = (error, retry) => html`<p role="alert">Couldn’t load time entries: ${String(error)}</p>
  <button type="button" @click=${retry}>Try again</button>`;
```

## attr:Grid.autoFetch

`true` (default) loads the first page when the grid connects. `false` waits
for [[method:Grid.refresh]] or the person's first interaction with the grid
(a press, a key or a scroll), showing "Not loaded" as the row count and
`aria-busy="false"` until then. Use it for a grid the page reveals later, or
one whose query it sets after other data has loaded.

```ts
grid.autoFetch = false;
await grid.refresh();
```

## attr:Grid.pageSize

Rows per load, default `100`. It is the data core's
[[attr:CollectionOptions.pageSize]] for the grid's owned collection, and in
paged mode it is also the number of rows shown at once. Changing it on a live
owned grid builds a new collection and loads the first page. It does not
change a borrowed collection's page size, or a grouped grid's leaf size.

```ts
grid.pageSize = 50;
```

## attr:Grid.keepPages

Loaded pages kept as the view moves, the data core's
[[attr:CollectionOptions.keepPages]]. Default: the collection's own (20). Pages
farthest from the view are forgotten. Changing it on a live owned grid builds
a new collection.

```ts
grid.keepPages = 5;
```

## attr:Grid.exactCount

Ask the service for an exact total where it would estimate one or leave it
out, the data core's [[attr:CollectionOptions.exactCount]]; default `false`. It
costs the server a full count, so opt in when the figure matters. Without it,
the toolbar says "300+ rows" or "About 12,000 rows" as the service answers.

```ts
grid.exactCount = true;
```

## method:Grid.refresh

Reloads the rows the grid shows, keeping the current rows visible until the
answer arrives. This reloads the flat collection, the group headers and open
record groups of a grouped grid, or the loaded levels of a tree grid. Grouped
grids use [[method:Grouping.refresh]], including its branch error reporting.
With [[attr:Grid.autoFetch]] false it also starts the first load.

Returns a promise that rejects when the load fails; the failure is already
reported through [[attr:Grid.error]] and the collection's `status` and `error`
signals, so a caller may catch it to avoid an unhandled rejection. It does not
save an inline edit: await [[method:Grid.finishEditing]] first when that
matters.

## attr:Grid.collection

The current [[class:Collection]]. Set an existing collection to enable borrowed
flat-data mode; default `undefined` means own a collection from `ctx`, `set` and
`view`, or infer the collection from a supplied `selection`. An explicit binding is
readable before connection; binding properties are reactive. The owned collection
getter is a plain read, independent of row measurements. The owner must
use the same data context; the grid never releases a borrowed collection.

In owned tree mode it is the top-level collection; in grouped mode each group
has its own collection and the root is not loaded by the grid. Explicit binding
with `tree` or a grouped view throws. Explicit collection and selection bindings
must refer to the same collection. For replacement, clear selection, replace the
collection, then supply its selection (or use only `selection` inference).

## attr:Grid.summaries

An array of [[type:GridSummary]], default `[]`. Displays exact server totals for
the full filtered grid query in a named summary region outside the virtual rows.
Grouped grids also show every level's totals in its header. Counts
never represent just loaded rows. Null aggregate values display an em dash.
Sort and column changes do not recount overall totals; filter changes and saved
records do. Loading clears previous totals, and failures offer keyboard-reachable
retry. Tree grids require an explicitly scoped [[method:DataContext.summary]]
instead. See [summaries and CSV export](reporting.md).

## type:GridSummary

`{ method: "count", label?: string }`, or a `field`, aggregate `method` and
optional `label`. Methods: `sum`, `average`, `min`, `max`, `countdistinct`.
Sum and average require numeric fields. An omitted label uses the metadata title
and operation. Count needs no field. These settings belong to the host component,
not the persisted end-user view.

## method:Grid.exportCsv

- `options`: [[object:GridCsvOptions]], default query export.

Returns CSV text for visible metadata columns in current view order. Uses the
captured query, including filters, base criteria, sort and projection. Custom
DOM renderers, lookup labels, group headers and summary rows are excluded. The
host chooses the download filename and action. A selection export uses the shared
[[class:Selection]], preserving pick order even for evicted pages.

The grid must be connected. An unsaved inline draft rejects export; finish or
cancel editing first. Expansion drafts are independent and must be resolved by
the host when required. Tree grids use the standalone
[[staticMethod:exportCsv]] with an explicit query. Export does not finish editing,
change selection, load collection pages or move the viewport. See
[[staticMethod:exportCsv]] for cancellation, row limits, hidden fields and
concurrent-server-change limits.

## object:GridCsvOptions

The [[object:CsvOptions]] paging, cancellation, progress and row-limit options,
plus `scope` instead of explicit keys. Default row limit is `100000`.

## attr:GridCsvOptions.scope

`"query"` (default) exports the full filtered result. `"selection"` exports the
shared selection in pick order, fetching selected records afresh by key. An
empty selection produces headers only; a grid without shared selection rejects
selection export.

## attr:Grid.selection

An optional shared [[class:Selection]], default `undefined`. With it, `multiple`,
`ordered` and `maxOrdered` govern picks; focus is separate. Its collection supplies
the binding if `collection` is omitted. In a tree grid it must be over the same
entity set, backed by a flat collection whose query includes every row the user
can select. Use a flat collection that includes descendants when they are
selectable. A tree level's collection only contains siblings at that level.
The tree keeps its own level collections (see [[attr:GridTree.cascadeSelection]]).
The grid publishes the same selection values and hidden markers as TileGrid plus `view` and
`total`. Without a selection, a borrowed grid does not choose records. Existing
owned grids keep their active-row selection behavior.

To restore a shared selection in a tree grid, use [[method:Grid.reveal]] to
open the path and call `selection.select(key)` once the flat collection has
loaded the key. For an owned tree grid, `grid.reveal(key)` is enough to select
the row when selection is allowed.

## attr:Grid.activeKey

Read-only navigation record key, independent of shared selection. Undefined for
an empty grid or a destination whose record has not loaded yet. A loaded active
key follows its new position after updates; removal recovers a surviving neighbor.

## attr:Grid.selected

With a shared selection, its first chosen key (first in pick order), or undefined
when empty. In legacy owned mode, the active row's record key. Read-only and
reactive. Use `activeKey` for navigation and `selection.keys` for multiple picks.

## method:Grid.focusIndex

- `index`: zero-based nonnegative safe integer position in a flat collection.
- `column`: optional zero-based visible column, default `0`, clamped to the view.

Returns `Promise<boolean>`. Ensures the destination page, makes the cell active,
reveals it and focuses the grid. With a shared selection this does not select.
False for absent, failed, disconnected, superseded or non-flat navigation. In
owned-data mode activation retains the existing active-row selection behavior.

## method:Grid.focusKey

- `key`: a loaded record key.
- `column`: optional zero-based visible column, default `0`.

Returns `Promise<boolean>`. Uses `focusIndex` to focus a key currently in the
collection's loaded slots. Does not locate an arbitrary unloaded server key;
use `focusIndex` when its logical position is known.

## method:Grid.scrollToRow

- `index`: zero-based position in a flat collection.
- `align`: a [[type:GridScrollAlign]]; default `"start"`.

Returns `Promise<boolean>`. Loads the row's page if needed and scrolls it into
view without moving focus, the active cell or the selection. In paged mode it
switches to the page that holds the row. False for a grouped or tree grid, a
bad position, a failed load, or a disconnected grid. Use
[[method:Grid.focusIndex]] when the row should also become active and focused.

```ts
await grid.scrollToRow(120, "center");
```

## method:Grid.scrollToCell

- `index`: zero-based position in a flat collection.
- `column`: zero-based visible column.
- `align`: a [[type:GridScrollAlign]]; default `"start"`.

Returns `Promise<boolean>`. Like [[method:Grid.scrollToRow]], and also scrolls
sideways to the column. A frozen column needs no sideways scroll; a card layout
has none. Focus, the active cell and the selection are unchanged.

```ts
await grid.scrollToCell(120, 4, "nearest");
```

## type:GridScrollAlign

Where a non-focus scroll leaves the target: `"start"` at the top/left edge
(below a sticky header), `"center"` in the middle, `"end"` at the bottom/right
edge, or `"nearest"` at the closest edge when it isn't already in view.
Positions clamp to the scrollable range.

## method:Grid.finishEditing

Returns `Promise<boolean>`. Saves and ends the current inline edit. True when
saved or no edit is open; false leaves validation/server errors and the draft
visible. Await it before switching/removing an editable table. It does not close
or save custom expansion editors; use their existing `collapse` contract.

## event:Grid.moved

Fired after a row in a tree grid was dragged onto a new parent and the move
was saved: [[method:Tree.move]] resolved and the new parent was opened. The
`detail` is `{ key, from, to }`: the moved record's key, and its old and new
parent keys (`undefined` for the top level). It bubbles. It isn't fired for a
refused drop, a drop on the row's current parent, or a move made by calling
`Tree.move` yourself. Use it to say where the row went and offer Undo.

```ts
html`<aster-grid .tree=${tree} .editable=${true}
  @moved=${(e: CustomEvent<{ key: KeyText; from: KeyText | undefined; to: KeyText | undefined }>) => {
    const { key, from } = e.detail;
    toaster.show("Moved", { label: "Undo", run: () => void grid.treeModel?.move(key, from) });
  }}></aster-grid>`;
```

## event:Grid.sort-change

Fired after the view's sort changed, whether from a header, the column menu,
the Sort panel, a saved view, a page writing [[attr:Grid.view]], or a borrowed
collection's query. The `detail` is `{ sort }`: the new [[object:SortKey]] list,
in priority order. It bubbles and is not cancelable; the view is already the
source of truth. Use it for analytics or to keep a URL in step, not to veto the
sort (restrict sorting with [[attr:GridPolicy.sortable]]).

```ts
grid.addEventListener("sort-change", (e) => {
  url.searchParams.set("sort", (e as CustomEvent<{ sort: SortKey[] }>).detail.sort.map((k) => k.field).join(","));
});
```

## event:Grid.filter-change

Fired after the view's column filters changed: a filter-row edit, the Filters
button clearing them, a page writing the view, or a borrowed collection's query
change. The `detail` is `{ filters }`: the new criteria by column field. It
bubbles and is not cancelable. Advanced-expression changes are separate:
[[event:Grid.criteria-change]].

## event:Grid.criteria-change

Fired after [[attr:GridView.criteria]] changed, including Apply and Clear in
the advanced filter dialog and a page writing the view. The `detail` is
`{ criteria }`: the new expression, or `undefined` when cleared. It bubbles and
is not cancelable.

## event:Grid.selection-change

Fired after the effective selection changed, with the shared
[[class:Selection]] or, in owned-data mode, the chosen row. The `detail` is
`{ keys }`: the selected keys in pick order; an owned grid reports its one
active key or `[]`. It bubbles and is not cancelable; the selection signals
remain the source of truth. A new selection object with the same keys is not a
change.

```ts
grid.addEventListener("selection-change", (e) => {
  const { keys } = (e as CustomEvent<{ keys: KeyText[] }>).detail;
  status.textContent = keys.length ? `${keys.length} selected` : "Nothing selected";
});
```

## event:Grid.cell-click

Fired before a click on a data cell's default action (choosing the record and
moving the active cell), for a record row. The `detail` is
`{ key, field, row, column, originalEvent }`: the record key, the column's
field, the row's position in the grid's lines, the visible column index, and
the DOM event. It bubbles and is cancelable; `preventDefault()` keeps focus and
selection where they were. A click on a control in the cell, or on the
selection checkbox, is the control's and does not fire it. See
[[event:Grid.row-click]], which fires after it.

```ts
grid.addEventListener("cell-click", (e) => {
  const { field, originalEvent } = (e as CustomEvent<{ field: string; originalEvent: MouseEvent }>).detail;
  if (field === "note" && originalEvent.altKey) e.preventDefault();
});
```

## event:Grid.row-click

Fired before a click on a record row's default action, after
[[event:Grid.cell-click]]. The `detail` is `{ key, row, originalEvent }`. It
bubbles and is cancelable; either action event vetoing the click stops the
default. A click on a control in the row does not fire it.

## event:Grid.cell-double-click

Fired before a double-click on a data cell starts the row's default action
(opening, expanding or editing). The `detail` is
`{ key, field, row, column, originalEvent }`, as [[event:Grid.cell-click]]. It
bubbles and is cancelable; `preventDefault()` suppresses both
[[event:Grid.row-open]] and the default expansion or edit.

## event:Grid.cell-context-menu

Fired before a right-click (or Shift+F10 / the Menu key) opens a cell's
context menu. The `detail` is
`{ key, field, row, column, originalEvent }`. It bubbles and is cancelable;
`preventDefault()` suppresses the grid's row menu, and the browser's own menu
stays suppressed either way.

## event:Grid.edit-start

Fired before an inline edit starts, from a double-click, Enter or F2. The
`detail` is `{ key, field }`: the row's key and the pressed cell's field, or
`undefined` when the row was started without a known column. It bubbles and is
cancelable; `preventDefault()` keeps the row out of edit. [[attr:Grid.editable]]
and the page rules still decide whether editing is offered at all.

```ts
grid.addEventListener("edit-start", (e) => {
  const { key } = (e as CustomEvent<{ key: KeyText }>).detail;
  if (locked.has(key)) e.preventDefault();
});
```

## event:Grid.edit-save

Fired before a dirty inline edit is saved, by Enter, focus leaving the row, a
new row starting, or [[method:Grid.finishEditing]]. The `detail` is
`{ key, changes }`: the fields whose values differ from the record the edit
started from, and their new values. It bubbles and is cancelable;
`preventDefault()` keeps the draft open and leaves the record unchanged. The
row is not saved when the event is vetoed; check for it after awaiting
[[method:Grid.finishEditing]].

## attr:Grid.personal

Server codes whose messages are written for the person, such as
`["OverCap", "Locked"]`: a failed row shows such a message as written.
Default none: the row note says what kind of failure it was, and the server's
text isn't shown. `"all"` shows every server message as written.

## event:Grid.edit-error

Fired after a save attempt failed, with validation errors, a server refusal, a
conflict, or no answer at all (the network dropped). The `detail` is
`{ key, error, errors, outcome }`: the row's key, a message (the form error when
there is one), the field errors by field name, and the save's
[[object:WriteOutcome]] when it reached the server or was attempted. It
bubbles and is not cancelable; the row stays in edit with its draft.

The row says what happened in one note, its only announcement: what kind of
failure it was, worded by Aster, and each problem on a column whose editor
isn't open as "Hours: …", which opens that cell's editor with the draft kept.
Server text shows as written only for codes in [[attr:Grid.personal]]. When the
failed row is scrolled out of view, the toolbar names it with **Show row**,
which brings it back and focuses its editor: "Row “Week 50” wasn’t saved."
when the service proves the save didn't apply, otherwise "Check whether row
“Week 50” was saved."
[[event:Grid.edit-save]] fires before the attempt, this after it fails.

## event:Grid.cell-change

Fired after a value in the row being edited changed, including a revert with
Escape and a change another person made that the edit rebased. The `detail` is
`{ key, field, value, previous }`. It bubbles and is not cancelable; it is a
notification of the draft, not a record write. The save result is
[[event:Grid.edit-save]] and [[event:Grid.edit-error]].


## object:Expansion

What [[attr:Grid.expansion]] takes: how a row's content is made, which rows may
expand, and how many may be open at once.

```ts
const expansion: Expansion = {
  noun: "task",
  single: true,
  canExpand: (entity) => entity.archived !== true,
  content: (row) => {
    const edit = new EditModel(ctx, "Tasks", row.key);
    return {
      get view() {
        return html`<aster-form .model=${edit} .sections=${sections}></aster-form>`;
      },
      dirty: edit.dirty,
      save: async () => (await edit.save()) !== undefined,
      discard: () => edit.discard(),
      dispose: () => edit.dispose(),
    };
  },
};
```

## method:Expansion.content

Called once each time a row expands, to build its [[object:ExpansionEditor]].
The editor is kept until the row closes: scrolling the row out of view and back
shows the same editor with its edits.

- `row`: the row's [[object:RowState]] at the moment it expands. It is a
  snapshot and isn't updated afterwards; read the store or an edit model for
  live values.

Returns the editor. Build any edit model here, and release it in the editor's
`dispose`.

## method:Expansion.canExpand

- `entity`: the row's record.

Returns `false` to refuse. A refused row ignores Enter and double-click, and
[[method:Grid.expand]] returns `false`, without a message. Omit it to let
every row expand.

## attr:Expansion.single

`true` makes opening a row close the one already open. If that row has unsaved
changes, the grid asks about it first and the new row doesn't open. With
`single`, `limit` is ignored. Default: off.

## attr:Expansion.limit

A number: expanding one more row than this is refused, and the toolbar and the
live region say "Only 2 tasks can be open at once. Close one first." (using
`noun`). Default: no limit. Ignored when `single` is set.

## attr:Expansion.noun

Used in the limit message and in the unsaved-changes question ("This task has
unsaved changes."). Give the singular; the plural adds "s". Default `"row"`.

## object:ExpansionEditor

What [[method:Expansion.content]] returns. Only `view` is required. Give
`dirty`, `save` and `discard` together to enable the standard editing
actions and the unsaved-changes prompt.

## attr:ExpansionEditor.view

The content shown under the row. The grid reads this property on every render,
so make it a getter that builds the template if the content depends on
signals; a template built once doesn't change.

```ts
const editor: ExpansionEditor = {
  get view() {
    return html`<aster-form .model=${edit} .sections=${sections}></aster-form>`;
  },
};
```

## attr:ExpansionEditor.dirty

A signal that is `true` while the content has unsaved changes. When it is
true, [[method:Grid.collapse]] with `"ask"`, Escape in the content, and (with
`single`) expanding another row show the unsaved-changes question. Pass an
edit model's own `dirty` signal.

## method:ExpansionEditor.save

Saves the content. Resolve to `true` on success; the row then closes. Resolve
to `false` to keep it open, for example when validation fails and the content
shows the errors. Called by the row's Save icon, the question's Save button
and `collapse(key, "save")`. A thrown error is announced and keeps the row open.

## method:ExpansionEditor.discard

Drops the unsaved changes, such as with an edit model's `discard()`. The row's
**Revert changes** action calls this while the editor stays open. **Cancel**,
the question's **Discard** button and `collapse(key, "discard")` call it before
closing the row. Use `dispose` to release the editor's resources when it closes.

## method:ExpansionEditor.dispose

Releases what the editor holds (edit models, collections, effects). Called
when the row closes, however it closes. It is not called when the grid
disconnects with rows still open; dispose those yourself if the grid is being
thrown away.

## object:Lookup

What [[attr:Grid.lookups]] takes for each foreign-key column. The column's own
value must be the related record's single key value.

```ts
const lookup: Lookup = { set: "People", display: "name" };
```

## attr:Lookup.set

The entity set the foreign key points into, such as `"People"`. The editor's
and filter's options come from it.

## attr:Lookup.display

The field of the related record to show, such as `"name"`. It is also what the
column sorts by when the entity type has a navigation for the key.

## object:RowControl

One button of a row's floating controls, returned from
[[attr:Grid.rowControls]].

```ts
const remove: RowControl = {
  label: "Remove",
  icon: html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4h10M6 4V2.5h4V4M5 4l.5 9h5l.5-9"/></svg>`,
  run: () => askRemove(row.entity),
};
```

## attr:RowControl.label

The button's accessible name and tooltip. The button shows only the icon, so
make the label say the action: "Edit", "Add subtask".

## attr:RowControl.icon

The button's content, a template; usually an inline SVG with
`aria-hidden="true"`, since `label` names the button.

## attr:RowControl.run

Called when the button is pressed. The press doesn't select or expand the row.

## object:RowState

What [[attr:Grid.rowControls]] and [[method:Expansion.content]] receive.
`rowControls` gets a fresh one on every render, so it reflects the row now;
`content` gets the one from the moment the row expanded.

## attr:RowState.key

The row's key text.

## attr:RowState.entity

The row's record as stored.

## attr:RowState.expanded

Whether the row is expanded.

## attr:RowState.editable

The grid's [[attr:Grid.editable]] flag, the same for every row. Use page rules
or the record itself for per-row permissions.

## class:RowHeights

The offsets behind the grid's virtualization, exported for building other
virtualized lists. Heights are kept by row key, so a row measured once keeps
its height when rows are inserted, removed or re-sorted. Rows not measured, and
slots with no key (rows not loaded), count as `estimate`. Offsets are prefix
sums rebuilt lazily after a change: one pass over the rows per change, then a
binary search per lookup. It is plain state, not signals.

- `new RowHeights(estimate)`: `estimate` is the height in pixels assumed for
  rows not measured yet. The grid uses 37.

```ts
const rows = new RowHeights(32);
rows.setKeys(collection.keys.value);
const { start, end } = rows.window(scroller.scrollTop, scroller.clientHeight, 400);
const before = rows.offset(start);
const after = rows.total() - rows.offset(end);
// Render rows start..end-1 between spacers of `before` and `after` pixels,
// then measure each rendered row:
for (const el of list.querySelectorAll<HTMLElement>("[data-key]")) rows.measure(el.dataset.key!, el.offsetHeight);
```

## attr:RowHeights.estimate

The height, in pixels, of a row not measured yet. Settable, but offsets aren't
rebuilt until the next `setKeys` or `measure` call that changes something.

## method:RowHeights.setKeys

- `keys`: the row keys in display order, with `undefined` for rows not loaded.

Replaces the rows and marks the offsets for rebuilding. Measured heights are
kept, by key, whether or not the key is still present.

## method:RowHeights.measure

- `key`: the row's key.
- `height`: its measured height in pixels.

Returns `true` if the height differs from the one recorded before, which means
the offsets changed and the list should re-render. Returns `false` for the same
height.

## method:RowHeights.height

- `index`: a row's position.

Returns its measured height, or `estimate` when it isn't measured or has no
key.

## method:RowHeights.offset

- `index`: a row's position. Values outside `0` to `count` are clamped.

Returns the distance in pixels from the top of the first row to the top of
that row.

## method:RowHeights.total

Returns the height of all rows, the same as `offset(count)`.

## method:RowHeights.indexAt

- `y`: a distance in pixels from the top.

Returns the index of the last row whose top is at or above `y`: the row at
that position. Returns 0 for an empty list, and the last row for a `y` past
the end.

## method:RowHeights.window

- `top`: the scroll position.
- `height`: the viewport's height.
- `overscan`: extra pixels to include above and below.

Returns `{ start, end }`: the first row to render and one past the last.
`{ start: 0, end: 0 }` when there are no rows.

## attr:RowHeights.count

The number of rows given to `setKeys`. Read-only.

## staticMethod:defaultView

What the grid shows when the page gives no view.

- `type`: the set's [[object:EntityType]].

Returns a [[object:GridView]] with a column for every field of the type in
declaration order, except the key fields, which are left out. No sort, no
filters, no grouping and nothing frozen. Use it as a starting point and adjust
the columns.

```ts
const type = ctx.schema.set("Projects").type;
const base = defaultView(type);
const view: GridView = { ...base, columns: base.columns.filter((c) => c.field !== "notes"), sort: [{ field: "name" }] };
```

## staticMethod:gridHeaderControls

Returns the inner controls used by Grid column headers, so another metadata-driven
view can share the title button, sort mark, menu chevron and resize handle.
The host supplies the columnheader wrapper, `aria-sort`, keyboard handling,
policy checks and layout. Import it from `@getaster/elements`.

`gridHeaderControls(options)` accepts:

| Option | Meaning |
| --- | --- |
| `title`, `hint` | Visible title and the title button's tooltip. |
| `refusal` | Optional screen-reader text explaining an unavailable sort. The host's handler must enforce the refusal. |
| `sort` | Optional `{ descending, index, total }`; `index` is the one-based priority among effective sort keys. Multiple keys show the priority. |
| `tabIndex` | Both buttons' tab index; defaults to `-1` for the Grid's cell navigation. Other hosts can use `0`. |
| `onSort` | Optional title-button click handler, receiving the original MouseEvent, including `shiftKey`. |
| `onPointerDown` | Optional title-button pointer handler for column movement. |
| `menu` | Optional `{ label, open(event) }`; the handler can anchor a Menu to `event.currentTarget`. |
| `resize` | Optional `{ start(event), reset() }` for pointer drag and double-click reset. Omit to hide the handle. |

The returned template preserves the `aster-grid-sort`, `aster-grid-sort-mark`,
`aster-grid-header-menu` and `aster-grid-resize` hooks. It performs no sorting,
layout measurement or event cancellation itself. Configuration remains ordinary
JavaScript options and callbacks; this helper is not a composition element.

## staticMethod:gridSortMenu

`gridSortMenu(view, field, { multi, labels, change })` returns one Menu group with
Ascending, Descending and Not sorted radio actions. When `multi` is true and
another field is sorted, it also offers Add to sort. The first two actions
replace the sort; Add appends an ascending key, and Not sorted removes only
this field. Other view state remains unchanged. The helper uses the same pure
view transformations as Grid.

`change(nextView)` applies the selected action. The host checks sort policy before
offering this group and adds any surrounding separators or custom items. Optional
`labels` overrides `sort`, `ascending`, `descending`, `notSorted` and `addToSort`;
the defaults are English. Ordinary Grid supplies its localized strings.

## staticMethod:sortBy

What pressing a header does, as a pure function.

- `view`: the current view.
- `field`: the column to sort by.
- `add`: `true` for a Shift-press, adding to the sort.

Returns a new view. Without `add`, the sort becomes this column alone:
ascending, or descending when it was already sorted ascending by this column.
With `add`, an unsorted column is appended ascending, and a sorted column
switches direction in place. It never removes a sort key.

```ts
let v = sortBy(view, "due", false); // [{ field: "due" }]
v = sortBy(v, "due", false);        // [{ field: "due", descending: true }]
v = sortBy(v, "title", true);       // [{ field: "due", descending: true }, { field: "title" }]
grid.view = v;
```

## staticMethod:viewQuery

The [[object:Query]] a grid sends for a view. Use it to load the same records
the grid shows, for an export or a summary.

- `set`: the entity set.
- `view`: the view; its filters and sort are used, its columns aren't.
- `base`: optional criteria combined beneath the filters.
- `sortPaths`: optional replacement sort fields by column, such as
  `{ personId: "person/name" }`. Default `{}`.
- `allowed`: optional `sortable` and `filterable` predicates. A sort, column
  filter or advanced expression whose field is refused is left out of the
  derived query while `view` keeps it. The grid passes its full capability
  check here: schema, structure and [[attr:Grid.policy]].

Returns a query whose `filter` is the base and every view filter joined with
`and` (omitted when there are none) and whose `orderBy` is the view's sort
(omitted when empty). The view's columns, grouping and frozen count don't
affect it.

```ts
const query = viewQuery("TimeEntries", grid.view!, grid.base);
const all = ctx.collection(query, { pageSize: 500 });
await all.loadAll();
const rows = all.items.value.filter((e) => e !== undefined);
ctx.release(all);
```

## object:GridColumn

One column of a [[object:GridView]].

```ts
const columns: GridColumn[] = [{ field: "date", width: 140 }, { field: "note" }, { field: "internalRef", hidden: true }];
```

## attr:GridColumn.field

The name of a field of the set's entity type. The header shows the field's
title from the metadata, or this name. A field the type doesn't have still
gets a column, with blank cells.

## attr:GridColumn.width

Without a width, the column shares the space left over with a minimum that
suits its type: 80 px for Booleans, 90 px for numbers, 110 px for dates and
fields with allowed values, 150 px for timestamps, 160 px otherwise, and a
260 px minimum with a larger share for text over 500 characters. Resizing from
the header sets a width of at least 48 px. A frozen column needs a width:
give one to each column the view freezes.

When every visible column has a fixed width, the scroll area fits those columns,
placing the vertical scrollbar beside the last column. It remains bounded by the
available width and scrolls horizontally when necessary. Flexible columns fill
the available width; the narrow card layout always uses the full width.
An open row editor uses the available grid width and keeps fixed columns at
their chosen widths.

## attr:GridColumn.hidden

`true` hides the column. It stays in the view, so the Columns panel lists it
and a person can show it again. Default: shown. The person can't hide the last
visible column.

## object:GridView

The view a grid is shaped by: give one to [[attr:Grid.view]], read the
person's from it, or save and restore it yourself. It is plain data and safe
to serialize as JSON. The person's changes always produce a new object.

```ts
const view: GridView = {
  columns: [{ field: "date", width: 140 }, { field: "personId", width: 150 }, { field: "hours" }, { field: "status" }],
  sort: [{ field: "date", descending: true }],
  filters: { status: { op: "eq", field: "status", value: "submitted" } },
  frozen: 2,
};
```

## attr:GridView.columns

Every column the grid offers, visible or hidden, in display order. The Columns
panel and the header menu reorder this list.

## attr:GridView.sort

[[object:SortKey]]s, most significant first; `[]` for the server's order. A
key's `field` is a column's field; for a lookup column, the grid sorts by the
related display field instead (see [[staticMethod:viewQuery]]).

## attr:GridView.filters

Keyed by column field; each value is any [[type:Criteria]], and all of them
must hold. The filter row writes plain criteria (`eq`, `in`, `contains`, `gt`,
`ge`, `lt`, `le`, or an `and` of `ge` and `le` for a range), and shows a
view's filters back as text in the same forms. Other criteria a page puts here
still apply, but the filter row can't show them: give a date column plain
dates here, not relative ones. `{}` for none.

## attr:GridView.criteria

Optional advanced [[type:Criteria]] expression. It is ANDed with the host base,
shared collection constraint and column filters without flattening nested groups.
The toolbar’s Advanced filter dialog uses a separate draft; Apply commits the
whole expression, Cancel leaves the query unchanged and Clear expression clears
only this property after Apply. It is included in current and named saved views.
Missing fields or invalid saved clauses remain available for repair and cause
an always-false filter until repaired or cleared. See [advanced filtering](filtering.md).

## attr:GridView.groupBy

A field name or ordered array of field names, outermost first. Absent or an empty
array means no grouping. Existing single-field saved views remain valid. Names
must be distinct, nonempty metadata properties. A new field order starts with
every group collapsed by default. Use the `group` feature's `autoOpen` to open
the first few top-level groups. The header menu adds/removes levels; toolbar controls
remove or reorder them. Grouping is ignored by a self-referencing tree grid.
See [multi-level grouping](grouping.md) for paging, summaries and keyboard use.

## attr:Grid.groupingModel

The [[class:Grouping]] owned by a connected grouped grid, otherwise undefined.
Its IDs and methods allow programmatic expansion, collapse and retry. It follows
view filter/sort changes; changing the grouping dimensions replaces the model.
Host calls to the data model do not save grid editors: await
[[method:Grid.finishEditing]] before an action that could hide an inline draft.
The grid's own collapse and grouping controls save first and keep invalid drafts
visible when saving fails. Expansion-editor drafts remain the host's concern.

## attr:GridView.frozen

`0` for none. Frozen columns stay at the left while the rest scroll sideways.
Each frozen column needs a `width`; "Freeze up to" in the header menu sets
missing widths to the column's current size, but a view the page writes must
include them. Hiding columns lowers it so at least one visible column stays
unfrozen.


## attr:Grid.selectable

Sugar for `policy.selectable`; default `true`. Whether this view allows user
selection changes. Set `false` to remove selection actions and prevent
pointer/keyboard selection changes while continuing to reflect the borrowed
Selection's picks. Navigation and other record actions remain available.
Disabling a view never clears the shared selection or changes its
single/multiple/ordered policy.

## event:Grid.row-open

Fired with `{ key }` for a loaded record on double-click or Enter. The key is the
encoded record key used by DataContext and RecordStore. Call `preventDefault()`
to handle opening in the application and suppress the Grid's default expansion
or inline editing. F2 retains its editing/selection-control behaviour. Interactive
controls inside cells do not trigger row opening. Selection remains independent.



## attr:Grid.presentation

Declarative per-column presentation, row and cell class hooks, and hilites.
Plain data is the contract and travels through YAML composition; the JS-only
class predicates and hilite tests are accepted only when set from JavaScript.
Default `{}`, which keeps metadata titles, type alignment and default
formatting. Renderers and formatters outrank presentation for cell content.

```ts
grid.presentation = {
  columns: {
    name: { title: "Project", align: "start" },
    variance: { hint: "Actual less budget, in thousands" },
    status: {
      valueMap: {
        active: "Active",
        paused: { label: "On hold", tone: "caution" },
        blocked: { label: "Blocked", status: "error", reason: "Waiting on the supplier" },
      },
    },
    hours: { format: { kind: "number", minimumFractionDigits: 1 } },
    due: { format: { kind: "date", style: "short" } },
  },
  rowClass: [{ when: { field: "status", op: "eq", value: "paused" }, class: "row-paused" }],
  hilites: [
    { field: "hours", when: { field: "hours", op: "gt", value: 8 }, tone: "negative" },
    { scope: "cell", field: "status", when: { field: "status", op: "eq", value: "paused" }, class: "paused-cell" },
  ],
};
```

The same plain-data form travels in a YAML catalog; a function value fails
validation with its file and line:

```yaml
props:
  presentation:
    columns:
      status:
        valueMap:
          active: Active
          paused: { label: On hold, tone: caution }
          blocked: { label: Blocked, status: error, reason: Waiting on the supplier }
      hours:
        format: { kind: number, minimumFractionDigits: 1 }
    hilites:
      - when: { field: hours, op: gt, value: 8 }
        tone: negative
```

## attr:Grid.labels

Overridable grid text. Every entry is optional; a missing entry keeps today's
string. `{name}` placeholders are filled by the grid. Keys are the members of
[[constant:GRID_LABEL_DEFAULTS]], grouped around toolbar and panels, counts and
paging, header and column menus, loading/error/empty states, announcements and
the drift note. Reactive. Default `{}`.

```ts
grid.labels = {
  rows: "{count} entries",
  row: "1 entry",
  loadFailed: "Entries couldn’t be loaded.",
  filtersActive: "Filters · {count}",
};
```

## attr:GridColumn.sortField

Optional server field or single-valued navigation path used when sorting this
column. It overrides automatic lookup sorting; absent, the raw column field (or
lookup display path) is used. Filtering continues to use the typed column field.
The service must expose and support the alternate field. Saved column layouts
retain the application's current mapping. Server ordering includes the data
layer's key tie-breakers for stable paging.

For normalized/collated ordering, provide a server-computed sort key. A JavaScript
callback over loaded rows cannot order unloaded pages correctly. The toolbar's
Sort panel offers column ordering in both table and narrow card layouts.

## type:GridPresentation

The grid's presentation surface: optional `columns`, `rowClass`, `cellClass`
and `hilites`. `{}` keeps today's rendering. Use [[attr:Grid.presentation]] to
set it; the matching key in a YAML composition catalog accepts the same plain
data but rejects functions.

## type:ColumnPresentation

Presentation overrides for one column: `title`, `hint`, `align`, `valueMap`,
`format` and `cellClass`. It is keyed by field name in [[type:GridPresentation]]'s
`columns`. `hint` says what the column means: it becomes the header's
[[class:Tooltip]] and accessible description, above the sort and move
instructions the header's native title otherwise carries.

## type:ColumnAlign

`"start"`, `"center"` or `"end"`. Numeric columns default to `"end"`; every
other column defaults to `"start"`.

## type:ColumnFormat

A date format (`{ kind: "date", style?: "medium" | "short" | "iso" }`) or a
number format: `{ kind: "number" }` with any key of [[object:ValueFormat]]
(`style`, `currency`, `minimumFractionDigits`, `maximumFractionDigits`,
`compact`, `unit`, `locale`, `smallValues`). The text comes from [[staticMethod:formatFigure]],
so the field fills what the format leaves out: a Decimal's scale gives its
places and a currency annotation on the field names the currency (`"GBP"` when
neither does). A format applies only to a matching field type and is otherwise
ignored. Configuration the platform cannot format, such as a malformed currency
code, a minimum above the maximum, or a nonzero minimum with the `integer`
style and no explicit maximum, is rejected when the presentation is set,
naming the offending entry. A negative number starts with a minus sign (−),
not a hyphen.

## type:NumberFormatStyle

`"decimal"`, `"integer"`, `"percent"` or `"currency"`; how
[[object:ValueFormat]] writes a numeric value.

## type:ColumnValueMap

A record from the raw value written as text to [[type:ValueMapValue]].
`String(value)` keys the map, so a Boolean is `"true"`, a Decimal keeps its
text (`"7.50"`), and null is `"null"`. An omitted value keeps the metadata
allowed-value label and then the default display: unknown values are never
blanked or hidden by the map.

## type:ValueMapValue

A display string, or `{ label, tone?, class?, status?, reason?, display? }`. The
tone and classes apply to the cell that shows the mapped value.

`status` (a [[type:StatusKind]]) draws a [[class:StatusIcon]] in front of the text.
`reason` describes the icon and makes it focusable, one tab stop per flagged cell,
so prefer the record's detail view when many rows carry reasons. `display: "icon"`
shows the glyph alone, named by `label`; it needs a `status`. Sorting, filtering,
copying and export still use the raw value and the label.

## type:MappedValue

The result of a value-map lookup: `label`, and the optional `tone` and
`class`. `undefined` means the map has no entry, so default formatting still
applies.

## type:ClassNames

One class name or an array of class names. A single string may name several
space-separated classes.

## type:RowClass

A [[type:ClassNames]] value, an ordered list mixing names,
[[type:RowClassRule]]s and JS-only predicates
`(row: RowStyleContext) => ClassNames | undefined`, or one such predicate.

## type:CellClass

A [[type:ClassNames]] value, an ordered list mixing names,
[[type:CellClassRule]]s and JS-only predicates
`(cell: CellStyleContext) => ClassNames | undefined`, or one such predicate.

## type:RowClassRule

`{ when?, test?, class }`. `when` is a [[type:ValueMatch]]; `test` is the
JS-only predicate over the row; the two combine with AND. `class` is required.

## type:CellClassRule

`{ when?, test?, class }` for a cell. `when` is a [[type:ValueMatch]]; `test`
receives the [[type:CellStyleContext]]; the two combine with AND.

## type:RowStyleContext

What a row hook sees: the record `entity`, its `key` and the row `index` in the
grid as rendered.

## type:CellStyleContext

A [[type:RowStyleContext]] plus the column `field` and the record's raw
`value` for it.

## type:Hilite

A status rule: `scope` (`"row"` default, or `"cell"`), `field` (required for
cell scope), `when`, `test`, `tone` and `class`. `tone` is `"neutral"`,
`"positive"`, `"caution"` or `"negative"`. The last matching tone wins; classes
accumulate.

## type:PresentationTone

`"neutral"`, `"positive"`, `"caution"` or `"negative"`; the theme owns the
appearance of each tone.

## type:ValueMatch

A plain-data condition on one record `field`: `{ field, op, value? }`. `op` is
a [[type:ValueMatchOperator]]. `in` takes an array, `between` an inclusive
two-value array, and `empty`/`notEmpty` take no value. Numbers and numeric text
compare numerically.

## type:ValueMatchOperator

`"eq"`, `"ne"`, `"lt"`, `"lte"`, `"gt"`, `"gte"`, `"in"`, `"between"`,
`"contains"`, `"empty"` or `"notEmpty"`.

## type:StyleDecoration

The classes and optional tone a row or cell received from presentation
configuration. Classes are in precedence order without duplicates.

## constant:GRID_LABEL_DEFAULTS

Every [[type:GridLabel]] and its shipped default string. These are the values a
missing [[attr:Grid.labels]] entry keeps. The templates use `{name}`
placeholders filled by the grid; this is a stopgap label bag, not an i18n
engine.

## type:GridLabel

One overridable grid string: a key of [[constant:GRID_LABEL_DEFAULTS]].

## type:GridLabels

The optional label bag: a partial record from [[type:GridLabel]] to a string.
An unknown key or a non-string value is refused.

## attr:Grid.fieldPresentation

Shared content display configuration, as [[object:FieldPresentations]].
Grid-specific geometry and row/cell decorations remain in [[attr:Grid.presentation]].

## object:FieldPresentations

`fields` maps field names to [[object:FieldPresentation]]. `types` maps
`AsterData.Type` annotation values to the same descriptor. Each member inherits
from local occurrence, host field, host type, recognized metadata, then primitive
defaults. Unknown metadata keeps primitive rendering.

## object:FieldPresentation

`display(context)` returns markup or text; `formatter(context)` returns text.
They precede `valueMap` (raw text keys to labels), `format` (date or number),
and primitive display. `treatment` accepts `email` or `text`; email produces a
mailto link for a recognizable address and text for malformed or empty values.
Callbacks are registered under `fieldPresentation` in composition catalogs.
Invalid explicit configuration throws a TypeError naming its member path.
A `display` callback can return an element, such as a [[class:Sparkline]] drawn
from series the page supplies.

## object:FieldPresentationContext

`field`, `name`, `value`, `key` and `entity` describe one displayed value. The
raw value retains its type. `entity` is a frozen projection excluding hidden
and unloaded fields. Those fields also never invoke a display callback.
`messages` is the page's [[object:Messages]], when the scope has them, for
any of Aster's own words a display shows.

### Related columns

The Columns panel is the shared [field selection](field-selection.md) tree. Its
top level is the view's columns in order, and ticking or clearing one shows or
hides it in place. A compact relationship column keeps its checkbox and
renderer, and the chevron at the start of its row reveals the related fields
beneath it. Root discovery requires one scalar foreign key linked to the
navigation by the service’s referential metadata; composite and unconstrained
root navigations are not offered.

Ticking a related field keeps it in its place under the relationship and adds
the column after the relationship's other shown columns that come before it,
or straight after the compact column. In the grid header it has its full
breadcrumb label, such as "Author › email". A ticked row has a grab handle at
the start of the row: drag it, or press Alt+Up or Alt+Down on the active row,
to reorder it among the columns of its relationship, or among the top-level
columns. Moving a top-level column carries its related columns with it. Header
drag and the header's Move menu reorder any column. A collapsed relationship
shows how many of its fields are shown. A related column whose relationship is
no longer offered stays in the panel at the top level, with its breadcrumb.
Saved views preserve paths, widths and ordering.

Related scalar columns load through OData `$expand` and `$select` in the normal
paged request, including null relationships and field masking. They are read-only;
filtering and grouping related columns are unavailable. Sorting uses the service's
to-one navigation ordering support. To-many relationships are omitted from scalar-column discovery. To list the names of to-many related records in one column, see
[List related names in a grid column](../guide/related-names.md). Query CSV export includes related columns; selection-only CSV
export of related columns is unavailable.

`policy.discoverable` controls which fields and relationships are offered in the
Columns chooser. It accepts the same boolean, path allowlist or JavaScript
predicate as other capabilities. Every ancestor relationship must also be allowed;
a path allowlist therefore includes both `owner` and `owner/name`. A per-field
branch refusal such as `fields["owner/identity"].discoverable = false` hides that
branch and its descendants. Existing declared or selected columns remain available
for hiding and reordering. Discovery is presentation policy, not authorization;
the service still enforces access to selected data. Plain YAML composition accepts
booleans and path allowlists, including per-field branch refusals.
