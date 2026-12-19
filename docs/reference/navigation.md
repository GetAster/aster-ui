# Application navigation

Sidebar presents data-driven application destinations using native navigation
semantics. See [Built-in controls and navigation](../guide/composition-controls.md)
for setup, permission-derived items and the composed showcase.

## constant:Sidebar

Constructor returned by `defineElement`, registered as `aster-sidebar`. Create
with `new Sidebar()` or declare a child using `asterComponents.Sidebar`.

| Property | Type | Default | Purpose |
|---|---|---|---|
| `items` | readonly SidebarItem[] | `[]` | Navigation items with unique nonempty IDs. |
| `value` | string or undefined | undefined | Current item ID, controlled by the host. |
| `label` | string | Navigation | Accessible name of the navigation landmark. |
| `renderIcon` | function or undefined | undefined | Trusted icon template; default uses the item's `icon` glyph, or its initial in the compact rail. |
| `compact` | boolean | false | Icon rail; labels remain accessible. |
| `orientation` | `"vertical"`, `"horizontal"` or `"auto"` | `"vertical"` | `"horizontal"` lays the items in one scrolling row; `"auto"` is a row on a phone (viewport 600px or narrower) and a column otherwise. |
| `persist` | string | `""` | Name under which this viewer's folded groups are kept in the preferences. |
| `preferences` | [[class:Preferences]] or undefined | undefined | Where `persist` keeps them; default the nearest provided preferences, else this browser's local storage. |

It draws the shared navigation look, the one the showcase workspace uses: quiet
items, the current one in the strong weight with a caret beside it that slides
when the current item changes ([[class:CaretGroup]]), counts in the figure
face, and quiet section labels. A folded group that hides the current item
carries the caret, with `aria-current="true"` on its summary, until it opens.
Use Sidebar for an application's navigation rather than composing the
`.aster-nav` classes by hand.

A horizontal row suits a flat list of destinations, such as folders or
categories on a phone. Items keep their width and share any spare room, the
row scrolls without a scrollbar, and the current item is underlined, as in
Tabs, and scrolled into view when it changes. Left and Right move focus (reversed in right-to-left text) in
place of Up and Down; Home and End are unchanged. Below 340px of row width the
icons give way to the labels. Items are at least 44px tall on touch screens.
Section labels are not drawn and groups lay out inline, so keep a horizontal
row flat. The element exposes the layout as `data-orientation` on its `nav`;
the navigation landmark has no `aria-orientation`, because that attribute is
not valid on it.

With `persist`, the IDs of the groups this person has folded are kept in
the preferences (this browser's local storage by default) under the key
`aster-sidebar:<name>`. They are read when the name or the preferences change
and stored each time a group folds or opens. Groups come and
go with the data, so a stored ID that isn't in `items` is ignored, and is
dropped the next time the set is stored; a group with nothing stored starts
open. A store that is missing, blocked or holds bad data is ignored, and the
groups simply start open. Default `""`, which keeps nothing.

Emits a bubbling, cancelable `navigate` event with the item ID as `detail`.
Prevent default for application routing; otherwise links follow their URLs.
Modified link clicks keep native browser behavior. Disabled items never emit
navigation. There is no automatic selection update, routing or close policy.

Tab follows native controls. Up/Down and Home/End focus visible enabled links,
buttons and group disclosures. Groups support native Enter/Space disclosure.
Hidden items are absent. Permission/state changes update through a new items
array or composition binding; the host chooses fallback navigation if needed.
Compact labels, disabled reasons, current-page state and forced-colors styling
remain available without animation.

## type:SidebarOrientation

`"vertical"`, `"horizontal"` or `"auto"`, the values of [[attr:Sidebar.orientation]].

## attr:Sidebar.orientation

`"vertical"` (the default) is a column. `"horizontal"` is one scrolling row.
`"auto"` is a row on a phone and a column otherwise.

On a narrow screen choose `"auto"` for a few top-level sections that fit a
scrolling row. For deeper or longer navigation, keep a vertical Sidebar in a
left-edge sheet ([[attr:Dialog.edge]] `"left"`); see
[navigation on a narrow screen](../guide/app-shells.md#navigation-on-a-narrow-screen).

## attr:Sidebar.persist

The name under which this viewer's folded groups are kept in the preferences.
Default `""`, which keeps nothing.

## attr:Sidebar.preferences

The [[class:Preferences]] where `persist` keeps the folded groups. By default,
the nearest provided preferences, else this browser's local storage.

## object:SidebarItem

An item with required `id` and `label`. Optional `href` makes it a link; absent
`href` makes it a button. `children` makes a disclosure group and cannot coexist
with `href`; groups start open, and folding is the viewer's choice, kept while
the element stays connected, or across reloads with `persist`. `collapsible: false` on a group shows it instead as
a section that doesn't fold: a quiet label over a list named by it, such as
"Pinned". `collapsible` is allowed only on a group. Optional `icon` is a text
glyph, `badge` is text shown as a count, `hidden` omits the item, `disabled`
prevents navigation and `reason` explains unavailability. Optional
`description` says more about the destination, such as the path or address
of the project a group stands for: it is the item's tooltip and its
accessible description. A tooltip lists the compact rail's label, then the
reason, then the description, one per line. On a section that doesn't fold,
the description is the label's tooltip and describes the list.
Disabling a group disables its descendants. IDs are unique across all groups.
Nesting is bounded; links accept relative, fragment, HTTP and HTTPS URLs.
Executable URL schemes are rejected. Labels and icons are rendered as text.

## constant:sidebarItems

The reusable Sidebar item-array contract. Runtime checks enforce shape, unique
IDs, bounded depth and allowed URL protocols. Schema metadata describes the
top-level item properties; recursive descendants retain runtime validation.
