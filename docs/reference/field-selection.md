# Field selection

`aster-field-selection` shows a searchable checkbox tree with explicit
relationship expansion. Ticked fields stay where they are in the tree and carry
a grab handle at the start of the row for reordering. The Grid's Columns panel
and the Data Navigator's field chooser are both this control. It reads
in-memory metadata and never requests records.

Before 0.5 there was a separate "Selected fields" list with Move up, Move
down and Remove buttons, and `chrome: { selected: false }` hid it. Both are
gone: reorder in the tree, and remove `selected` from `chrome`.

## class:FieldSelection

Configure through JavaScript properties. A source is either
`{ schema, entitySet }` or `{ fields: [{ path, label? }] }`. A flat fields source
lets a host offer only paths its data adapter supports. A schema source offers
direct properties and both to-one and to-many navigations.

```ts
const chooser = document.createElement("aster-field-selection");
chooser.source = { schema: ctx.schema, entitySet: "Projects" };
chooser.value = ["name", "lead/email"];
chooser.label = "Project fields";
chooser.addEventListener("value-change", (event) => {
  const { value, fields } = (event as CustomEvent).detail;
  // value: ["name", "lead/email"]
  // fields: [{ path: "name", label: "Name" },
  //          { path: "lead/email", label: "lead › Email" }]
  applySelectedFields(value);
});
```

| Property | Default | Meaning |
| --- | --- | --- |
| `source` | `undefined` | Schema/set reference or explicit field options. |
| `value` | `[]` | Ordered, unique, selected field paths. |
| `label` | `"Fields"` | Heading and accessible region name. |
| `filter` | `"all"` | `"all"`, `"direct"` or `"related"`; display only. |
| `search` | `""` | Case-insensitive label and full-path search of available expanded branches. |
| `maxDepth` | `8` | Positive integer bounding interactive navigation depth. |
| `policy` | `{}` | Path to `{ select?, hide?, move? }` refusal reasons. |
| `relationships` | `"rows"` | `"rows"` lists each top-level relationship as its own row; `"foreign-keys"` opens it from the field that holds its single foreign key. |
| `offered` | `undefined` | JavaScript only. `(path, { branch, collection }) => boolean` decides which fields and relationships are offered. |
| `chrome` | `{}` | `{ search?, filter? }`; `false` hides the search box or the All / Direct / Related choice. |
| `model` | New local model | Optional shared `FieldSelectionModel`; the other selection properties delegate to it. |

A schema source may also list the top level in `root`, as `{ path, label? }`
options in the order to show them. The Grid passes its view's columns this
way; a root option may name a path the schema does not describe when it has a
label. Without `root`, every field of the entity type is offered.

Paths use slash separators, such as `meetings/instructor/email`, relative to
the source entity type. Every intermediate segment must be a navigation and
the last segment must be a scalar field. Notifications carry the complete
relative path and its complete label, including ancestor navigation names and
the field's metadata title. They do not identify a navigator occurrence. The
navigator host maps the selection at its currently selected occurrence into its
own occurrence tree and queries.

Each level lists its fields in their natural order: metadata order, or the
`root` order at the top. The ticked fields fill their own places in that list
in selection order, so ticking or clearing a field never moves a row. A newly
ticked field joins the selection at the position its row implies. A
relationship row shows how many of its fields are ticked, including those
hidden by collapse or search. All / Direct / Related, search, branch collapse
and depth changes preserve the entire ordered value.

Ticked fields reorder within their own relationship, or among the top-level
fields. Drag the grab handle at the start of the row, or press Alt+Up or
Alt+Down on the active row. A move swaps the field with the ticked field
before or after it, so the two exchange places. With `relationships:
"foreign-keys"`, moving a top-level field carries the ticked fields of its
relationship with it. Each move is announced.

Search never opens a branch implicitly. A self-referencing schema therefore
does not recursively enumerate itself. At the configured limit, the branch
shows a disabled expansion action with a visible reason; raise `maxDepth` to
explore deeper. Restoring a valid selected path deeper than the limit keeps it
in the value, and its relationship row counts it.

`value-change` is a bubbling, noncancelable notification after a user selection,
removal or move. Detail is `{ value: readonly string[], fields: readonly
{ path: string; label: string }[] }`. Programmatic changes and display-only
changes do not emit it. Invalid or duplicate paths throw before replacing a
selection. An incompatible source replacement throws and retains the previous
source and selection; clear or repair the value before replacing that source.

## Policy and keyboard interaction

```ts
chooser.policy = {
  id: { hide: "The identifier must stay visible", move: "The identifier cannot be moved directly" },
  confidential: { select: "This view cannot display confidential fields" },
};
```

A reason disables the corresponding user action and appears visibly beside
the affected field, and the row's `aria-describedby` includes it. A `move`
reason dims the grab handle and refuses Alt+Up and Alt+Down. `move`
refuses moving that field directly; another field may move across it, as in
Grid's existing columns panel. A host setting `value` can restore authored
state; policy guards user actions. Hosts remain responsible for applying their
own query and presentation restrictions.

The tree is one tab stop; the keyboard section below lists its keys. A click
on a row keeps focus on the tree. `focus()` focuses search, or the tree when
search is hidden. There is no record-selection behavior.

## class:FieldSelectionModel

Construct with `(source?, value?)`. `source`, `value`, `filter`, `search`,
`maxDepth` and `policy` have the same meanings as on the element. Signal-backed
getters make the element follow changes to a borrowed model. `rows` contains
the currently available field/branch rows; `selected` contains all selected
labelled paths; `change` produces the notification detail.

`select(path, selected)`, `move(path, -1 | 1)`, `moveTo(path, index)` and
`toggle(navigationPath)` return whether they changed state. `group(path)` gives
the ticked fields that reorder together with `path`, in selection order, and
`moveTo` takes an index in that group. Refused or redundant actions return `false`;
unknown paths throw. `selectionReason(path)` and `moveReason(path, direction)`
give the current refusal. Expanding visits one metadata level. The model has
no network resource or disposal lifecycle.

## Composition and styling

The reusable validators in `field-selection/config.ts` validate a source,
value, filter, depth and policy before a composition adapter assigns them.
Schema sources require a host-supplied Schema reference; YAML must not encode
executable metadata access. Flat options and policy reasons are plain data.
Register the component in the application's composition allowlist.

Import `styles/field-selection.css` after the shared base and identity styles.
Stable hooks are `.aster-field-selection`, `-tools`, `-available`, `-name`,
`-handle`, `-chevron`, `-expand`, `-count`, `-branch` and `-hint` (each suffix
follows the full `aster-field-selection` prefix). The shared theme and density tokens own
colours, spacing, control heights and typography. The per-row
`--aster-field-depth` value is an indentation intent; CSS owns geometry.
Native checkbox states and the shared base focus ring remain active, with
forced-colour borders and disabled text supplied by the component stylesheet.

### Chrome

`chrome` hides parts of the control. `{ search: false }` removes the search box
and its hint, and `{ filter: false }` removes the All / Direct / Related choice;
the Grid's Columns panel sets both. `validateFieldSelectionChrome` accepts only
these optional booleans, in JavaScript and in YAML composition.

Navigator headers use the internal `aster-navigator-fields` control with
`model`, `occurrence` and `label` properties. Its Choose fields button opens an
anchored dialog and keeps the hierarchy open while selections change. Changes
apply to the chosen occurrence and its addressed descendants. Where a navigation
is repeated, the ancestor hierarchy addresses its first occurrence; each
repeated occurrence header offers its own scoped chooser. Typed compute aliases
appear only at their authored occurrence. Invalid choices report a local error.

The available tree has one keyboard tab stop. Up/Down move between visible
rows, Home/End move to the first/last row, Right expands a relationship or
enters its first child, and Left collapses it or moves to its parent. Space
toggles a scalar field; Enter toggles a relationship, including one opened
from a foreign-key field. Alt+Up and Alt+Down move a ticked field. Escape bubbles to a
containing popup. Disabled actions remain discoverable with their refusal
reason. Search and filtering reconcile the active row to a visible ancestor
or the first visible row.

Schema rows show local field names; their accessible names and titles retain
the complete path label. Relationships show their selected descendant count,
including collapsed or filtered descendants. Expansion never selects a
relationship or changes the selected value. Explicit flat sources remain
flat, even when paths contain slash separators; their authored labels remain
visible.

`FieldSelectionRow.localLabel` is the row's local display name (the authored
label or path for flat sources). `selectedCount` counts selected scalar
descendants of a relationship and is zero for scalar rows. The existing
`label` continues to carry the complete path label.
