import "../status/status-icon.ts";
import { FieldSelectionModel, fieldPathReachable, type FieldSelectionChange, type FieldSelectionOffered } from "../field-selection/model.ts";
import "../field-selection/field-selection.ts";

/** The Columns panel tree, without the search box or the All / Direct / Related choice. */
const COLUMN_FIELDS_CHROME = Object.freeze({ search: false, filter: false });
import { columnField, columnFieldSource, columnPath, columnPathTitle, offerStoredColumnPaths, readableColumn } from "./column-fields.ts";
import { actionIcons } from "../action-icons.ts";
import { defineMessages, messagesOf } from "../messages/messages.ts";
import { failedOutcome, OUTCOME_TEXT, problemsView, validatePersonal } from "../problems/config.ts";
import { presentField, resolveFieldPresentation, validateFieldPresentations, type FieldPresentations, type FieldPresentation } from "../field/presentation.ts";
import { computed, effect, signal, untracked, type ReadonlySignal } from "@preact/signals-core";
import {
  isRelative,
  progressPolicy,
  type ProgressPolicy,
  FilterDraft,
  filterOperators as metadataOperators,
  describeCriteria,
  exportCsv,
  type CsvOptions,
  type Aggregate,
  type Summary,
  selectionPublication,
  EditModel,
  editPublication,
  keyText,
  ODataError,
  Tree,
  type Collection,
  type CollectionOptions,
  type Selection,
  type Query,
  type FilterMode,
  type FilterNode,
  type TreeRow,
  type FieldRules,
  type Criteria,
  type DataContext,
  type Entity,
  type Field,
  type EntityType,
  type Grouping,
  type GroupingHeader,
  type Groups,
  type KeyText,
  type Preferences,
  type RegionalFormats,
  type Value,
  isDeliberate,
} from "@getaster/data";
import { fadeIn, measureKeys, playKeys, stillRows } from "../continuity.ts";
import { motionAt } from "../motion.ts";
import { preferencesOf } from "../preferences/scope.ts";
import { html, nothing } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { AsterElement, define, each, scopeOf, uid, type View } from "../base/element.ts";
import { dragPreview, holds, pressDrag, type DragPreview } from "../base/drag.ts";
import { inlineSign, inlineSpan, inlineStep, isRtl, scrollFromStart, scrollToStart } from "../base/direction.ts";
import { formatValue } from "../field/values.ts";
import { controlFor } from "../form/controls.ts";
import { announce } from "../base/announce.ts";
// Registers aster-toaster, which the grid creates for tree-move messages.
import "../toast/toast.ts";
import type { Toaster } from "../toast/toast.ts";
import { PickerOptions } from "../picker/picker.ts";
import { CalendarState, calendarView, closeOutside } from "../date/calendar.ts";
import { formatDate, today } from "../date/dates.ts";
import { absoluteTime } from "../format.ts";
import { anchorName, anchorPlace, openWhen } from "../overlay/anchor.ts";
import { styles, type StyleEntries } from "../base/styles.ts";
import type { Menu, MenuItem } from "../menu/menu.ts";
import "../menu/menu.ts";
import "../progress/status.ts";
import "../select/choice-element.ts";
import "../filter/filter-builder.ts";
import type { Dialog } from "../dialog/dialog.ts";
import "../button/button.ts";
import "../tree/navigator.ts";
import { treeChildLevel, treeOutdentParents, treeParent, treePathIncludes, type GridTreeMove, type GridTreeReorder, type GridTreeReparent } from "./tree-move.ts";
import "../dialog/dialog.ts";
import type { Option } from "../select/choice.ts";
import { containsText, parseRange, rangeText, withDate } from "./filters.ts";
import { weekStart } from "../regional/input.ts";
import { gridHeaderControls, gridSortMenu } from "./header.ts";
import { RowHeights } from "./rows.ts";
import {
  defaultView,
  effectiveColumns,
  effectiveFrozen,
  effectiveGroups,
  groupFields,
  freezeThrough,
  isNumeric,
  loadViews,
  moveColumn,
  naturalWidth,
  nudgeColumn,
  reconcile,
  removeSort,
  setFilter,
  setGroup,
  setHidden,
  setWidth,
  sortBy,
  sortDirection,
  storeViews,
  track,
  viewQuery,
  viewRefusals,
  criteriaFields,
  type GridColumn,
  type GridView,
  type SavedViews,
  type ViewCapabilities,
  type ViewRefusal,
} from "./view.ts";
import { columnDiscoverable, policyPermits, type Capability, type CapabilityValue, type FieldPolicy, type GridPolicy } from "./policy.ts";
import {
  cellText,
  labelText,
  mappedValue,
  styleCell,
  styleRow,
  validateGridLabels,
  validateGridPresentation,
  type GridLabel,
  type GridLabels,
  type GridPresentation,
  type MappedValue,
} from "./appearance.ts";
import { frozenRelease, narrowLayout, validateResponsive, type GridNarrowLayout, type GridResponsive } from "./responsive.ts";
import { filterOperatorLabel } from "../rule/operators.ts";
import {
  editMode as featureEditMode,
  feature,
  multiSort as featureMultiSort,
  paged as featurePaged,
  selectionAppearance as featureSelectionAppearance,
  selectionColumn as featureSelectionColumn,
  validateFeatures,
  withFeature,
  withoutFeature,
  type GridFeature,
} from "./features.ts";
export type { GridFeature } from "./features.ts";

const GRID_TEXT = defineMessages("aster.gridText", {
  expressionUnreadable: "This saved expression cannot be read. Clear it or restore a valid expression.",
  relatedFilterUnavailable: "Filtering a related column is not available in this grid.",
  unsavedChanges: "Unsaved changes",
  unsavedNote: "This {noun} has unsaved changes.",
  askSave: "Save",
  askDiscard: "Discard",
  askKeepEditing: "Keep editing",
  editRefused: "Editing {field} isn’t allowed on this page.",
  conflictNote: "Someone else changed {fields} while you were editing.",
  keepMine: "Keep mine",
  takeTheirs: "Take theirs",
  filterUnreadable: "This saved expression cannot be read. Build a replacement or cancel to keep it.",
  filterSavingRow: "Saving the current row before applying…",
  filterQueryChanged: "The grid query changed while you were editing. Reload its current expression before applying.",
  advancedTitle: "{label}: advanced filter",
  advancedHint: "This expression combines with column filters and the page’s query constraints.",
  reloadExpression: "Reload current expression",
  close: "Close",
  changeCondition: "{reason} Change that condition to apply the filter.",
  removeCondition: "{reason} Remove that condition to apply the filter.",
  filterRowNotSaved: "The current row could not be saved. Your filter draft is still available.",
  any: "Any",
  yes: "Yes",
  no: "No",
  none: "None",
  datePlaceholder: ">=1 Oct 2026",
  numberPlaceholder: ">5 or 1..3",
  containsPlaceholder: "Contains",
  selectLimit: "Select at most {max} ordered items. Deselect an item to add another.",
  movedTo: "Moved to selection position {position}.",
  selectRow: "Select {name}",
  deselectRow: "Deselect {name}",
  selectedRow: "Selected {name}",
  selectAllUnder: "Select all under {name}, some are selected",
  selectionPosition: "Selection {position} of {total}.",
  moveEarlier: "Move {name} earlier in selection",
  moveLater: "Move {name} later in selection",
  clearLoaded: "Clear the selection of loaded rows",
  selectAllSome: "Select all loaded rows, some are selected",
  selectAll: "Select all loaded rows",
  keptRow: "Kept {count} selected row not loaded here.",
  keptRows: "Kept {count} selected rows not loaded here.",
  selection: "Selection",
  rowNotSaved: "The row couldn’t be saved.",
  rowNotSavedNamed: "Row “{row}” wasn’t saved.",
  rowNotSavedPlain: "A row wasn’t saved.",
  rowUnconfirmedNamed: "Check whether row “{row}” was saved.",
  rowUnconfirmedPlain: "Check whether a row was saved.",
  showRow: "Show row",
  problemAt: "{label}: {message}",
});

/** Where a non-focus scroll puts the requested row or cell. */
export type GridScrollAlign = "start" | "center" | "end" | "nearest";

/** How a column shows a foreign key: the related set and the field to show. */
export interface Lookup {
  readonly set: string;
  readonly display: string;
}

/** An exact total over the grid query; count needs no field. */
export type GridSummary =
  | { readonly method: "count"; readonly label?: string }
  | { readonly method: Aggregate["method"]; readonly field: string; readonly label?: string };

/** Export visible metadata columns, in view order. */
export interface GridCsvOptions extends Omit<CsvOptions, "keys"> {
  /** All filtered results by default, or shared selection in pick order. */
  readonly scope?: "query" | "selection";
}

/** Which grid chrome is shown. */
export interface GridChrome {
  /** The toolbar above the table. Default `true`; hide it with `showToolbar`. */
  readonly toolbar?: boolean;
  /** The column header row. Default `true`. When hidden it stays in the accessibility tree. */
  readonly header?: boolean;
  /** The filter row: `"auto"` (default) follows the view and the Filters button; `true` forces it open; `false` removes it. */
  readonly filterRow?: "auto" | boolean;
  /** The per-header menu button. Default `true`; `false` removes it and the header's keyboard menu. */
  readonly headerMenu?: boolean;
  /** The paging bar. Default `true`; shown only when a `page` feature is configured. */
  readonly pagingBar?: boolean;
  /** In-cell controls for shared selection. Defaults to hidden for single selection in tree grids and shown otherwise. */
  readonly selectionPicks?: boolean;
}

/** Which controls the toolbar shows. Standard controls default to on. */
export interface GridToolbar {
  /** Show the grid's count or supply text from a separate count. Defaults to hidden in a tree. */
  readonly count?: boolean | { readonly text: string };
  /** The Sort panel button. Default `true`. */
  readonly sort?: boolean;
  /** The filter-row toggle. Default `true`; hidden when `chrome.filterRow` is false. */
  readonly filters?: boolean;
  /** The advanced filter button. Default `true`. */
  readonly advanced?: boolean;
  /** The Columns panel button. Default `true`. */
  readonly columns?: boolean;
  /** The Views panel button, when `persist` is set. Default `true`. */
  readonly views?: boolean;
  /** Expand all / Collapse all in a tree grid. Default `true`. */
  readonly expandAll?: boolean;
  /** An optional Add button after Views. The host owns the action. */
  readonly add?: { readonly label: string; readonly run: (opener: HTMLElement) => void; readonly opensDialog?: boolean };
  /** A host view placed at the end of the toolbar, after the built-in controls. */
  readonly extra?: View;
}

type Panel = "sort" | "columns" | "views";

/** A row as row controls and expansion content see it; read inside a render, it updates them. */
export interface RowState {
  readonly key: KeyText;
  readonly entity: Entity;
  readonly expanded: boolean;
  readonly editable: boolean;
}

/** A button of a row's floating controls. */
export interface RowControl {
  readonly label: string;
  readonly icon: View;
  readonly run: () => void;
}

/**
 * The content a row expands into. Its state outlives the DOM: scrolled out
 * of view and back, it's the same editor. `dirty`, `save` and `discard` let
 * the grid ask before closing over unsaved changes.
 */
export interface ExpansionEditor {
  readonly view: View;
  readonly dirty?: ReadonlySignal<boolean>;
  save?(): Promise<boolean>;
  discard?(): void;
  dispose?(): void;
}

export interface Expansion {
  content(row: RowState): ExpansionEditor;
  /** Whether a record may expand; all may by default. */
  canExpand?(entity: Entity): boolean;
  /** Expanding a row closes the one already open. */
  single?: boolean;
  /** At most this many open at once; another is refused with a message. */
  limit?: number;
  /** The record's name in messages ("task"). */
  noun?: string;
}

/** Makes the grid a tree grid over a self-referencing set. */
export interface GridTree {
  /** The field holding a record's parent key. */
  readonly parentField: string;
  /** The parent value of top-level records; null by default. */
  readonly rootValue?: Value;
  /** `keepAncestors` (the default) shows a filter's matches with the paths to them. */
  readonly filterMode?: FilterMode;
  /** Shows a move grip and enables dragging where a save path and policy allow it. */
  readonly draggable?: boolean;
  /** Whether a move may change a row's parent. Default `true`. */
  readonly reparent?: boolean;
  /** Whether a row may be dropped on a leaf. Default `true`; `false` accepts folders and the top level. */
  readonly dropOnLeaves?: boolean;
  /** Fast, synchronous check. Return a reason to refuse a move, or undefined to allow it. */
  readonly canMove?: (move: GridTreeMove, tree: Tree) => string | undefined;
  /** Saves a sibling move. Its presence enables before/after drops and keyboard ordering. */
  readonly reorder?: (move: GridTreeReorder) => Promise<void>;
  /** Saves a parent change instead of updating the parent field directly. */
  readonly saveReparent?: (move: GridTreeReparent) => Promise<void>;
  /** Levels opened when the tree first loads, below the top level. Default `0`; bounded by `openLimit`. */
  readonly autoOpen?: number;
  /** Openers in the first column. Default `true`. */
  readonly showOpener?: boolean;
  /** A template before a folder's title, when it has children. */
  readonly folderIcon?: View;
  /** A template before a leaf's title. */
  readonly nodeIcon?: View;
  /** Selecting a row applies to its loaded descendants too. Needs a multiple shared Selection. Default `false`. */
  readonly cascadeSelection?: boolean;
  /** Rows per level load. Default the data core's 100. */
  readonly pageSize?: number;
  /** Matches beyond this make keep-ancestors give up. Default the data core's 8000. */
  readonly matchLimit?: number;
  /** Folders opened at most to show where matches are; also bounds Expand all. Default 200. */
  readonly openLimit?: number;
}

interface TreeDropTarget {
  readonly el: HTMLElement;
  readonly move: GridTreeMove;
}

/** A line of the grid: a group's header, or a record (not loaded yet when `key` is undefined). */
type Item =
  | GroupingHeader
  | {
      readonly kind: "row";
      readonly key: KeyText | undefined;
      readonly collection: Collection | undefined;
      readonly local: number;
      readonly parent?: string;
      readonly level?: number;
      readonly position?: number;
      readonly siblings?: number;
      /** In a tree grid: the node's level, place among its siblings, and folder state. */
      readonly node?: TreeRow;
    };

/** What the virtualizer lays out: a key per line, and the line itself on demand. */
interface Layout {
  readonly keys: readonly (string | undefined)[];
  /** Records the lines stand for (top-level records for a tree); `undefined` until known. */
  readonly total: number | undefined;
  /** Without a server count: at least this many records, and more may follow. */
  readonly atLeast?: number;
  /** `total` is the server's estimate, not a count. */
  readonly estimate?: boolean;
  /** The absolute position of line 0, when the grid shows one page at a time. */
  readonly first?: number;
  readonly groups: number | undefined;
  at(index: number): Item;
}

const OVERSCAN = 400;
/** How long a deliberate change waits for its rows before they appear without motion. */
const DELIBERATE_LIMIT_MS = 400;
/** Rows just outside the viewport that still take part in motion. */
const ROW_MARGIN = 40;
/** More rows than this passing others fade into place instead. */
const CROSSING = 3;
/** The leading selection column's track, kept in step with the stylesheet. */
const SELECT_WIDTH = 44;

/** A count that isn't exact: an estimate, or an uncounted collection's, which includes a page that may not exist. */
const atLeast = (c: Collection): { atLeast?: number; estimate?: boolean } =>
  c.count.value === undefined || c.counted.value ? {}
  : c.estimated.value ? { estimate: true }
  : { atLeast: Math.max(0, c.count.value - c.pageSize) };
const FILTER_DELAY = 300;

/** An estimate to two significant figures: its last digits aren't known. */
function roughly(n: number): number {
  if (n < 100) return n;
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / step) * step;
}
/** Active-cell rows above the records: the header row, and the filter row when shown. */
const HEADER = -2;
const FILTER_ROW = -1;

/**
 * A virtualized grid over an entity set, shaped by a view the person can
 * change: sort, filter, hide, reorder, resize, freeze; their view is kept
 * per browser with `persist`, and named views can be saved.
 *
 * Layout is CSS: the columns are one `grid-template-columns`, each row is a
 * subgrid, the header and frozen columns are sticky. JS keeps only the rows
 * near the viewport in the DOM (spacers stand for the rest), measures row
 * heights with a ResizeObserver, and writes column tracks as a variable.
 *
 * The collection's query follows the view; rows load by page as they come
 * into view, and ones not loaded yet show as placeholders. Focus is on the
 * grid; its active cell is `aria-activedescendant`. Shared picks are separate
 * from focus; an owned grid without shared selection chooses the active row.
 */
/** An arrow key as a step along the reading direction at the handler's element. */
function step(e: KeyboardEvent): -1 | 0 | 1 {
  return inlineStep(e.key, (e.currentTarget as Element | null) ?? (e.target as Element));
}

export class Grid extends AsterElement {
  readonly #fieldPresentation = this.prop<FieldPresentations>({});
  /** Shared display overrides by field and semantic type. */
  get fieldPresentation(): FieldPresentations { return this.#fieldPresentation.value; }
  set fieldPresentation(value: FieldPresentations) {
    validateFieldPresentations(value);
    this.#fieldPresentation.value = value;
  }

  readonly #filterDraft = signal<FilterDraft | undefined>(undefined);
  readonly #filterBusy = signal(false);
  readonly #filterNote = signal("");
  #filterGeneration = 0;
  #filterOpener: HTMLElement | null = null;
  #filterSnapshot = "";
  #filterOwner: DataContext | undefined;
  #filterShow = false;
  readonly #criteriaCheck = computed(() => {
    const criteria = this.#view.value?.criteria;
    const ctx = this.#ctx.value;
    if (!criteria || !ctx || !this.set) return undefined;
    try { return new FilterDraft(ctx.schema, this.set, criteria).result.value; }
    catch { return { valid: false, criteria: undefined, problems: [{ id: "", message: GRID_TEXT.in(messagesOf(this), "expressionUnreadable") }] }; }
  });
  readonly #ctx = this.prop<DataContext | undefined>(undefined);
  readonly #set = this.prop("");
  readonly #binding = this.prop<Collection | undefined>(undefined);
  readonly #selection = this.prop<Selection | undefined>(undefined);
  readonly #policy = this.prop<GridPolicy>({});
  readonly #features = this.prop<readonly GridFeature[]>([]);
  readonly #responsive = this.prop<GridResponsive>(Object.freeze({}));
  /** Bumped on a policy change, so effects that rebuild the query follow it. */
  readonly #capabilitiesVersion = signal(0);
  readonly #driftDismissed = signal("");
  #ownsCollection = false;
  #bound: Collection | undefined;
  #boundQuery: Query | undefined;
  #boundBase: Criteria | undefined;
  #selectionAnchor: { key: KeyText; index: number; query: Query } | undefined;
  readonly #selectionNote = signal("");
  readonly #selectionInside = signal<KeyText | undefined>(undefined);
  readonly #activeKey = signal<KeyText | undefined>(undefined);
  readonly #groupFocus = signal<{ id: string; path: readonly Value[] } | undefined>(undefined);
  #focusRequest = 0;
  #scrollRequest = 0;
  #viewRequest = 0;
  readonly #pendingFocus = signal<number | undefined>(undefined);
  #focusBefore: Element | null = null;
  #groupToolFocus: { field: string | undefined; action: string } | undefined;
  readonly #base = this.prop<Criteria | undefined>(undefined);
  readonly #view = this.prop<GridView | undefined>(undefined);
  /** Entries the current view keeps but the derived query leaves out. */
  readonly #drift = computed((): readonly (ViewRefusal & { readonly reason: string })[] => {
    const view = this.#view.value;
    if (!view) return [];
    const seen = new Set<string>();
    const out: (ViewRefusal & { readonly reason: string })[] = [];
    for (const entry of viewRefusals(view, this.#capabilities())) {
      const id = `${entry.kind}:${entry.field}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const reason = this.#refusalReason(entry);
      out.push({ ...entry, reason: reason ?? this.#text("driftFallbackReason", { field: this.#title(entry.field) }) });
    }
    const hidden = view.criteria ? this.#hiddenRelated(view.criteria) : undefined;
    if (hidden && !out.some((entry) => entry.kind === "criteria")) {
      out.push({ kind: "criteria", field: hidden, reason: this.#text("filterServiceRefused", { field: this.#title(hidden) }) });
    }
    return out;
  });
  readonly #label = this.prop("");
  readonly #publish = this.prop("");
  readonly #persist = this.prop("");
  readonly #preferences = this.prop<Preferences | undefined>(undefined);
  readonly #presentation = this.prop<GridPresentation>({});
  readonly #labels = this.prop<GridLabels>({});
  readonly #lookups = this.prop<Readonly<Record<string, Lookup>>>({});
  readonly #summaries = this.prop<readonly GridSummary[]>([]);
  readonly #progressPolicy = this.prop<ProgressPolicy>({});
  #summary: Summary | undefined;
  #summaryConfig: readonly GridSummary[] | undefined;
  #summaryCollection: Collection | undefined;
  #summaryContext: DataContext | undefined;
  readonly #empty = this.prop<View | string>(nothing);
  readonly #loading = this.prop<View>(nothing);
  readonly #loadingMessage = this.prop<string | undefined>(undefined);
  readonly #errorView = this.prop<((error: unknown, retry: () => void) => View) | undefined>(undefined);
  readonly #autoFetch = this.prop(true);
  readonly #pageSize = this.prop(100);
  readonly #keepPages = this.prop<number | undefined>(undefined);
  readonly #exactCount = this.prop(false);
  /** The page shown in paged mode, zero-based. */
  readonly #page = signal(0);
  /** Set by refresh() or the first interaction; autoFetch false waits for it. */
  readonly #demand = signal(false);
  readonly #chrome = this.prop<GridChrome>({});
  readonly #toolbarOptions = this.prop<GridToolbar>({});
  readonly #treeOptions = this.prop<GridTree | undefined>(undefined);
  readonly #movingTree = signal(false);
  readonly #treeDestination = signal<{ readonly key: KeyText; readonly title: string } | undefined>(undefined);
  readonly #treeMoveError = signal<string | undefined>(undefined);
  #treeDragEnd = -Infinity;
  readonly #rowControls = this.prop<((row: RowState) => readonly RowControl[] | undefined) | undefined>(undefined);
  readonly #expansion = this.prop<Expansion | undefined>(undefined);
  /** Expanded records' keys, in the order they opened (not group headers). */
  readonly #open = signal<readonly KeyText[]>([]);
  readonly #editors = new Map<KeyText, ExpansionEditor>();
  readonly #savingExpansions = signal<ReadonlySet<KeyText>>(new Set());
  /** The expanded row being asked about unsaved changes. */
  readonly #asking = signal<KeyText | undefined>(undefined);
  #tree: Tree | undefined;
  /** The filter cell whose calendar is open. */
  readonly #filterCalendar = new CalendarState();
  readonly #filterCalendarField = this.prop<string | undefined>(undefined);
  readonly #rowMenu = this.prop<(entity: Entity, key: KeyText) => readonly MenuItem[]>(() => []);
  readonly #columnMenu = this.prop<(field: string) => readonly MenuItem[]>(() => []);
  readonly #filterOperators = this.prop<Readonly<Record<string, readonly string[]>>>({});
  readonly #rules = this.prop<Readonly<Record<string, FieldRules>>>({});
  readonly #editing = signal<{ readonly key: KeyText; readonly field: string; readonly column: number; readonly edit: EditModel; readonly stop: () => void } | undefined>(undefined);

  readonly #id = uid("aster-grid");
  readonly #heights = new RowHeights(37);
  readonly #version = signal(0);
  readonly #top = signal(0);
  readonly #viewport = signal(600);
  readonly #active = signal({ row: 0, col: 0 });
  readonly #panel = signal<Panel | undefined>(undefined);
  readonly #showFilters = signal(false);
  readonly #filterText = signal<Readonly<Record<string, string>>>({});
  readonly #filterErrors = signal<Readonly<Record<string, string>>>({});
  readonly #saved = signal<SavedViews>({ named: {} });
  #offered: GridView | undefined;
  #collection: Collection | undefined;
  readonly #selected = signal<KeyText | undefined>(undefined);
  /** The row being dragged, faint where it was until it is dropped and saved. */
  readonly #lifted = signal<KeyText | undefined>(undefined);
  #grouping: Grouping | undefined;
  readonly #options = new Map<string, PickerOptions>();
  #observer: ResizeObserver | undefined;
  /** The scroll box the observer watches, and its width when last measured. */
  #scrollBox: HTMLElement | undefined;
  #scrollWidth = 0;
  /** The rows the observer watches. A removed row must go: it would report 0×0 out of the document. */
  readonly #observedRows = new Set<HTMLElement>();
  /** The rows last shown, kept in place and out of reach while a new query loads its first rows. */
  #held: { readonly collection: unknown; readonly top: number; readonly bottom: number; readonly rows: unknown;
    readonly countText: string | undefined; readonly rowCount: number } | undefined;
  #holding = false;
  /** A new query goes to the top once its rows replace the held ones. */
  #toTopPending = false;
  /**
   * Where the rows were when a person asked for a sort, grouping, filter or
   * a group to open or close, until the rows it produces render. A query
   * change waits for its first rows; a group plays on its next render.
   */
  #intent: {
    readonly first: Map<string, DOMRect>; readonly timer: ReturnType<typeof setTimeout>; readonly query: boolean;
    readonly still: (() => HTMLElement) | undefined;
    /** The group being opened or closed, and how many rows there were: it plays once they change. */
    /** A group or tree node opening or closing, and how many rows there were before. */
    readonly group: { readonly id: string; readonly rows: number } | undefined;
  } | undefined;
  /** The row whose edit is being saved: if saving moves it, it slides to its new place. */
  #saving: { readonly key: KeyText; keys: readonly (KeyText | undefined)[] | undefined } | undefined;
  /** The group just opened, and the timer that ends its reveal: meanwhile its rows fade in and its placeholders stay blank. */
  #revealing: [id: string, timer: ReturnType<typeof setTimeout>] | undefined;
  readonly #filterTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #anchor: { index: number; delta: number } | undefined;
  /**
   * The row the keyboard last moved to, kept in view until it has been drawn
   * and measured. Until then its place comes from estimates, and the browser
   * may move the scroll position while rows are replaced (WebKit does, when
   * placeholders give way to loaded rows); the user scrolling lets it go.
   */
  #reveal: number | undefined;
  #shownColumn = 0;
  readonly #pendingSizes = new Set<HTMLElement>();
  #sizeFrame = 0;

  get ctx(): DataContext | undefined {
    return this.#ctx.value;
  }
  set ctx(v: DataContext | undefined) {
    this.#ctx.value = v;
  }
  /** The entity set the grid shows. */
  get set(): string {
    return this.#binding.value?.query.set ?? this.#selection.value?.collection.query.set ?? this.#set.value;
  }
  set set(v: string) {
    this.#set.value = v;
  }
  /** Criteria every row meets, beneath the view's own filters. */
  get base(): Criteria | undefined {
    return this.#base.value;
  }
  set base(v: Criteria | undefined) {
    if (isDeliberate() && JSON.stringify(v) !== JSON.stringify(this.#base.peek())) this.#intend(true);
    this.#base.value = v;
  }
  /** The view in use. Set by the page, it's also what Reset goes back to. */
  get view(): GridView | undefined {
    return this.#view.value;
  }
  set view(v: GridView | undefined) {
    if (groupFields(v).length && this.#external()) throw new Error("A shared collection grid supports flat rows; grouping uses an owned collection");
    for (const column of v?.columns ?? []) if (column.sortField !== undefined && (typeof column.sortField !== "string" || !column.sortField.trim())) throw new TypeError("Column sortField must be a nonempty server field path");
    this.#offered ??= v;
    this.#viewRequest++;
    if (isDeliberate()) this.#intendView(v);
    this.#view.value = v;
  }
  get label(): string {
    return this.#label.value;
  }
  set label(v: string) {
    this.#label.value = v;
  }
  /** The page-scope key for the view and selection. */
  get publish(): string {
    return this.#publish.value;
  }
  set publish(v: string) {
    this.#publish.value = v;
  }
  /** Where `persist` keeps views. Default: the nearest provided preferences, else this browser's storage. */
  get preferences(): Preferences {
    return this.#preferences.value ?? preferencesOf(this);
  }
  set preferences(v: Preferences | undefined) {
    this.#preferences.value = v;
  }
  /** Keeps the person's views in the preferences under this name. */
  get persist(): string {
    return this.#persist.value;
  }
  set persist(v: string) {
    this.#persist.value = v;
  }
  /**
   * Declarative presentation: per-column titles, alignment, value maps and
   * formats, row and cell classes, and hilites. Default `{}`, which keeps
   * today's rendering. Renderers and formatters (JavaScript) outrank these
   * plain-data display overrides for cell content.
   */
  get presentation(): GridPresentation { return this.#presentation.value; }
  set presentation(value: GridPresentation) {
    validateGridPresentation(value, true);
    this.#presentation.value = { ...value };
  }
  /**
   * The grid's overridable strings. Every entry is optional; a missing entry
   * keeps today's text, and `{name}` placeholders are filled by the grid.
   * A stopgap before full i18n, not an i18n engine.
   */
  get labels(): GridLabels { return this.#labels.value; }
  set labels(value: GridLabels) {
    validateGridLabels(value);
    this.#labels.value = { ...value };
  }
  /** Exact overall totals and, when grouped, totals on each group header. */
  get summaries(): readonly GridSummary[] { return this.#summaries.value; }
  set summaries(value: readonly GridSummary[]) {
    if (value.length && this.#treeOptions.peek()) throw new Error("Tree summaries require an explicit query through the data summary API");
    this.#summaries.value = value.map((item) => ({ ...item }));
  }

  /** Fresh server values; custom DOM renderers and lookup labels are not exported. */
  async exportCsv(options: GridCsvOptions = {}): Promise<string> {
    const ctx = this.#ctx.peek();
    const collection = this.#collection;
    const view = this.#view.peek();
    if (!ctx || !collection || !view) throw new Error("Connect a grid before exporting");
    if (this.#tree) throw new Error("Tree export requires an explicit query through the data export API");
    if (this.#editing.peek()?.edit.dirty.value) throw new Error("Finish editing before exporting");
    const { scope = "query", ...csv } = options;
    if (scope !== "query" && scope !== "selection") throw new Error("Unknown export scope");
    const selection = this.#selection.peek();
    if (scope === "selection" && !selection) throw new Error("Selection export requires a shared Selection");
    const columns = this.#visibleColumns(view).map((c) => ({ field: c.field }));
    return exportCsv(ctx, collection.query, columns, { ...csv, ...(scope === "selection" ? { keys: selection!.keys.peek() } : {}) });
  }

  /** Foreign keys shown by a related record's field, by column. */
  get lookups(): Readonly<Record<string, Lookup>> {
    return this.#lookups.value;
  }
  set lookups(v: Readonly<Record<string, Lookup>>) {
    this.#lookups.value = v;
  }
  /** The page's actions for a row, shown first in its menu (right-click, Shift+F10, the Menu key). */
  get rowMenu(): (entity: Entity, key: KeyText) => readonly MenuItem[] {
    return this.#rowMenu.value;
  }
  set rowMenu(v: (entity: Entity, key: KeyText) => readonly MenuItem[]) {
    this.#rowMenu.value = v;
  }
  /**
   * The page's actions for a column, shown first in its menu. Read each time
   * a menu opens. Default: no items.
   */
  get columnMenu(): (field: string) => readonly MenuItem[] {
    return this.#columnMenu.value;
  }
  set columnMenu(v: (field: string) => readonly MenuItem[]) {
    this.#columnMenu.value = v;
  }
  /**
   * Per-field operator allowlists for filtering, by column field. Each entry
   * narrows the operators the metadata offers; it can never add one. Default
   * `{}`: the metadata's operators.
   */
  get filterOperators(): Readonly<Record<string, readonly string[]>> {
    return this.#filterOperators.value;
  }
  set filterOperators(v: Readonly<Record<string, readonly string[]>>) {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new TypeError("filterOperators must be a record of operator lists");
    for (const [field, list] of Object.entries(v)) {
      if (!Array.isArray(list) || list.some((op) => typeof op !== "string" || !op)) throw new TypeError(`filterOperators.${field} must be a list of operators`);
    }
    this.#filterOperators.value = Object.fromEntries(Object.entries(v).map(([field, list]) => [field, [...list]]));
  }
  /**
   * A tree grid: the first column shows each record's level with an opener;
   * levels load as they open; a filter keeps the path to each match. Set it
   * before the grid connects.
   */
  get tree(): GridTree | undefined {
    return this.#treeOptions.value;
  }
  set tree(v: GridTree | undefined) {
    if (v && this.#binding.peek()) throw new Error("A shared collection grid supports flat rows");
    if (v && this.#summaries.peek().length) throw new Error("Tree summaries require an explicit query through the data summary API");
    this.#treeOptions.value = v;
  }
  /** The lazy group hierarchy of an owned grouped grid. */
  get groupingModel(): Grouping | undefined { return this.#grouping; }

  /** The tree model, in a tree grid: open state, reveal, move. */
  get treeModel(): Tree | undefined {
    return this.#tree;
  }
  /**
   * Floating controls for each row, recomputed from its state. They show on
   * hover, on the selected and the active row; Tab reaches them from the
   * grid, ←/→ move between them, Escape goes back. Return `undefined` for
   * Grid's defaults or an empty array to hide all controls for that row.
   */
  get rowControls(): ((row: RowState) => readonly RowControl[] | undefined) | undefined {
    return this.#rowControls.value;
  }
  set rowControls(v: ((row: RowState) => readonly RowControl[] | undefined) | undefined) {
    this.#rowControls.value = v;
  }
  /** Rows expand in place into content the page supplies (double-click, or `expand`). */
  get expansion(): Expansion | undefined {
    return this.#expansion.value;
  }
  set expansion(v: Expansion | undefined) {
    this.#expansion.value = v;
  }
  /** Keys of the expanded rows, in the order they opened. */
  get expanded(): ReadonlySignal<readonly KeyText[]> {
    return this.#open;
  }

  /**
   * Expands a row and moves focus into its content. Refused (false) for a
   * record that can't expand, or over the limit, which says so.
   */
  expand(key: KeyText): boolean {
    const expansion = this.#expansion.peek();
    const entity = this.#entity(key);
    if (!expansion || !entity || (expansion.canExpand && !expansion.canExpand(entity))) return false;
    const open = this.#open.peek();
    if (open.includes(key)) return true;
    if (expansion.single && open.length) {
      const other = open[0]!;
      if (this.#savingExpansions.peek().has(other)) return false;
      if (this.#editors.get(other)?.dirty?.peek()) {
        this.#asking.value = other;
        return false;
      }
      this.#close(other, false);
    } else if (expansion.limit !== undefined && open.length >= expansion.limit) {
      const noun = expansion.noun ?? "row";
      const text = this.#text("expansionLimit", { limit: expansion.limit, noun: expansion.limit === 1 ? noun : `${noun}s` });
      announce(text);
      this.#refused.value = text;
      return false;
    }
    this.#refused.value = undefined;
    this.#editors.set(key, expansion.content(this.#rowState(key, entity, true)));
    this.#open.value = [...this.#open.peek(), key];
    this.#focusExpansion(key);
    return true;
  }

  /**
   * Focus goes to the content's first field, or else its first control, once
   * it has rendered; unless focus has moved to something else meanwhile, as
   * when the content focuses a control itself or the person has clicked. A
   * control that opened the row and was then re-rendered leaves focus on the
   * body, which isn't a move.
   */
  #focusExpansion(key: KeyText, frames = 10, from = document.activeElement): void {
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (now !== from && now !== null && now !== document.body) return;
      const content = this.querySelector<HTMLElement>(`.aster-grid-row[data-key="${CSS.escape(key)}"] .aster-grid-expansion`);
      const target =
        content?.querySelector<HTMLElement>("input:not([type='hidden']), textarea, select, [role='combobox']") ??
        (frames === 0 ? content?.querySelector<HTMLElement>("button, [tabindex='0']") : null);
      if (target) target.focus();
      else if (frames > 0) this.#focusExpansion(key, frames - 1, from);
    });
  }

  /**
   * Collapses a row. `ask` (the default) asks first when it has unsaved
   * changes; `discard` drops them on purpose; `save` saves, and stays open
   * if that fails.
   */
  async collapse(key: KeyText, how: "ask" | "discard" | "save" = "ask"): Promise<boolean> {
    const editor = this.#editors.get(key);
    if (!editor) return true;
    const saving = this.#savingExpansions.peek();
    if (saving.has(key)) return false;
    if (how === "save" && editor.save) {
      this.#savingExpansions.value = new Set([...saving, key]);
      this.#refused.value = undefined;
      try {
        if (!(await editor.save())) return false;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.#refused.value = message;
        announce(message);
        return false;
      } finally {
        this.#savingExpansions.value = new Set([...this.#savingExpansions.peek()].filter((pending) => pending !== key));
      }
    } else if (how === "discard") {
      editor.discard?.();
    } else if (how === "ask" && editor.dirty?.peek()) {
      this.#asking.value = key;
      requestAnimationFrame(() => this.querySelector<HTMLElement>(".aster-grid-asking button")?.focus());
      return false;
    }
    this.#close(key, true);
    return true;
  }

  readonly #refused = signal<string | undefined>(undefined);

  #close(key: KeyText, refocus: boolean): void {
    if (this.#asking.peek() === key) this.#asking.value = undefined;
    this.#editors.get(key)?.dispose?.();
    this.#editors.delete(key);
    this.#open.value = this.#open.peek().filter((k) => k !== key);
    if (refocus) {
      requestAnimationFrame(() => {
        const row = this.querySelector<HTMLElement>(`.aster-grid-row[data-key="${CSS.escape(key)}"]`);
        (row?.querySelector<HTMLElement>(".aster-grid-controls button") ?? this.querySelector<HTMLElement>(".aster-grid-scroll"))?.focus();
      });
    }
  }

  #failed(edit: EditModel): boolean {
    const outcome = edit.outcome.value;
    return !!outcome && outcome.applied !== "yes" && !edit.conflict.value;
  }

  /**
   * A failed row says what kind of failure it was, then lists the problems on
   * columns with no editor open, each opening that cell's editor. Server text
   * shows only for `personal` codes. It is the row's one announcement.
   */
  #outcomeNote(edit: EditModel, columns: readonly { readonly field: string }[], open: string | undefined): View {
    const messages = messagesOf(this);
    const editable = (name: string) => columns.some(c => c.field === name) && this.#fieldEditable(name) && !this.#collection?.type.field(name)?.computed;
    const view = problemsView(failedOutcome(edit.outcome.value), {
      destinations: [], aliases: {}, personal: this.#personal.value, actions: {},
      rendered: editable, label: name => this.#title(name), fieldErrors: edit.errors.value, messages,
    });
    if (!view) return nothing;
    // Row mode shows every editable cell's message beside it; cell mode only the open one.
    const elsewhere = view.claimed.filter(c => open !== undefined && c.field !== open);
    return html`<div class="aster-grid-row-note aster-error" role="alert">
      <span>${view.heading}${view.body ? ` ${view.body}` : ""}</span>
      ${elsewhere.map(c => html`<button type="button" class="aster-grid-row-problem" @pointerdown=${keepFocus}
        @click=${() => this.#editCell(c.field)}>${GRID_TEXT.text(this, "problemAt", { label: c.label, message: c.message })}</button>`)}
      ${view.notes.map(n => html`<span>${n}</span>`)}
      ${view.reference ? html`<span class="aster-grid-row-reference">${OUTCOME_TEXT.in(messages, "reference", { reference: view.reference })}</span>` : nothing}
    </div>`;
  }

  /** Moves the open editor to another cell of the row being edited, keeping its draft. */
  #editCell(field: string): void {
    const editing = this.#editing.peek();
    if (!editing) return;
    const column = this.#visibleColumns(this.#view.peek()!).findIndex(c => c.field === field);
    if (column < 0) return;
    this.#editing.value = { ...editing, field, column };
    requestAnimationFrame(() => this.#focusEditor(editing.key, column));
  }

  /** A failed row the person can't see: scrolled away, or not in the rows shown. */
  #unseenFailure(): View {
    const editing = this.#editing.value;
    if (!editing || !this.#failed(editing.edit)) return nothing;
    const keys = this.#layout().keys;
    const { start, end } = this.#heights.window(this.#top.value, this.#viewport.value, OVERSCAN);
    const index = keys.indexOf(editing.key);
    if (index >= start && index < end) return nothing;
    const first = this.#visibleColumns(this.#view.peek()!)[0]?.field;
    const entity = this.#entity(editing.key);
    const name = first && entity ? entity[first] : undefined;
    // Only proof that the save didn't apply may say it wasn't saved.
    const refused = editing.edit.outcome.value?.applied === "no";
    const text = typeof name === "string" || typeof name === "number"
      ? GRID_TEXT.text(this, refused ? "rowNotSavedNamed" : "rowUnconfirmedNamed", { row: String(name) })
      : GRID_TEXT.text(this, refused ? "rowNotSavedPlain" : "rowUnconfirmedPlain");
    return html`<span class="aster-grid-note aster-error">${text}${index >= 0 ? html` <button type="button" class="aster-grid-tool"
      @click=${() => { this.#activate(index, editing.column); requestAnimationFrame(() => this.#focusEditor(editing.key, editing.column)); }}>${GRID_TEXT.text(this, "showRow")}</button>` : nothing}</span>`;
  }

  #entity(key: KeyText): Entity | undefined {
    return untracked(() => this.#collection?.record(key)?.entity);
  }

  #rowState(key: KeyText, entity: Entity, expanded: boolean): RowState {
    return { key, entity, expanded, editable: this.#editEnabled() };
  }

  #selectionAllowed(): boolean {
    return this.#policy.value.selectable ?? true;
  }

  /** Whether selection gets a leading checkbox column. */
  #selectionColumnOn(): boolean {
    return featureSelectionColumn(this.#features.value) && this.#selectionAllowed();
  }

  #selectionPicksOn(selection: Selection | undefined): boolean {
    return selection !== undefined && this.#selectionAllowed()
      && (this.#chrome.value.selectionPicks ?? (!this.#treeOptions.value || selection.multiple));
  }

  /** How selected records are highlighted. */
  #selectionAppearance(): "row" | "cell" {
    return featureSelectionAppearance(this.#features.value);
  }

  #restoreSelectionFocus(): void {
    if (!(document.activeElement instanceof Element) || !this.contains(document.activeElement) || !document.activeElement.closest(".aster-grid-selection, .aster-grid-select")) return;
    this.#selectionInside.value = undefined;
    queueMicrotask(() => this.focus({ preventScroll: true }));
  }

  #title(field: string): string {
    const presentation = this.#presentation.value;
    if (presentation.columns?.[field]?.title) return presentation.columns[field]!.title!;
    const ctx = this.#ctx.value;
    const type = this.#collection?.type;
    if (!ctx || !type) return field;
    if (field.includes("/")) {
      const [first, ...rest] = field.split("/");
      const navigation = type.navigation(first!);
      const compact = navigation?.keys.length === 1 ? navigation.keys[0]![0] : undefined;
      const title = compact ? presentation.columns?.[compact]?.title : undefined;
      if (title && navigation) return `${title} › ${columnPathTitle(rest.join("/"), ctx.schema.set(navigation.target).type, ctx.schema)}`;
    }
    return columnPathTitle(field, type, ctx.schema);
  }

  /** One label text, overridden or the shipped default, with placeholders filled. */
  #text(key: GridLabel, values?: Readonly<Record<string, string | number>>, plural?: number): string {
    return labelText(this.#labels.value, key, values, messagesOf(this), plural);
  }

  /** A value the server hides from this person on this record: said, not left blank. */
  #hiddenValue(): View {
    return html`<span class="aster-hidden" title=${this.#text("hiddenTitle")}>${this.#text("hiddenValue")}</span>`;
  }

  /** Whether the page lets this field use a capability, before schema and structure. */
  #policyAllows(capability: keyof FieldPolicy, field: string, fallback: boolean): boolean {
    return policyPermits(this.#policy.value, capability, field, fallback);
  }

  /** Whether the column's own values sort; a lookup column needs its related display path. */
  #structurallySortable(field: string): boolean {
    return !this.#lookups.value[field] || this.#sortPaths.value[field] !== undefined;
  }

  /** Why sorting this field is refused, in precedence order: schema, structure, policy. */
  #sortRefusal(field: string): string | undefined {
    const title = this.#title(field);
    const schema = this.#ctx.value?.schema.sets.get(this.set);
    const navigation = this.#sortPaths.value[field]?.split("/")[0];
    if (schema?.nonSortable.has(field) || (navigation !== undefined && schema?.nonSortable.has(navigation))) return this.#text("sortServiceRefused", { field: title });
    if (!this.#structurallySortable(field)) return this.#text("sortNavigationRefused", { field: title });
    if (!this.#policyAllows("sortable", field, true)) return this.#text("sortPolicyRefused", { field: title });
    return undefined;
  }

  /** Why filtering this field is refused, in precedence order: schema, policy. */
  #filterRefusal(field: string): string | undefined {
    if (field.includes("/")) return GRID_TEXT.text(this, "relatedFilterUnavailable");
    const title = this.#title(field);
    const set = this.#ctx.value?.schema.sets.get(this.set);
    const declared = set?.type.field(field);
    // A field the metadata hides from the UI (UI.Hidden, write-only) is refused like a non-filterable one.
    if (set?.nonFilterable.has(field) || (declared && !readableColumn(declared))) return this.#text("filterServiceRefused", { field: title });
    if (!this.#policyAllows("filterable", field, true)) return this.#text("filterPolicyRefused", { field: title });
    return undefined;
  }

  /**
   * The first field inside a related clause (`any`, `all`, `via`) that the target's metadata hides,
   * as a `navigation/field` path. Top-level fields are #filterRefusal's.
   */
  #hiddenRelated(criteria: Criteria): string | undefined {
    const schema = this.#ctx.value?.schema;
    if (!schema) return undefined;
    const walk = (c: Criteria, type: EntityType, path: string | undefined): string | undefined => {
      if (!c || typeof c !== "object") return undefined;
      switch (c.op) {
        // A restored expression may be malformed; the criteria check reports that, so skip what can't be read.
        case "and":
        case "or":
          if (!Array.isArray(c.args)) return undefined;
          for (const arg of c.args) { const hit = walk(arg, type, path); if (hit) return hit; }
          return undefined;
        case "not":
          return c.arg && typeof c.arg === "object" ? walk(c.arg, type, path) : undefined;
        case "any":
        case "all":
        case "via": {
          const nav = typeof c.field === "string" ? type.navigation(c.field) : undefined;
          const target = nav ? schema.sets.get(nav.target)?.type : undefined;
          return target && c.where && typeof c.where === "object" ? walk(c.where, target, path ? `${path}/${c.field}` : c.field) : undefined;
        }
        default: {
          if (path === undefined) return undefined;
          const node = c as { readonly field?: unknown; readonly other?: unknown };
          for (const name of [node.field, node.other]) {
            const field = typeof name === "string" ? type.field(name) : undefined;
            if (field && !readableColumn(field)) return `${path}/${field.name}`;
          }
          return undefined;
        }
      }
    };
    const own = schema.sets.get(this.set)?.type;
    return own ? walk(criteria, own, undefined) : undefined;
  }

  /** The operators a field may use: the metadata's, narrowed by the page's allowlist. */
  #operators(field: string): readonly string[] {
    const offered = metadataOperators(this.#collection?.type.field(field));
    const allowed = this.#filterOperators.value[field];
    return allowed === undefined ? offered : offered.filter((op) => allowed.includes(op));
  }

  /** Why one filter operator is refused for a field. */
  #filterOperatorRefusal(field: string, op: string): string | undefined {
    if (this.#operators(field).includes(op)) return undefined;
    return this.#text("filterOperatorRefused", { field: this.#title(field), operator: filterOperatorLabel(op, messagesOf(this)) });
  }

  /** Whether a parsed filter row criteria uses only operators the page allows. */
  #criteriaOperatorRefusal(field: string, criteria: Criteria): string | undefined {
    const map = (node: Criteria): string | undefined => {
      if (!node || typeof node !== "object") return undefined;
      const value = node as { readonly op?: string; readonly args?: readonly Criteria[]; readonly arg?: Criteria };
      switch (value.op) {
        case "and":
        case "or":
          return value.args?.map(map).find((reason) => reason !== undefined);
        case "not":
          return value.arg ? map(value.arg) : undefined;
        default:
          return value.op === undefined ? undefined : this.#filterOperatorRefusal(field, value.op);
      }
    };
    return map(criteria);
  }

  /** Why a draft condition uses an operator the page refuses; related-record fields are metadata-only. */
  #draftOperatorRefusal(model: FilterDraft): string | undefined {
    const own = model.schema.set(model.set).type;
    const walk = (node: FilterNode): string | undefined => {
      if (node.kind !== "condition") {
        for (const child of node.children) {
          const reason = walk(child);
          if (reason) return reason;
        }
        return undefined;
      }
      if (!node.field || model.typeFor(node.id) !== own) return undefined;
      return this.#filterOperatorRefusal(node.field, node.op);
    };
    return walk(model.root.peek());
  }

  /** Why grouping by this field is refused, in precedence order: structure, policy. */
  #groupRefusal(field: string): string | undefined {
    const title = this.#title(field);
    if (this.#tree || this.#external()) return this.#text("groupSharedRefused", { field: title });
    const type = this.#collection?.type;
    const entry = type?.field(field);
    if (!entry) return this.#text("groupUnknownRefused", { field: title });
    if (entry.type === "Edm.String" && !entry.allowedValues && (entry.maxLength ?? 0) > 500) return this.#text("groupLongRefused", { field: title });
    if (!this.#policyAllows("groupable", field, true)) return this.#text("groupPolicyRefused", { field: title });
    return undefined;
  }

  /** Whether grouping this field is permitted and possible. */
  #groupable(field: string): boolean {
    return this.#groupRefusal(field) === undefined;
  }

  /** Why resizing this column is refused. */
  #resizeRefusal(field: string): string | undefined {
    return this.#policyAllows("resizable", field, true) ? undefined : this.#text("resizePolicyRefused", { field: this.#title(field) });
  }

  /** Why moving this column is refused. */
  #moveRefusal(field: string): string | undefined {
    return this.#policyAllows("movable", field, true) ? undefined : this.#text("movePolicyRefused", { field: this.#title(field) });
  }

  /** Why hiding this column is refused, in precedence order: the last visible column, policy. */
  #hideRefusal(field: string): string | undefined {
    const view = this.#view.value;
    if (!view) return undefined;
    const visible = this.#visibleColumns(view);
    if (visible.length <= 1 && visible.some((column) => column.field === field)) return this.#text("hideLastRefused");
    if (!this.#policyAllows("hideable", field, true)) return this.#text("hidePolicyRefused", { field: this.#title(field) });
    return undefined;
  }

  /** Why freezing this column is refused. */
  #freezeRefusal(field: string): string | undefined {
    return this.#policyAllows("freezable", field, true) ? undefined : this.#text("freezePolicyRefused", { field: this.#title(field) });
  }

  /** Why freezing through this column is refused: every frozen column must be freezable and one must stay unfrozen. */
  #freezeThroughRefusal(field: string): string | undefined {
    const view = this.#view.value;
    if (!view) return undefined;
    const visible = this.#visibleColumns(view);
    const at = visible.findIndex((column) => column.field === field);
    if (at < 0) return this.#text("freezeUnknownRefused", { field: this.#title(field) });
    if (at === visible.length - 1) return this.#text("freezeLastRefused");
    for (let i = 0; i <= at; i++) {
      const reason = this.#freezeRefusal(visible[i]!.field);
      if (reason) return reason;
    }
    return undefined;
  }

  /** The columns shown, honoring a page that forbids hiding. */
  #visibleColumns(view: GridView): readonly GridColumn[] {
    return effectiveColumns(view, (field) => this.#policyAllows("hideable", field, true));
  }

  /** The frozen run in force, honoring a page that forbids freezing. */
  #frozenCount(view: GridView, visible: readonly GridColumn[] = this.#visibleColumns(view)): number {
    return effectiveFrozen(view, visible, (field) => this.#policyAllows("freezable", field, true));
  }

  /** The grouping levels in force, honoring structure and policy. */
  #groupedFields(view: GridView | undefined = this.#view.value): readonly string[] {
    return effectiveGroups(view, (field) => this.#groupable(field));
  }

  /** Whether the person may add another sort key. */
  #multiSort(): boolean {
    return featureMultiSort(this.#features.value);
  }

  /** Whether the grid loads a page at a time. */
  #paged(): boolean {
    return featurePaged(this.#features.value);
  }

  /** Paged mode applies to flat rows; grouped and tree grids keep loading by viewport. */
  #pagedMode(): boolean {
    return this.#paged() && !this.#tree && this.#groupedFields().length === 0;
  }

  /** The data-core options for an owned collection. Defaults keep the collection's own. */
  #collectionOptions(): CollectionOptions {
    return {
      pageSize: this.#pageSize.value,
      ...(this.#keepPages.value === undefined ? {} : { keepPages: this.#keepPages.value }),
      ...(this.#exactCount.value ? { exactCount: true } : {}),
    };
  }

  /** Whether the page lets this field be edited; schema and page rules still refuse on their own. */
  #fieldEditable(field: string): boolean {
    if (field.includes("/")) return false;
    return this.#policyAllows("editable", field, false);
  }

  #capabilities(): ViewCapabilities {
    return {
      sortable: (field) => this.#sortRefusal(field) === undefined,
      filterable: (field) => this.#filterRefusal(field) === undefined,
      groupable: (field) => this.#groupRefusal(field) === undefined,
      hideable: (field) => this.#hideRefusal(field) === undefined,
      freezable: (field) => this.#freezeRefusal(field) === undefined,
    };
  }

  /** The refusal for one drift entry, with the same precedence its affordance uses. */
  #refusalReason(entry: ViewRefusal): string | undefined {
    switch (entry.kind) {
      case "sort":
        return this.#sortRefusal(entry.field);
      case "filter":
      case "criteria":
        return this.#filterRefusal(entry.field);
      case "group":
        return this.#groupRefusal(entry.field);
      case "hidden":
        return this.#hideRefusal(entry.field);
      case "frozen":
        return this.#freezeRefusal(entry.field);
    }
  }

  #driftKey(entries: readonly ViewRefusal[]): string {
    return entries.map((entry) => `${entry.kind}:${entry.field}`).sort().join("|");
  }

  #driftText(entries: readonly (ViewRefusal & { readonly reason: string })[]): string {
    const parts = entries.map((entry) => {
      const title = this.#title(entry.field);
      const what = ((): string => {
        switch (entry.kind) {
          case "sort":
            return this.#text("driftSort", { field: title });
          case "filter":
            return this.#text("driftFilter", { field: title });
          case "criteria":
            return this.#text("driftCriteria", { field: title });
          case "group":
            return this.#text("driftGroup", { field: title });
          case "hidden":
            return this.#text("driftHidden", { field: title });
          case "frozen":
            return this.#text("driftFrozen", { field: title });
        }
      })();
      return this.#text("driftEntry", { what, reason: entry.reason });
    });
    return this.#text("driftNote", { entries: parts.join(" ") });
  }

  /** Whether any visible column can be edited in place. */
  #editEnabled(): boolean {
    const view = this.#view.value;
    const type = this.#collection?.type;
    if (!view || !type) return false;
    return this.#visibleColumns(view).some((column) => !type.field(column.field)?.computed && this.#fieldEditable(column.field));
  }

  /** The row's floating controls, in a cell of their own past the last column. */
  #controls(key: KeyText, entity: Entity, expanded: boolean, activeRow: boolean, columns: number): View {
    const make = this.#rowControls.value;
    const custom = make?.(this.#rowState(key, entity, expanded));
    const controls = custom ?? this.#expansionControls(key);
    if (!controls.length) return nothing;
    const saving = custom === undefined && this.#savingExpansions.value.has(key);
    return html`<div class="aster-grid-controls" role="gridcell" aria-colindex=${columns + 1} @keydown=${(e: KeyboardEvent) => this.#controlsKey(e)}
      @dblclick=${(e: MouseEvent) => e.stopPropagation()}>
      ${controls.map(
        (c) => html`<button type="button" aria-label=${c.label} title=${c.label} tabindex=${activeRow ? "0" : "-1"} ?disabled=${saving}
          @click=${(e: MouseEvent) => {
            e.stopPropagation();
            c.run();
          }}>${c.icon}</button>`,
      )}
    </div>`;
  }

  #expansionControls(key: KeyText): readonly RowControl[] {
    const editor = this.#editors.get(key);
    if (!editor) return [];
    if (!editor.save || !editor.discard || !editor.dirty?.value) {
      return [{ label: this.#text("expansionClose"), icon: actionIcons.cancel, run: () => void this.collapse(key) }];
    }
    return [
      { label: this.#text("expansionSave"), icon: actionIcons.save, run: () => void this.collapse(key, "save") },
      { label: this.#text("expansionRevert"), icon: actionIcons.revert, run: () => {
        editor.discard?.();
        if (this.#asking.peek() === key) this.#asking.value = undefined;
        this.#focusExpansion(key);
      } },
      { label: this.#text("expansionCancel"), icon: actionIcons.cancel, run: () => void this.collapse(key, "discard") },
    ];
  }

  #controlsKey(e: KeyboardEvent): void {
    const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button")];
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        e.preventDefault();
        e.stopPropagation();
        buttons[(at + step(e) + buttons.length) % buttons.length]?.focus();
        return;
      case "Escape":
        e.preventDefault();
        e.stopPropagation();
        this.querySelector<HTMLElement>(".aster-grid-scroll")?.focus();
        return;
      default:
        // Keys on a control are its own, not the grid's.
        if (e.key !== "Tab") e.stopPropagation();
    }
  }

  /** The expanded row's content, with the question about unsaved changes when there's one. */
  #expansionCell(key: KeyText, columns: number): View {
    const editor = this.#editors.get(key);
    if (!editor) return nothing;
    const asking = this.#asking.value === key;
    const saving = this.#savingExpansions.value.has(key);
    const noun = this.#expansion.value?.noun ?? "row";
    return html`<div class="aster-grid-expansion" role="gridcell" aria-colindex="1" aria-colspan=${columns}
      @keydown=${(e: KeyboardEvent) => this.#expansionKey(e, key)} @dblclick=${(e: MouseEvent) => e.stopPropagation()}
      @contextmenu=${(e: MouseEvent) => e.stopPropagation()}>
      ${asking
        ? html`<div class="aster-grid-asking" role="alertdialog" aria-label=${GRID_TEXT.text(this, "unsavedChanges")}>
            <p>${GRID_TEXT.text(this, "unsavedNote", { noun })}</p>
            <button type="button" class="aster-button" data-variant="primary" ?disabled=${saving} @click=${() => void this.collapse(key, "save")}>${GRID_TEXT.text(this, "askSave")}</button>
            <button type="button" class="aster-button" ?disabled=${saving} @click=${() => void this.collapse(key, "discard")}>${GRID_TEXT.text(this, "askDiscard")}</button>
            <button type="button" class="aster-button" data-variant="quiet" @click=${() => (this.#asking.value = undefined)}>${GRID_TEXT.text(this, "askKeepEditing")}</button>
          </div>`
        : nothing}
      ${editor.view}
    </div>`;
  }

  /** Keys inside expanded content belong to it; Escape asks to close. */
  #expansionKey(e: KeyboardEvent, key: KeyText): void {
    e.stopPropagation();
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    if (this.#asking.peek() === key) this.#asking.value = undefined;
    else void this.collapse(key);
  }

  /**
   * In a tree grid, opens the path to a record, makes its row active and
   * scrolls it to the top. Resolves to whether the record is in the tree.
   */
  async reveal(key: KeyText): Promise<boolean> {
    const tree = this.#tree;
    if (!tree) return false;
    const index = await tree.reveal(key);
    if (index < 0) return false;
    this.#activate(index, 0);
    // A revealed row goes to the top of the view, not just inside it.
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (scroll) scroll.scrollTop = this.#heights.offset(index);
    return true;
  }
  /**
   * What the page allows, by capability and field. Policy can only restrict:
   * schema and structure refuse first, and a page rule's read-only reason
   * outranks a policy reason. It is host configuration, never part of the
   * saved [[object:GridView]].
   */
  get policy(): GridPolicy {
    return this.#policy.value;
  }
  set policy(value: GridPolicy) {
    const before = this.#selectionAllowed();
    this.#policy.value = value;
    this.#capabilitiesVersion.value++;
    if (before && !this.#selectionAllowed()) this.#restoreSelectionFocus();
    if (value.editable === false && this.#treeDestination.peek()) {
      this.querySelector<Dialog>(".aster-grid-move-dialog")?.close();
      this.#treeDestination.value = undefined;
    }
  }

  /** Sugar for `policy.sortable`: no sorting, an allowlist, or a predicate. */
  get sortable(): CapabilityValue | undefined {
    const value = this.#policy.value.sortable;
    return typeof value === "function" ? true : value;
  }
  set sortable(value: Capability | undefined) {
    const { sortable: _, ...rest } = this.#policy.peek();
    this.policy = value === undefined ? rest : { ...rest, sortable: value };
  }

  /** Sugar for `policy.filterable`: no filtering, an allowlist, or a predicate. */
  get filterable(): CapabilityValue | undefined {
    const value = this.#policy.value.filterable;
    return typeof value === "function" ? true : value;
  }
  set filterable(value: Capability | undefined) {
    const { filterable: _, ...rest } = this.#policy.peek();
    this.policy = value === undefined ? rest : { ...rest, filterable: value };
  }

  /** Sugar for `policy.groupable`: no grouping, an allowlist, or a predicate. */
  get groupable(): CapabilityValue | undefined {
    return this.#capabilityValue("groupable");
  }
  set groupable(value: Capability | undefined) {
    this.#setCapability("groupable", value);
  }

  /** Sugar for `policy.resizable`: no column resizing, an allowlist, or a predicate. */
  get resizable(): CapabilityValue | undefined {
    return this.#capabilityValue("resizable");
  }
  set resizable(value: Capability | undefined) {
    this.#setCapability("resizable", value);
  }

  /** Sugar for `policy.movable`: no column moving, an allowlist, or a predicate. */
  get movable(): CapabilityValue | undefined {
    return this.#capabilityValue("movable");
  }
  set movable(value: Capability | undefined) {
    this.#setCapability("movable", value);
  }

  /** Sugar for `policy.hideable`: no column hiding, an allowlist, or a predicate. */
  get hideable(): CapabilityValue | undefined {
    return this.#capabilityValue("hideable");
  }
  set hideable(value: Capability | undefined) {
    this.#setCapability("hideable", value);
  }

  /** Sugar for `policy.freezable`: no column freezing, an allowlist, or a predicate. */
  get freezable(): CapabilityValue | undefined {
    return this.#capabilityValue("freezable");
  }
  set freezable(value: Capability | undefined) {
    this.#setCapability("freezable", value);
  }

  #capabilityValue(capability: "groupable" | "resizable" | "movable" | "hideable" | "freezable"): CapabilityValue | undefined {
    const value = this.#policy.value[capability];
    return typeof value === "function" ? true : value;
  }

  #setCapability(capability: "groupable" | "resizable" | "movable" | "hideable" | "freezable", value: Capability | undefined): void {
    const { [capability]: _, ...rest } = this.#policy.peek();
    this.policy = value === undefined ? rest : { ...rest, [capability]: value };
  }

  /** Sugar for `policy.editable`: no editing, an allowlist, or a predicate. */
  get editable(): CapabilityValue {
    const value = this.#policy.value.editable;
    return typeof value === "function" ? true : value ?? false;
  }
  set editable(value: Capability) {
    this.policy = { ...this.#policy.peek(), editable: value };
  }

  /**
   * How permitted capabilities behave, as [[type:GridFeature]] descriptors.
   * The structured form is the contract; the matching properties are sugar.
   * Default `[]`, which keeps today's grid.
   */
  get features(): readonly GridFeature[] {
    return this.#features.value;
  }
  set features(value: readonly GridFeature[]) {
    validateFeatures(value);
    this.#features.value = value.map((entry) => ({ ...entry }));
  }

  /**
   * How the grid adapts to its own width at the shared breakpoints: at
   * `narrow` the layout (`"cards"` by default, or `"rows"` to keep the table)
   * and the most frozen columns, at `medium` the most frozen columns. The
   * view's frozen count is the wide value; these only lower it.
   */
  get responsive(): GridResponsive {
    return this.#responsive.value;
  }
  set responsive(value: GridResponsive) {
    validateResponsive(value);
    const { narrow, medium } = value;
    this.#responsive.value = Object.freeze({
      ...(narrow ? { narrow: Object.freeze({ ...narrow }) } : {}),
      ...(medium ? { medium: Object.freeze({ ...medium }) } : {}),
    });
  }

  /** Sugar for `responsive.narrow.layout`: `"cards"` (default) or `"rows"` below the narrow breakpoint. */
  get narrowLayout(): GridNarrowLayout {
    return narrowLayout(this.#responsive.value);
  }
  set narrowLayout(value: GridNarrowLayout) {
    if (value !== "cards" && value !== "rows") throw new TypeError('narrowLayout must be "cards" or "rows"');
    const { layout: _layout, ...narrow } = this.#responsive.peek().narrow ?? {};
    this.responsive = { ...this.#responsive.peek(), narrow: value === "cards" ? narrow : { ...narrow, layout: value } };
  }

  /**
   * Sugar for a `sort` feature's `multi`: whether Shift adds another sort key.
   * `false` makes every sort action replace the sort. Default `true`.
   */
  get multiSort(): boolean {
    return this.#multiSort();
  }
  set multiSort(value: boolean) {
    if (typeof value !== "boolean") throw new TypeError("multiSort must be a boolean");
    this.#features.value = value ? withoutFeature(this.#features.peek(), "sort") : withFeature(this.#features.peek(), { kind: "sort", multi: false });
  }

  /** Sugar for an `edit` feature's `mode`: a whole row (`"row"`, the default) or one cell (`"cell"`). */
  /**
   * Server codes whose messages are written for the person: a failed row
   * shows such a message as written. Default none: the row note says what
   * kind of failure it was. `"all"` shows every server message as written.
   */
  get personal(): readonly string[] | "all" { return this.#personal.value; }
  set personal(v: readonly string[] | "all") { this.#personal.value = validatePersonal(v ?? []); }
  readonly #personal = this.prop<readonly string[] | "all">([]);

  get editMode(): "row" | "cell" {
    return featureEditMode(this.#features.value);
  }
  set editMode(value: "row" | "cell") {
    if (value !== "row" && value !== "cell") throw new TypeError('editMode must be "row" or "cell"');
    this.#features.value = value === "row" ? withoutFeature(this.#features.peek(), "edit") : withFeature(this.#features.peek(), { kind: "edit", mode: "cell" });
  }

  /** Sugar for a `select` feature's `appearance`: how a selected record is highlighted. */
  get selectionAppearance(): "row" | "cell" {
    return featureSelectionAppearance(this.#features.value);
  }
  set selectionAppearance(value: "row" | "cell") {
    if (value !== "row" && value !== "cell") throw new TypeError('selectionAppearance must be "row" or "cell"');
    const select = this.#selectFeature();
    if (value === "row" && select.column !== true && select.deselectOnRepeat !== true) this.#features.value = withoutFeature(this.#features.peek(), "select");
    else this.#features.value = withFeature(this.#features.peek(), { ...select, kind: "select", appearance: value });
  }

  /** Sugar for a `select` feature's `column`: whether selection gets a checkbox column. */
  get selectionColumn(): boolean {
    return featureSelectionColumn(this.#features.value);
  }
  set selectionColumn(value: boolean) {
    if (typeof value !== "boolean") throw new TypeError("selectionColumn must be a boolean");
    const select = this.#selectFeature();
    if (!value && select.appearance === undefined && select.deselectOnRepeat !== true) this.#features.value = withoutFeature(this.#features.peek(), "select");
    else {
      const { column: _column, ...options } = select;
      this.#features.value = withFeature(this.#features.peek(), { ...options, kind: "select", ...(value ? { column: true } : {}) });
    }
  }

  #selectFeature(): Partial<Extract<GridFeature, { kind: "select" }>> {
    return this.#features.value.find((entry): entry is Extract<GridFeature, { kind: "select" }> => entry.kind === "select") ?? {};
  }
  /**
   * Page rules for the cells of a row being edited. Each row has a child
   * scope where it's published as `row`, so a rule reads its own record.
   */
  get rules(): Readonly<Record<string, FieldRules>> {
    return this.#rules.value;
  }
  set rules(v: Readonly<Record<string, FieldRules>>) {
    this.#rules.value = v;
  }
  get progressPolicy(): ProgressPolicy { return this.#progressPolicy.value; }
  set progressPolicy(value: ProgressPolicy) { progressPolicy(value); this.#progressPolicy.value = Object.freeze({ ...value }); }

  /** Shown when the query matches nothing: a template, or plain text. */
  get empty(): View | string {
    return this.#empty.value;
  }
  set empty(v: View | string) {
    this.#empty.value = v;
  }

  /**
   * Shown in the content area while the first page loads. Default: the
   * built-in presentation with [[attr:Grid.loadingMessage]].
   */
  get loading(): View {
    return this.#loading.value;
  }
  set loading(v: View) {
    this.#loading.value = v;
  }
  /** The built-in loading presentation's text. Default `"Loading…"`. */
  get loadingMessage(): string {
    return this.#loadingMessage.value ?? this.#text("loading");
  }
  set loadingMessage(v: string) {
    if (typeof v !== "string") throw new TypeError("loadingMessage must be a string");
    this.#loadingMessage.value = v;
  }
  /**
   * The root collection failure, as a template: the page says what happened
   * and offers `retry`, which calls [[method:Grid.refresh]]. Default: a
   * "Couldn’t load rows." message with a Retry button.
   */
  get error(): ((error: unknown, retry: () => void) => View) | undefined {
    return this.#errorView.value;
  }
  set error(v: ((error: unknown, retry: () => void) => View) | undefined) {
    if (v !== undefined && typeof v !== "function") throw new TypeError("error must be a function");
    this.#errorView.value = v;
  }
  /**
   * Load on connect (the default) or wait for [[method:Grid.refresh]] or the
   * first interaction with the grid. Default `true`.
   */
  get autoFetch(): boolean {
    return this.#autoFetch.value;
  }
  set autoFetch(v: boolean) {
    if (typeof v !== "boolean") throw new TypeError("autoFetch must be a boolean");
    this.#autoFetch.value = v;
  }
  /**
   * Rows per load, in either loading mode. Default `100`. In paged mode it is
   * also the number of rows shown at once.
   */
  get pageSize(): number {
    return this.#pageSize.value;
  }
  set pageSize(v: number) {
    if (!Number.isSafeInteger(v) || v < 1) throw new TypeError("pageSize must be a positive integer");
    this.#pageSize.value = v;
  }
  /** Loaded pages kept while scrolling; the data core's default (20) when unset. */
  get keepPages(): number | undefined {
    return this.#keepPages.value;
  }
  set keepPages(v: number | undefined) {
    if (v !== undefined && (!Number.isSafeInteger(v) || v < 1)) throw new TypeError("keepPages must be a positive integer");
    this.#keepPages.value = v;
  }
  /** Ask the server for an exact total where it would estimate or omit one. Default `false`. */
  get exactCount(): boolean {
    return this.#exactCount.value;
  }
  set exactCount(v: boolean) {
    if (typeof v !== "boolean") throw new TypeError("exactCount must be a boolean");
    this.#exactCount.value = v;
  }

  /**
   * Reloads the rows the grid shows, keeping them visible until the answer
   * arrives. Rejects when the load fails; the error view or `collection.error`
   * reports it. With `autoFetch` false it also starts the first load.
   */
  async refresh(): Promise<void> {
    this.#demand.value = true;
    const grouping = this.#grouping;
    if (grouping) return grouping.refresh();
    const collection = this.#collection;
    if (!collection) return;
    if (this.#tree) {
      const top = this.#tree.level(undefined);
      await top.ensure(0, top.pageSize);
      return this.#tree.refresh();
    }
    return collection.refresh();
  }

  /** Whether autoFetch false is still waiting for refresh() or a first interaction. */
  #deferred(): boolean {
    return !this.#autoFetch.value && !this.#demand.value;
  }

  /** The collection whose loading/error state the content area reports. */
  #rootState(): Collection | Groups | undefined {
    return this.#grouping?.root ?? this.#collection;
  }

  /** Whether the content area is waiting for rows; a deferred grid is idle, not busy. */
  #busy(count: number | undefined): boolean {
    const status = this.#rootState()?.status.value;
    if (status === "loading") return true;
    if (this.#deferred()) return false;
    return count === undefined && status !== "error";
  }

  /** The root collection's failure, if any, as a banner with a retry. */
  #failureView(): View {
    const root = this.#rootState();
    if (!root || root.status.value !== "error") return nothing;
    const error = root.error.value;
    const retry = () => {
      this.focus({ preventScroll: true });
      void this.refresh().catch(() => {});
    };
    const custom = this.#errorView.value;
    return html`<div class="aster-grid-failure" role="alert">
      ${custom
        ? custom(error, retry)
        : html`<span>${this.#text("loadFailed")}</span><button type="button" class="aster-grid-tool" @click=${retry}>${this.#text("retry")}</button>`}
    </div>`;
  }

  /** The content-area loading presentation, used only while there is nothing to show. */
  #loadingView(): View {
    // The label bag may reword the built-in text; an explicit loadingMessage wins.
    const message = this.loadingMessage;
    return this.#loading.value !== nothing
      ? this.#loading.value
      : html`<div class="aster-grid-loading" role="status">${message}</div>`;
  }

  /** What sits below the rows: loading while empty, the empty template once the query is known to match nothing. */
  #contentState(layout: Layout, count: number | undefined): View {
    if (this.#rootState()?.status.value === "error") return nothing;
    if (this.#busy(count) && layout.keys.length === 0 && !this.#holding) return this.#loadingView();
    if (count !== 0) return nothing;
    const empty = this.#empty.value !== nothing && this.#empty.value !== "" ? this.#empty.value : this.#text("empty");
    return html`<div class="aster-grid-empty">${empty || nothing}</div>`;
  }

  /** The paging bar, in paged mode when chrome permits it. */
  #pagingBar(layout: Layout): View {
    if (!this.#pagedMode() || this.#chrome.value.pagingBar === false) return nothing;
    const total = layout.total;
    const size = Math.max(1, this.#pageSize.value);
    const pages = total === undefined ? undefined : Math.max(1, Math.ceil(total / size));
    const page = pages === undefined ? Math.max(0, this.#page.value) : Math.min(Math.max(0, this.#page.value), pages - 1);
    const loaded = layout.keys.filter((key) => key !== undefined).length;
    const firstRow = page * size;
    const lastRow = total === undefined ? firstRow + loaded : Math.min(total, firstRow + size);
    const canNext = pages === undefined ? loaded >= size : page < pages - 1;
    const fmt = (n: number) => new Intl.NumberFormat(this.#regional()?.locale ?? "en-GB").format(n);
    const label = pages === undefined
      ? this.#text("page", { page: fmt(page + 1) })
      : this.#text("pageOf", { page: fmt(page + 1), pages: fmt(pages) })
        + (total ? this.#text("pageRows", { first: fmt(firstRow + 1), last: fmt(lastRow), total: fmt(total) }) : "");
    const button = (name: string, action: string, target: number, disabled: boolean, text: string) => html`<button type="button"
      class="aster-grid-tool" data-page-action=${action} aria-label=${name} ?disabled=${disabled} @click=${() => this.#goPage(target, action)}>${text}</button>`;
    return html`<div class="aster-grid-paging" role="group" aria-label=${this.#text("pages")}>
      ${button(this.#text("firstPage"), "first", 0, page === 0, "«")}
      ${button(this.#text("previousPage"), "previous", page - 1, page === 0, "‹")}
      <span class="aster-grid-page" role="status">${label}</span>
      ${button(this.#text("nextPage"), "next", page + 1, !canNext, "›")}
      ${button(this.#text("lastPage"), "last", pages === undefined ? page + 1 : pages - 1, pages === undefined ? !canNext : page >= pages - 1, "»")}
    </div>`;
  }

  /** Moves to a page, clamping to the known range; a new page starts at the top. */
  #goPage(page: number, action?: string): void {
    if (!this.#pagedMode()) return;
    const total = this.#collection?.count.value;
    const size = Math.max(1, this.#pageSize.peek());
    const pages = total === undefined ? undefined : Math.max(1, Math.ceil(total / size));
    const next = pages === undefined ? Math.max(0, page) : Math.min(Math.max(0, page), pages - 1);
    if (action) this.#pagingFocus = action;
    if (next === this.#page.peek()) return;
    this.#page.value = next;
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (scroll) scroll.scrollTop = 0;
    this.#top.value = 0;
    this.#reveal = undefined;
    const { row, col } = this.#active.peek();
    if (row >= 0) this.#active.value = { row: 0, col };
  }

  #pagingFocus: string | undefined;

  /** Which chrome the grid shows. Default `{}`: the full toolbar, header, automatic filter row and paging bar. */
  get chrome(): GridChrome {
    return this.#chrome.value;
  }
  set chrome(v: GridChrome) {
    this.#setChrome(v);
  }
  /** The toolbar's controls. Default `{}`: standard controls shown. Use `showToolbar` to hide the toolbar. */
  get toolbar(): GridToolbar {
    return this.#toolbarOptions.value;
  }
  set toolbar(v: GridToolbar) {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new TypeError("toolbar must be an object; use showToolbar to hide the toolbar");
    this.#toolbarOptions.value = { ...v };
  }
  /** Sugar for `chrome.header`. Default `true`; false hides the header visually but keeps it for assistive technology. */
  get showHeader(): boolean {
    return this.#chrome.value.header !== false;
  }
  set showHeader(v: boolean) {
    this.#setChrome({ ...this.#chrome.peek(), header: v });
  }
  /** Sugar for `chrome.toolbar`. Default `true`. */
  get showToolbar(): boolean {
    return this.#chrome.value.toolbar !== false;
  }
  set showToolbar(v: boolean) {
    this.#setChrome({ ...this.#chrome.peek(), toolbar: v });
  }
  /** Sugar for `chrome.filterRow`: false removes the row, true forces it open, "auto" (the default) follows the view. */
  get showFilterRow(): boolean {
    return this.#chrome.value.filterRow !== false;
  }
  set showFilterRow(v: boolean) {
    this.#setChrome({ ...this.#chrome.peek(), filterRow: v });
  }
  /** Sugar for `chrome.headerMenu`. Default `true`. */
  get showHeaderMenu(): boolean {
    return this.#chrome.value.headerMenu !== false;
  }
  set showHeaderMenu(v: boolean) {
    this.#setChrome({ ...this.#chrome.peek(), headerMenu: v });
  }
  /** Sugar for `chrome.pagingBar`. Default `true`. */
  get showPagingBar(): boolean {
    return this.#chrome.value.pagingBar !== false;
  }
  set showPagingBar(v: boolean) {
    this.#setChrome({ ...this.#chrome.peek(), pagingBar: v });
  }

  #setChrome(v: GridChrome): void {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new TypeError("chrome must be an object");
    if (v.filterRow !== undefined && v.filterRow !== "auto" && typeof v.filterRow !== "boolean") throw new TypeError('chrome.filterRow must be true, false or "auto"');
    if (v.selectionPicks !== undefined && typeof v.selectionPicks !== "boolean") throw new TypeError("chrome.selectionPicks must be a boolean");
    const selection = this.#selection.peek();
    const hadPicks = this.#selectionPicksOn(selection) && !this.#selectionColumnOn();
    this.#chrome.value = { ...v };
    if (hadPicks && !this.#selectionPicksOn(selection)) this.#restoreSelectionFocus();
    // The active cell cannot stay on a row that is no longer reachable.
    const { row, col } = this.#active.peek();
    const header = this.#chrome.value.header !== false;
    const filters = this.#filtersShown();
    if (row === HEADER && !header) this.#active.value = { row: 0, col };
    else if (row === FILTER_ROW && !filters) this.#active.value = { row: header ? HEADER : 0, col };
  }

  get collection(): Collection | undefined {
    return this.#external() ?? this.#collection;
  }
  set collection(v: Collection | undefined) {
    if (v && (this.#treeOptions.peek() || groupFields(this.#view.peek()).length)) throw new Error("A shared collection grid supports flat rows");
    if (v && this.#selection.peek() && this.#selection.peek()!.collection !== v) throw new Error("collection and selection must refer to the same collection");
    this.#binding.value = v;
  }
  /** Shared selection; without collection, its collection supplies the binding. */
  get selection(): Selection | undefined { return this.#selection.value; }
  /**
   * Allows this view to change selection; borrowed selection state remains
   * visible. Sugar for `policy.selectable`, default on.
   */
  get selectable(): boolean { return this.#selectionAllowed(); }
  set selectable(value: boolean) {
    this.policy = { ...this.#policy.peek(), selectable: value };
  }
  set selection(v: Selection | undefined) {
    if (v && groupFields(this.#view.peek()).length) throw new Error("A shared selection grid supports flat rows");
    if (v && this.#binding.peek() && v.collection !== this.#binding.peek()) throw new Error("collection and selection must refer to the same collection");
    if (v && this.#treeOptions.peek() && v.collection.query.set !== this.set) throw new Error("A tree grid's selection must be over the same entity set");
    this.#selection.value = v;
    this.#selectionNote.value = "";
    this.#selectionAnchor = undefined;
  }
  /** Navigation key, independent of a shared selection. */
  get activeKey(): KeyText | undefined { return this.#activeKey.value; }
  /** Saves an inline edit before an owner changes or removes this view. False keeps invalid/failed edits open. */
  async finishEditing(): Promise<boolean> { return this.#endEdit(true); }
  /** The selected record's key. */
  get selected(): KeyText | undefined {
    return this.#selection.value?.key.value ?? (this.#selection.value ? undefined : this.#selected.value);
  }

  /** Loads and focuses a flat collection position without changing shared selection. */
  async focusIndex(index: number, column = 0): Promise<boolean> {
    const collection = this.#collection;
    if (!this.isConnected || !collection || this.#tree || groupFields(this.#view.peek()).length || !Number.isSafeInteger(index) || index < 0 || !Number.isSafeInteger(column)) return false;
    this.#demand.value = true;
    const request = ++this.#focusRequest;
    const query = collection.query;
    this.#pendingFocus.value = index;
    try {
      await collection.view(index, index + 1, [index, this.#active.peek().row]);
      if (!this.isConnected || request !== this.#focusRequest || this.#collection !== collection || collection.query !== query || collection.keys.peek()[index] === undefined) return false;
      const paged = this.#pagedMode();
      const size = Math.max(1, this.#pageSize.peek());
      const page = paged ? Math.floor(index / size) : 0;
      if (paged) {
        if (page !== this.#page.peek()) this.#page.value = page;
        await collection.view(page * size, page * size + size, [index - page * size, 0]);
        if (!this.isConnected || request !== this.#focusRequest || this.#collection !== collection || collection.query !== query || collection.keys.peek()[index] === undefined) return false;
      }
      const columns = this.#visibleColumns(this.#view.peek()!).length;
      this.#activate(paged ? index - page * size : index, Math.max(0, Math.min(columns - 1, column)));
      const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
      if (scroll) this.#top.value = scroll.scrollTop;
      queueMicrotask(() => this.focus({ preventScroll: true }));
      return true;
    } catch {
      this.#selectionNote.value = this.#text("rowLoadFailed");
      return false;
    } finally {
      if (request === this.#focusRequest) this.#pendingFocus.value = undefined;
    }
  }

  /** Reveals a key currently loaded in the flat collection. */
  async focusKey(key: KeyText, column = 0): Promise<boolean> {
    const index = this.#collection?.keys.peek().indexOf(key) ?? -1;
    return index < 0 ? false : this.focusIndex(index, column);
  }

  /**
   * Scrolls a flat row into view without moving focus or the active cell.
   * Loads its page if needed. False for grouped/tree grids or a bad position.
   */
  async scrollToRow(index: number, align: GridScrollAlign = "start"): Promise<boolean> {
    return this.#scrollTo(index, undefined, align);
  }

  /**
   * Scrolls a flat row and visible column into view without moving focus or
   * the active cell. A frozen column needs no sideways scroll. False like
   * [[method:Grid.scrollToRow]].
   */
  async scrollToCell(index: number, column: number, align: GridScrollAlign = "start"): Promise<boolean> {
    if (!Number.isSafeInteger(column) || column < 0) return false;
    return this.#scrollTo(index, column, align);
  }

  async #scrollTo(index: number, column: number | undefined, align: GridScrollAlign): Promise<boolean> {
    if (align !== "start" && align !== "center" && align !== "end" && align !== "nearest") return false;
    const collection = this.#collection;
    if (!this.isConnected || !collection || this.#tree || this.#groupedFields().length || !Number.isSafeInteger(index) || index < 0) return false;
    const request = ++this.#scrollRequest;
    this.#reveal = undefined;
    const query = collection.query;
    try {
      await collection.ensure(index, index + 1);
      if (!this.isConnected || request !== this.#scrollRequest || this.#collection !== collection || collection.query !== query || collection.keys.peek()[index] === undefined) return false;
      let local = index;
      if (this.#pagedMode()) {
        const size = Math.max(1, this.#pageSize.peek());
        const page = Math.floor(index / size);
        if (page !== this.#page.peek()) this.#page.value = page;
        await collection.view(page * size, page * size + size);
        if (!this.isConnected || request !== this.#scrollRequest || this.#collection !== collection || collection.query !== query || collection.keys.peek()[index] === undefined) return false;
        local = index - page * size;
      }
      this.#scrollNow(local, column, align);
      // A rendered row changes an estimate into a measurement; place it again once that lands.
      await new Promise(requestAnimationFrame);
      if (!this.isConnected || request !== this.#scrollRequest || this.#collection !== collection || collection.query !== query) return false;
      this.#scrollNow(local, column, align);
      return true;
    } catch {
      this.#selectionNote.value = this.#text("rowLoadFailed");
      return false;
    }
  }

  /** Writes the scroll positions for one row (and optional visible column). */
  #scrollNow(row: number, column: number | undefined, align: GridScrollAlign): void {
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (!scroll) return;
    const layout = untracked(() => this.#layout());
    this.#heights.setKeys(layout.keys);
    const height = this.#heights.height(row);
    const top = this.#heights.offset(row);
    const inset = this.querySelector<HTMLElement>(".aster-grid-headgroup")?.offsetHeight ?? 0;
    let target = scroll.scrollTop;
    switch (align) {
      case "start":
        target = top - inset;
        break;
      case "center":
        target = top - (scroll.clientHeight - height) / 2;
        break;
      case "end":
        target = top - scroll.clientHeight + height;
        break;
      case "nearest":
        if (top < scroll.scrollTop + inset) target = top - inset;
        else if (top + height > scroll.scrollTop + scroll.clientHeight) target = top + height - scroll.clientHeight;
        break;
    }
    scroll.scrollTop = Math.max(0, Math.min(scroll.scrollHeight - scroll.clientHeight, target));

    if (column !== undefined) this.#scrollColumn(scroll, column, align);
    this.#top.value = scroll.scrollTop;
  }

  /** Scrolls sideways to column `column`, keeping it clear of the sticky leading columns. */
  #scrollColumn(scroll: HTMLElement, column: number, align: GridScrollAlign): void {
    const view = this.#view.peek();
    if (!view) return;
    const columns = this.#visibleColumns(view);
    const col = Math.max(0, Math.min(columns.length - 1, column));
    const header = this.querySelector<HTMLElement>(`#${CSS.escape(`${this.#id}-h-${col}`)}`);
    if (col < this.#frozenCount(view, columns) && header && getComputedStyle(header).position === "sticky") return;
    // The card layout hides its header row.
    if (!header || header.offsetWidth < 2) return;
    // Offsets run from the inline-start edge; the sticky leading cells hide the first stretch of the viewport.
    const rtl = isRtl(scroll);
    const box = scroll.getBoundingClientRect();
    const rect = header.getBoundingClientRect();
    const seen = inlineSpan(rect, box, rtl).start;
    const content = seen + scrollFromStart(scroll);
    // A column released by a responsive cap scrolls, so it doesn't hide the target.
    const clear = Math.max(0, ...[...this.querySelectorAll<HTMLElement>(".aster-grid-head .aster-grid-cell:is([data-frozen], .aster-grid-select)")]
      .filter((cell) => getComputedStyle(cell).position === "sticky")
      .map((cell) => inlineSpan(cell.getBoundingClientRect(), box, rtl).end));
    const room = scroll.clientWidth;
    let sideways = scrollFromStart(scroll);
    switch (align) {
      case "start":
        sideways = content - clear;
        break;
      case "center":
        sideways = content - clear - (room - clear - rect.width) / 2;
        break;
      case "end":
        sideways = content - room + rect.width;
        break;
      case "nearest":
        if (seen < clear) sideways = content - clear;
        else if (seen + rect.width > room) sideways = content + rect.width - room;
        break;
    }
    scrollToStart(scroll, sideways);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Rendering more rows can resize the scroll box again. Apply sizes outside
    // observer delivery so the browser can report both the box and its rows.
    this.#observer = new ResizeObserver((entries) => {
      for (const { target } of entries) this.#pendingSizes.add(target as HTMLElement);
      this.#scheduleSizes();
    });
    this.onDisconnect(() => {
      cancelAnimationFrame(this.#sizeFrame);
      this.#sizeFrame = 0;
      this.#pendingSizes.clear();
      this.#filterGeneration++;
      this.querySelector<Dialog>(".aster-grid-advanced")?.close();
      this.#filterDraft.value = undefined;
      this.#observer?.disconnect();
      this.#scrollBox = undefined;
      this.#observedRows.clear();
    });
    this.onDisconnect(effect(() => this.#restore()));
    this.onDisconnect(effect(() => this.#follow()));
    this.onDisconnect(effect(() => this.#syncBound()));
    this.onDisconnect(effect(() => this.#recoverActive()));
    this.onDisconnect(effect(() => this.#group()));
    this.onDisconnect(effect(() => this.#summarize()));
    this.onDisconnect(() => {
      this.#focusRequest++;
      this.#nextLoad = undefined;
      if (this.#ownsCollection && this.#collection) {
        this.#ctx.peek()?.release(this.#collection);
        this.#collection = undefined;
        this.#ownsCollection = false;
      }
      this.#editing.peek()?.stop();
      this.#editing.value = undefined;
      this.#summary?.dispose();
      this.#summary = undefined;
      this.#summaryConfig = undefined;
      this.#grouping?.dispose();
      this.#grouping = undefined;
    });
    this.onDisconnect(effect(() => this.#load()));
    this.onDisconnect(effect(() => this.#toTop()));
    this.onDisconnect(effect(() => this.#keep()));
    this.onDisconnect(effect(() => this.#announce()));
    this.onDisconnect(effect(() => this.#driftAnnounce()));
    this.onDisconnect(effect(() => this.#viewChanged()));
    // The card layout's CSS skips a grid that keeps rows.
    this.onDisconnect(effect(() => { this.toggleAttribute("data-narrow-rows", narrowLayout(this.#responsive.value) === "rows"); }));
    this.onDisconnect(effect(() => this.#selectionChanged()));
    // Runs as the rows change, before they render: a saved row that moved is followed.
    this.onDisconnect(effect(() => {
      this.#version.value;
      const keys = this.#grouping ? undefined : this.#collection?.keys.value;
      untracked(() => {
        const saving = this.#saving;
        if (!saving || !keys) return;
        if (saving.keys && saving.keys.indexOf(saving.key) !== keys.indexOf(saving.key)) this.#intend(false);
        saving.keys = keys;
      });
    }));
    // A deliberate query change on a shared collection, made by the page.
    this.onDisconnect(effect(() => {
      const change = this.#external()?.deliberateChange.value;
      if (change && !change.ready) untracked(() => this.#intend(true));
    }));
    this.onDisconnect(() => { this.#drop(); this.#revealGroup(); });
    this.listen(document, "pointerdown", (e) => {
      if (this.#panel.peek() && !(e.target as Element).closest(".aster-grid-panel, .aster-grid-tool")) this.#panel.value = undefined;
    });
    // Where a click doesn't focus the button that opened a panel (WebKit), Escape arrives on the body.
    this.listen(document, "keydown", (e) => {
      if (e.target === document.body) this.#panelKey(e as KeyboardEvent);
    });
    // autoFetch false waits for refresh() or the person's first demand.
    const demand = () => {
      this.#demand.value = true;
    };
    this.listen(this, "pointerdown", demand);
    this.listen(this, "keydown", demand);
    this.listen(this, "scroll", demand, { capture: true });
  }

  #scheduleSizes(): void {
    this.#sizeFrame ||= requestAnimationFrame(() => {
      this.#sizeFrame = 0;
      const scroll = this.#scrollBox;
      const remeasured = scroll && this.#pendingSizes.delete(scroll) && this.#boxResized(scroll);
      if (!remeasured) {
        const sizes: [HTMLElement, number][] = [];
        for (const row of this.#pendingSizes) {
          // A render can reuse the row for different data before this frame.
          if (this.#observedRows.has(row)) sizes.push([row, row.getBoundingClientRect().height]);
        }
        if (sizes.length > 0) this.#measured(sizes);
      }
      this.#pendingSizes.clear();
      if (scroll) {
        // Rounded scroll extents can be a pixel larger than the viewport even when content fits.
        scroll.toggleAttribute("data-scrollable-x", scroll.scrollWidth - scroll.clientWidth > 1);
        scroll.toggleAttribute("data-scrollable-y", scroll.scrollHeight - scroll.clientHeight > 1);
      }
    });
  }

  override focus(options?: FocusOptions): void {
    this.querySelector<HTMLElement>(".aster-grid-scroll")?.focus(options);
  }

  protected render(): View {
    this.#focusBefore = this.#external() && this.contains(document.activeElement) ? document.activeElement : null;
    this.#version.value;
    const ctx = this.#ctx.value;
    const collection = this.#collection;
    const view = this.#view.value;
    if (!ctx || !collection || !view) return nothing;
    const type = collection.type;
    const columns = this.#visibleColumns(view);
    const lookups = this.#lookups.value;
    const fields = columns.map((c) => columnField(c.field, type, ctx.schema));
    const numeric = columns.map((c, i) => isNumeric(fields[i]) && !lookups[c.field]);
    // Figures, identifiers and addresses read left to right whatever the page's direction.
    const alwaysLtr = columns.map((c, i) => numeric[i]! || (!lookups[c.field] && (fields[i]?.type === "Edm.Guid"
      || resolveFieldPresentation(fields[i], c.field, this.#fieldPresentation.value).treatment === "email")));
    const presentation = this.#presentation.value;
    const titles = columns.map((c) => this.#title(c.field));
    const layout = this.#layout();
    const count = layout.keys.length === 0 && layout.total === undefined ? undefined : layout.keys.length;
    this.#heights.setKeys(layout.keys);
    const { start, end } = this.#heights.window(this.#top.value, this.#viewport.value, OVERSCAN);
    const top = this.#heights.offset(start);
    const bottom = this.#heights.total() - this.#heights.offset(end);
    const held = this.#held;
    // A new query's first rows replace the last ones, rather than an empty grid between them.
    const holding = this.#holding = !!held && held.collection === collection && layout.keys.length === 0 && !this.#tree
      && this.#busy(count) && this.#rootState()?.status.value !== "error";
    const active = this.#active.value;
    const selection = this.#selection.value;
    const selectedKeys = selection?.keys.value ?? [];
    const selected = this.#selected.value;
    const selectColumn = this.#selectionColumnOn();
    const selectionPicks = !selectColumn && this.#selectionPicksOn(selection);
    const treeMoves = this.#treeMoveCapabilities();
    const canMoveRows = treeMoves.reorder || treeMoves.reparent;
    const leading = selectColumn ? 1 : 0;
    const selectionAppearance = this.#selectionAppearance();
    const totalColumns = columns.length + leading;
    const frozen = this.#frozenCount(view, columns);
    const frozenLeft = this.#frozenOffsets(columns, frozen, selectColumn ? SELECT_WIDTH : 0);
    const fixedColumns = columns.length > 0 && columns.every(c => c.width !== undefined);
    const roomForEditor = fixedColumns && this.#open.value.length > 0;
    const tracks = columns.map((c, i) => track(c, lookups[c.field] ? undefined : fields[i]));
    if (selectColumn) tracks.unshift(`${SELECT_WIDTH}px`);
    // An expanded editor spans the viewport without resizing fixed columns.
    if (roomForEditor) tracks.push("minmax(0,1fr)");
    const tableStyle: StyleEntries = {
      "--grid-columns": tracks.join(" "),
      ...Object.fromEntries(frozenLeft.map((left, i) => [`--frozen-${i}`, `${left}px`])),
    };
    const rows = [];
    for (let i = start; i < end; i++) rows.push(i);
    const cellId = (row: number, col: number) => `${this.#id}-${row}-${col}`;
    const filters = this.#filtersShown();
    const chrome = this.#chrome.value;
    const toolbarOptions = this.#toolbarOptions.value;
    const headerShown = chrome.header !== false;
    const toolbarShown = chrome.toolbar !== false;
    // A hidden header or filter row stays in the DOM but must not own the active cell.
    const activeCell = active.row === HEADER && !headerShown ? { row: 0, col: active.col }
      : active.row === FILTER_ROW && !filters ? { row: headerShown ? HEADER : 0, col: active.col }
      : active;
    const activeId =
      activeCell.row === HEADER ? `${this.#id}-h-${activeCell.col}`
      : activeCell.row === FILTER_ROW ? `${this.#id}-f-${activeCell.col}`
      : !count ? undefined
      : cellId(activeCell.row, activeCell.row < count && layout.at(activeCell.row).kind === "group" ? 0 : activeCell.col);
    const countId = `${this.#id}-total`;
    const tree = this.#tree;
    const countAnnounced = tree ? toolbarOptions.count === true : !toolbarShown || toolbarOptions.count !== false;
    const customCount = typeof toolbarOptions.count === "object" ? toolbarOptions.count?.text : undefined;
    let countText = customCount ?? (countAnnounced ? this.#countText(layout) : undefined);
    if (countText !== undefined && tree && tree.options.filterMode !== "strict" && tree.options.filter?.value !== undefined) {
      const matches = tree.matchCount.value;
      countText = matches === undefined ? undefined : matches === 1 ? this.#text("oneMatch")
        : this.#text("matches", { count: new Intl.NumberFormat(this.#regional()?.locale ?? "en-GB").format(matches) }, matches);
    }
    // The held rows keep the count and row count they were shown with, until the new ones replace them.
    const rowCount = holding ? held!.rowCount : layout.atLeast !== undefined || layout.estimate ? -1
      : (layout.first !== undefined && layout.total !== undefined ? layout.total : count ?? 0) + (filters ? 2 : 1);
    if (holding) countText = held!.countText;
    const describedBy = countText !== undefined && (customCount !== undefined || tree || layout.atLeast !== undefined || layout.estimate || !toolbarShown) ? countId : nothing;
    const responsive = this.#responsive.value;
    const release = (i: number) => frozenRelease(responsive, i);
    const frozenStyle = (i: number): StyleEntries => ({ "inset-inline-start": i < frozen ? `var(--frozen-${i})` : undefined });
    return html`<div class="aster-grid-chrome">
      ${toolbarShown ? this.#toolbar(view, countText)
        : countText === undefined ? nothing : html`<span class="aster-grid-total aster-sr-only" id=${countId} aria-live="polite">${countText}</span>`}
      ${treeMoves.reparent ? html`<div class="aster-grid-root-drop">${this.#text("treeDropAtTop")}</div>` : nothing}
      ${this.#driftView()}${this.#failureView()}${this.#pagingBar(layout)}
    </div>
      <div class="aster-grid-scroll" role=${this.#groupedFields(view).length || this.#tree ? "treegrid" : "grid"} tabindex="0" aria-label=${this.#label.value}
        ?data-fixed-columns=${fixedColumns && !roomForEditor} ?data-head-hidden=${!headerShown}
        data-selection-appearance=${selectionAppearance}
        aria-rowcount=${rowCount} aria-colcount=${totalColumns + (this.#rowControls.value || this.#open.value.length ? 1 : 0)}
        aria-describedby=${describedBy}
        aria-multiselectable=${this.#selectionAllowed() && selection?.multiple ? "true" : nothing}
        aria-activedescendant=${activeId && (activeCell.row < 0 || (activeCell.row >= start && activeCell.row < end)) ? activeId : nothing} aria-busy=${this.#busy(count) ? "true" : "false"}
        ?data-draggable=${canMoveRows} ?data-holding=${holding}
        @scroll=${(e: Event) => this.#scrolled(e.currentTarget as HTMLElement)}
        @wheel=${() => { this.#reveal = undefined; }}
        @keydown=${(e: KeyboardEvent) => this.#key(e, columns.length)}
        @click=${(e: MouseEvent) => this.#click(e)}
        @focusout=${() => queueMicrotask(() => { if (!this.contains(document.activeElement)) this.#focusRequest++; })}
        @dblclick=${(e: MouseEvent) => this.#dblclick(e)}
        @contextmenu=${(e: MouseEvent) => this.#contextMenu(e)}
        @pointerdown=${(e: PointerEvent) => { this.#reveal = undefined; this.#dragRow(e); }}>
        <div class="aster-grid-table" ${styles(tableStyle)}>
          <div class="aster-grid-headgroup">
            <div class="aster-grid-row aster-grid-head" role="row" aria-rowindex="1">
              ${selectColumn ? this.#selectionHead(selection, selectedKeys) : nothing}
              ${columns.map((c, i) => this.#header(c, fields[i], i, view, numeric[i]!, frozen, frozenStyle(i), activeCell.row === HEADER && activeCell.col === i, leading + 1))}
            </div>
            ${filters
              ? html`<div class="aster-grid-row aster-grid-filters" role="row" aria-rowindex="2" @keydown=${(e: KeyboardEvent) => this.#filterKey(e)}>
                  ${selectColumn ? html`<div class="aster-grid-cell aster-grid-select" role="gridcell" aria-colindex="1" data-col="-1"></div>` : nothing}
                  ${columns.map((c, i) => html`<div class="aster-grid-cell aster-grid-filter" role="gridcell" aria-colindex=${i + leading + 1}
                    data-col=${i} id=${`${this.#id}-f-${i}`} ?data-active=${activeCell.row === FILTER_ROW && activeCell.col === i}
                    ?data-frozen=${i < frozen} data-release=${(i < frozen ? release(i) : undefined) ?? nothing} ${styles(frozenStyle(i))}>${this.#filter(c, fields[i], view)}</div>`)}
                </div>`
              : nothing}
          </div>
          <div class="aster-grid-spacer" ${styles({ height: `${holding ? held!.top : top}px` })}></div>
          ${holding ? held!.rows : this.#hold(layout.keys.length > 0 && collection, top, bottom, countText, rowCount, each(
            rows.map((i) => ({ i, item: layout.at(i) })),
            ({ i, item }) => (item.kind === "group" ? item.id : (item.key ?? `?${i}`)),
            ({ i, item }) => {
              if (item.kind === "group") return this.#groupRow(item, i, i + (filters ? 3 : 2), totalColumns, view, activeCell.row === i);
              const key = item.key;
              const stored = key === undefined ? undefined : collection.record(key);
              const entity = stored?.entity;
              const editing = this.#editing.value;
              const edit = editing && key !== undefined && editing.key === key ? editing.edit : undefined;
              const conflict = edit?.conflict.value;
              const formError = edit?.formError.value;
              // A read-only reason shows once for the row, not under every cell it covers.
              // Page-rule and schema reasons come first; a policy refusal adds its own.
              // Cell mode shows only the pressed cell's reasons.
              const rowMode = this.editMode === "row";
              const edited = columns.filter((c) => rowMode || c.field === editing?.field);
              const reasons = edit
                ? [...new Set([
                    ...edited.flatMap((c) => {
                      const st = fields.some((f) => f?.name === c.field) ? edit.state(c.field).value : undefined;
                      return st?.readOnly && st.reasons.readOnly && !fields.find((f) => f?.name === c.field)?.computed ? [st.reasons.readOnly] : [];
                    }),
                    // Page rules and schema reasons win: a field already read-only keeps its own reason.
                    ...edited.flatMap((c) => {
                      if (this.#fieldEditable(c.field) || !this.#collection?.type.field(c.field) || edit.state(c.field).value.readOnly) return [];
                      return [GRID_TEXT.text(this, "editRefused", { field: this.#title(c.field) })];
                    }),
                  ])]
                : [];
              const shared = new Map(reasons.map((r, n) => [r, `${this.#id}-reason-${n}`]));
              const rowSelected = key !== undefined && (selection ? selectedKeys.includes(key) : key === selected);
              const selectedColumn = Math.max(0, Math.min(columns.length - 1, active.col));
              const rowStyle = entity && key !== undefined ? styleRow(presentation, { entity, key, index: i }) : undefined;
              return html`<div class=${["aster-grid-row", ...(rowStyle?.classes ?? [])].join(" ")} role="row" aria-rowindex=${i + (filters ? 3 : 2) + (layout.first ?? 0)} data-index=${i}
                data-tone=${rowStyle?.tone ?? nothing}
                aria-level=${item.node?.level ?? item.level ?? nothing}
                aria-posinset=${item.node?.position ?? item.position ?? nothing} aria-setsize=${item.node?.siblings ?? item.siblings ?? nothing}
                ${styles({ "--level": item.node || item.level ? (item.node?.level ?? item.level ?? 1) - 1 : undefined })}
                aria-expanded=${item.node && item.node.folder !== false && item.key !== undefined ? (item.node.open ? "true" : "false") : nothing}
                data-key=${key ?? nothing} aria-selected=${this.#external() && !selection ? nothing : rowSelected ? "true" : "false"}
                ?data-grouped-row=${item.level !== undefined}
                ?data-active-row=${activeCell.row === i} ?data-expanded=${key !== undefined && this.#open.value.includes(key)}
                ?data-placeholder=${!entity} ?data-editing=${edit !== undefined} ?data-lifted=${key !== undefined && key === this.#lifted.value}
                @keydown=${edit ? (e: KeyboardEvent) => this.#editKey(e) : nothing}
                @mousedown=${edit ? (e: MouseEvent) => this.#focusPressed(e) : nothing}
                @focusout=${edit ? (e: FocusEvent) => this.#editBlur(e) : nothing}>
                ${selectColumn ? this.#selectionCell(key, i, selection, selectedKeys, entity, stored?.hidden) : nothing}
                ${columns.map((c, col) => {
                  const columnPresentation = presentation.columns?.[c.field];
                  const value = entity?.[c.field];
                  const mapped = mappedValue(columnPresentation, value);
                  const cellStyle = entity && key !== undefined
                    ? styleCell(presentation, columnPresentation, { entity, key, index: i, field: c.field, value }, mapped)
                    : undefined;
                  const editor = !!edit && this.#fieldEditable(c.field) && !fields[col]?.computed && (rowMode || c.field === editing!.field);
                  const shown = !entity ? html`<span class="aster-grid-skeleton"></span>`
                    : editor
                      ? controlFor(edit, c.field, { options: lookups[c.field] ? this.#optionsFor(c.field, lookups[c.field]!) : undefined, labelled: false, sharedReasons: shared })
                      : stored?.hidden?.has(c.field) ? this.#hiddenValue() : this.#cell(c, fields[col], entity, key!, ctx, mapped, stored?.hidden, stored?.known);
                  const content = entity && !editor && alwaysLtr[col] ? html`<bdi dir="ltr">${shown}</bdi>` : shown;
                  return html`<div class=${["aster-grid-cell", ...(cellStyle?.classes ?? [])].join(" ")} role="gridcell" id=${cellId(i, col)} data-col=${col}
                    aria-colindex=${col + leading + 1} ?data-active=${activeCell.row === i && activeCell.col === col}
                    ?data-selected-cell=${selectionAppearance === "cell" && rowSelected && col === selectedColumn}
                    data-tone=${cellStyle?.tone ?? nothing} data-align=${columnPresentation?.align ?? nothing}
                    ?data-numeric=${numeric[col]} ?data-frozen=${col < frozen} data-release=${(col < frozen ? release(col) : undefined) ?? nothing} ${styles({ "--grid-record-column": col + leading + 1, "inset-inline-start": col < frozen ? `var(--frozen-${col})` : undefined })} data-label=${titles[col]!}>
                    ${col === 0 && item.node ? this.#treeLead(item.node,
                      treeMoves.grip && entity && item.node.key !== undefined
                        ? this.#treeGrip(item.node, activeCell.row === i, !canMoveRows || edit !== undefined)
                        : nothing) : nothing}
                    ${col === 0 && key !== undefined && selectionPicks ? html`<div class="aster-grid-selection-value">
                      ${this.#selectionControl(key, entity, selectedKeys, stored?.hidden)}<div class="aster-grid-selection-content">${content}</div>
                    </div>` : content}
                  </div>`;
                })}
                ${key !== undefined && entity ? this.#controls(key, entity, this.#open.value.includes(key), activeCell.row === i, totalColumns) : nothing}
                ${key !== undefined && this.#open.value.includes(key) ? this.#expansionCell(key, totalColumns) : nothing}
                ${conflict
                  ? html`<p class="aster-grid-row-note" role="alert">${GRID_TEXT.text(this, "conflictNote", { fields: conflict.fields.map((f) => type.field(f)?.title ?? f).join(", ") })}
                      <button type="button" @pointerdown=${keepFocus} @click=${() => edit!.rebase()}>${GRID_TEXT.text(this, "keepMine")}</button>
                      <button type="button" @pointerdown=${keepFocus} @click=${() => (edit!.discard(), this.#endEdit(true))}>${GRID_TEXT.text(this, "takeTheirs")}</button></p>`
                  : edit && this.#failed(edit)
                    ? this.#outcomeNote(edit, columns, rowMode ? undefined : editing!.field)
                    : formError
                      ? html`<p class="aster-grid-row-note aster-error" role="alert">${formError}</p>`
                      : nothing}
                ${[...shared].map(([reason, id]) => html`<p class="aster-grid-row-note aster-hint" id=${id}>${reason}</p>`)}
              </div>`;
            },
          ))}
          <div class="aster-grid-spacer" ${styles({ height: `${holding ? held!.bottom : bottom}px` })}></div>
        </div>
        ${this.#contentState(layout, count)}
      </div>
      ${this.#summaryView()}
      <aster-menu class="aster-grid-menu"></aster-menu>
      ${canMoveRows ? html`<aster-menu class="aster-grid-move-menu"></aster-menu>` : nothing}
      ${treeMoves.reparent ? this.#treeMoveDialog() : nothing}
      <aster-dialog class="aster-grid-advanced" .labelledBy=${`${this.#id}-advanced-title`}
        .content=${this.#advancedContent()} @close=${() => { this.#filterGeneration++; this.#filterDraft.value = undefined; }}></aster-dialog>`;
  }

  protected override updated(): void {
    if (this.#filterShow) {
      this.#filterShow = false;
      const generation = this.#filterGeneration;
      queueMicrotask(() => {
        if (this.isConnected && this.#filterDraft.peek() && generation === this.#filterGeneration) this.querySelector<Dialog>(".aster-grid-advanced")?.show(this.#filterOpener);
      });
    }
    const focusBefore = this.#focusBefore;
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (!scroll || !this.#observer) return;
    // New rows or column tracks can change the scroll range without resizing the viewport.
    this.#scheduleSizes();
    if (this.#scrollBox !== scroll) {
      if (this.#scrollBox) this.#observer.unobserve(this.#scrollBox);
      this.#scrollBox = scroll;
      this.#scrollWidth = scroll.clientWidth;
      this.#observer.observe(scroll);
      this.#viewport.value = scroll.clientHeight;
    }
    // The keyboard's column stays in view; the row is kept there by #revealRow.
    const column = this.#active.peek().col;
    if (column !== this.#shownColumn) {
      this.#shownColumn = column;
      this.#scrollColumn(scroll, column, "nearest");
    }
    const holding = this.#holding;
    for (const row of this.querySelectorAll<HTMLElement>(".aster-grid-table > .aster-grid-row")) if (row.inert !== holding) row.inert = holding;
    if (this.#toTopPending && !holding) {
      this.#toTopPending = false;
      scroll.scrollTop = 0;
    }
    const rows = [...this.querySelectorAll<HTMLElement>(".aster-grid-row[data-key]")];
    const added = rows.filter((row) => !this.#observedRows.has(row));
    const shown = new Set(rows);
    for (const row of this.#observedRows) {
      if (shown.has(row)) continue;
      this.#observer.unobserve(row);
      this.#observedRows.delete(row);
    }
    for (const row of rows) {
      if (this.#observedRows.has(row)) continue;
      this.#observer.observe(row);
      this.#observedRows.add(row);
    }
    // Heights replaced estimates above the viewport: keep the same row at the same place.
    const anchor = holding ? undefined : this.#anchor;
    if (anchor) {
      this.#anchor = undefined;
      const want = this.#heights.offset(anchor.index) + anchor.delta;
      if (Math.abs(scroll.scrollTop - want) >= 1) scroll.scrollTop = want;
    }
    // Rows new to the grid are measured now rather than when the observer
    // reports them, so the window and spacers settle in the frame they appear.
    const reveal = this.#reveal;
    const revealKey = reveal === undefined ? undefined : this.#heights.keyAt(reveal);
    // Settled once the row is drawn at a height measured before this pass, so its place no longer moves.
    const settled = revealKey !== undefined && this.#heights.has(revealKey) && rows.some((r) => r.dataset.key === revealKey);
    const fresh = holding ? [] : rows.filter((r) => !this.#heights.has(r.dataset.key!));
    if (fresh.length > 0) this.#measured(fresh.map((r) => [r, r.getBoundingClientRect().height]));
    if (reveal !== undefined && !holding) {
      // Keep the keyboard's row in view rather than the row that was at the top.
      this.#anchor = undefined;
      this.#revealRow(reveal, true);
      if (settled) this.#reveal = undefined;
    }
    const groupTool = this.#groupToolFocus;
    if (groupTool) {
      this.#groupToolFocus = undefined;
      const tools = groupTool.field ? this.querySelector<HTMLElement>(`.aster-grid-group-tools[data-group-field="${CSS.escape(groupTool.field)}"]`) : undefined;
      const target = tools?.querySelector<HTMLElement>(`[data-group-action="${groupTool.action}"]:not(:disabled)`) ?? tools?.querySelector<HTMLElement>("button");
      if (target) target.focus({ preventScroll: true });
      else this.focus({ preventScroll: true });
    }
    const paging = this.#pagingFocus;
    if (paging) {
      this.#pagingFocus = undefined;
      const bar = this.querySelector<HTMLElement>(".aster-grid-paging");
      if (bar && !bar.contains(document.activeElement)) {
        const target = bar.querySelector<HTMLElement>(`[data-page-action="${paging}"]:not(:disabled)`) ?? bar.querySelector<HTMLElement>("button:not(:disabled)");
        target?.focus({ preventScroll: true });
      }
    }
    if (focusBefore && !focusBefore.isConnected && document.activeElement === document.body) this.focus({ preventScroll: true });
    this.#playIntent(scroll, added);
  }

  // ── toolbar and panels ──

  #filterContext(): string {
    return JSON.stringify([this.set, this.#view.value, this.#base.value, this.#external()?.query, this.#capabilitiesVersion.value]);
  }

  #filterStale(): boolean {
    return this.#filterOwner !== this.#ctx.value || this.#filterSnapshot !== this.#filterContext();
  }

  #openAdvanced(opener: HTMLElement): void {
    const ctx = this.#ctx.peek();
    if (!ctx || !this.set) return;
    this.#filterGeneration++;
    this.#filterShow = true;
    this.#filterOpener = opener;
    this.#filterOwner = ctx;
    this.#filterBusy.value = false;
    this.#filterNote.value = "";
    this.#filterSnapshot = this.#filterContext();
    try { this.#filterDraft.value = new FilterDraft(ctx.schema, this.set, this.#view.peek()?.criteria); }
    catch { this.#filterDraft.value = new FilterDraft(ctx.schema, this.set); this.#filterNote.value = GRID_TEXT.text(this, "filterUnreadable"); }
  }

  #advancedContent(): View {
    const model = this.#filterDraft.value;
    if (!model) return nothing;
    const stale = this.#filterStale();
    // The grid's policy and allowlists name the set's own fields; a related condition's fields keep their metadata.
    const root = model.schema.set(model.set).type;
    const own = (field: Field) => root.field(field.name) === field;
    const reason = this.#filterBusy.value ? GRID_TEXT.text(this, "filterSavingRow") : stale ? GRID_TEXT.text(this, "filterQueryChanged") : undefined;
    return html`<h2 id=${`${this.#id}-advanced-title`}>${GRID_TEXT.text(this, "advancedTitle", { label: this.#label.value })}</h2>
      <p class="aster-hint">${GRID_TEXT.text(this, "advancedHint")}</p>
      ${this.#filterNote.value ? html`<p class="aster-error" role="status">${this.#filterNote.value}</p>` : nothing}
      <aster-filter-builder .model=${model} .readOnlyReason=${reason}
        .operators=${(field: Field | undefined) => (!field ? [] : own(field) ? this.#operators(field.name) : metadataOperators(field))}
        .fields=${(field: Field, type: EntityType) => (type === root ? this.#filterRefusal(field.name) === undefined : readableColumn(field))}
        @apply=${(e: CustomEvent<Criteria | undefined>) => { e.preventDefault(); void this.#applyAdvanced(model); }}
        @cancel=${() => this.querySelector<Dialog>(".aster-grid-advanced")?.close()}></aster-filter-builder>
      ${stale ? html`<button type="button" class="aster-button" @click=${() => this.#openAdvanced(this.#filterOpener!)}>${GRID_TEXT.text(this, "reloadExpression")}</button>` : nothing}
      ${reason ? html`<button type="button" class="aster-button" @click=${() => this.querySelector<Dialog>(".aster-grid-advanced")?.close()}>${GRID_TEXT.text(this, "close")}</button>` : nothing}`;
  }

  /** Why the page refuses the draft as it stands, or undefined. Checked before a row save and again after. */
  #advancedRefusal(model: FilterDraft): string | undefined {
    const operator = this.#draftOperatorRefusal(model);
    if (operator) return GRID_TEXT.text(this, "changeCondition", { reason: operator });
    const criteria = model.result.peek().criteria;
    const hidden = criteria ? this.#hiddenRelated(criteria) : undefined;
    const field = criteria ? [...new Set(criteriaFields(criteria))].map((name) => this.#filterRefusal(name)).find((reason) => reason !== undefined)
      ?? (hidden ? this.#text("filterServiceRefused", { field: this.#title(hidden) }) : undefined) : undefined;
    return field ? GRID_TEXT.text(this, "removeCondition", { reason: field }) : undefined;
  }

  async #applyAdvanced(model: FilterDraft): Promise<void> {
    if (this.#filterBusy.peek() || !model.result.peek().valid || this.#filterStale()) return;
    const early = this.#advancedRefusal(model);
    if (early) { this.#filterNote.value = early; return; }
    const generation = this.#filterGeneration;
    this.#filterBusy.value = true;
    const saved = !this.#editing.peek() || await this.#endEdit(true);
    if (generation !== this.#filterGeneration || !this.isConnected) return;
    this.#filterBusy.value = false;
    if (!saved) { this.#filterNote.value = GRID_TEXT.text(this, "filterRowNotSaved"); return; }
    if (this.#filterStale()) return;
    const refusal = this.#advancedRefusal(model);
    if (refusal) { this.#filterNote.value = refusal; return; }
    if (!model.apply()) return;
    const view = this.#view.peek();
    if (!view) return;
    const { criteria: _, ...rest } = view;
    const criteria = model.applied.peek();
    this.#setView({ ...rest, ...(criteria ? { criteria } : {}) });
    this.querySelector<Dialog>(".aster-grid-advanced")?.close();
    announce(criteria ? this.#text("advancedApplied") : this.#text("advancedCleared"));
  }

  #query(set: string, view: GridView, base?: Criteria, paths: Readonly<Record<string, string>> = {}): Query {
    const checked = this.#criteriaCheck.value;
    const { criteria: _, ...uncriteria } = view;
    const effective = checked?.valid === false ? { ...view, criteria: { op: "or", args: [] } as Criteria } : view.criteria && this.#hiddenRelated(view.criteria) ? uncriteria : view;
    const query = viewQuery(set, effective, base, paths, this.#capabilities());
    const nested = this.#visibleColumns(view).filter(column => column.field.includes("/")).map(column => column.field);
    const type = this.#ctx.value?.schema.set(set).type;
    const selected = this.#external()?.query.select?.filter(field => !field.includes("/"));
    return type && (nested.length || selected) ? { ...query, select: [...selected ?? type.fields.filter(readableColumn).map(field => field.name), ...nested] } : query;
  }

  /**
   * A saved sort, filter or expression the page now refuses stays in the
   * view but not in the query. The note says which field and why; it lives
   * outside the toolbar so hiding the toolbar cannot silence it.
   */
  #driftView(): View {
    const entries = this.#drift.value;
    if (!entries.length) return nothing;
    const key = this.#driftKey(entries);
    if (this.#driftDismissed.value === key) return nothing;
    // No live-region role: #driftAnnounce announces it once per set of entries.
    return html`<div class="aster-grid-drift">
      <span>${this.#driftText(entries)}</span>
      <button type="button" class="aster-grid-tool" @click=${() => {
        this.#driftDismissed.value = key;
        this.querySelector<HTMLElement>(".aster-grid-scroll")?.focus();
      }}>${this.#text("dismiss")}</button>
    </div>`;
  }

  #countText(layout: Layout): string {
    const count = layout.total;
    const fmt = (n: number) => new Intl.NumberFormat(this.#regional()?.locale ?? "en-GB").format(n);
    const qualify = (rows: string) => this.#tree ? this.#text("topLevelRows", { rows }) : rows;
    if (count === undefined) return this.#deferred() ? this.#text("notLoaded") : this.#text("loading");
    // Plural forms are chosen by the number itself; `{count}` shows it formatted for the region.
    const counted = (key: GridLabel, n: number) => this.#text(key, { count: fmt(n) }, n);
    if (layout.estimate) return qualify(counted("aboutRows", roughly(count)));
    if (layout.atLeast !== undefined) return qualify(counted("atLeastRows", layout.atLeast));
    const rows = qualify(count === 1 ? this.#text("row") : counted("rows", count));
    if (layout.groups === undefined) return rows;
    const groups = layout.groups === 1 ? this.#text("group") : counted("groups", layout.groups);
    return this.#text("groupedRows", { rows, groups });
  }

  #toolbar(view: GridView, countText: string | undefined): View {
    const panel = this.#panel.value;
    const options = this.#toolbarOptions.value;
    const filters = Object.keys(view.filters).length;
    const storedGroups = groupFields(view);
    const grouped = this.#groupedFields(view);
    const refusedGroups = storedGroups.filter((field) => !grouped.includes(field));
    const groupTitle = (field: string) => this.#title(field);
    const visible = this.#visibleColumns(view);
    const filterRefusal = visible.map((column) => this.#filterRefusal(column.field)).find((reason) => reason !== undefined);
    const anyFilterable = visible.some((column) => this.#filterRefusal(column.field) === undefined);
    const tool = (name: Panel, label: string, icon?: View) => html`<button type="button" class="aster-grid-tool"
      aria-label=${icon ? label : nothing} title=${icon ? label : nothing}
      ${styles(anchorName(`${this.#id}-tool-${name}`))}
      aria-expanded=${panel === name ? "true" : "false"} aria-controls=${`${this.#id}-${name}`}
      @click=${() => (this.#panel.value = panel === name ? undefined : name)}>${icon ?? label}</button>`;
    return html`<div class="aster-grid-toolbar" role="toolbar" aria-label=${this.#text("toolbarLabel", { label: this.#label.value })}
      @keydown=${(e: KeyboardEvent) => this.#panelKey(e)}>
      ${countText === undefined ? nothing : html`<span class="aster-grid-total" id=${`${this.#id}-total`} aria-live="polite">${countText}</span>`}
      ${options.expandAll === false || !this.#tree ? nothing : html`<button type="button" class="aster-grid-tool" @click=${() => void this.#expandAll()}>${this.#text("expandAll")}</button>
        <button type="button" class="aster-grid-tool" @click=${() => this.#collapseAll()}>${this.#text("collapseAll")}</button>`}
      ${options.sort === false ? nothing : tool("sort", this.#text("sort"), actionIcons.sort)}
      ${this.#selectionNote.value ? html`<span class="aster-grid-note" role="status">${this.#selectionNote.value}</span>` : nothing}
      ${this.#grouping?.root.error.value !== undefined ? html`<span class="aster-grid-note aster-error" role="status">${this.#text("groupsFailed")}</span>
        <button type="button" class="aster-grid-tool" @click=${() => { this.focus({ preventScroll: true }); void this.#grouping?.retry(); }}>${this.#text("retryGroups")}</button>` : nothing}
      ${this.#refused.value ? html`<span class="aster-grid-note aster-grid-refused">${this.#refused.value}</span>` : nothing}
      ${this.#unseenFailure()}
      ${this.#tree?.searching.value
        ? html`<span class="aster-grid-note" role="status">${this.#text("treeSearching")}</span>`
        : this.#tree?.tooBroad.value
          ? html`<span class="aster-grid-note" role="status">${this.#text("treeTooBroad")}</span>`
          : this.#tree?.error.value !== undefined
            ? html`<span class="aster-grid-note aster-error" role="status">${this.#text("treeSearchFailed")}</span>`
            : nothing}
      ${grouped.map((field, i) => html`<span class="aster-grid-group-tools" data-group-field=${field}>
        <button type="button" class="aster-grid-tool" data-group-action="remove" aria-pressed="true" title=${grouped.length === 1 ? this.#text("stopGrouping") : this.#text("removeGrouping", { field: groupTitle(field) })}
          @click=${() => this.#setView(setGroup(view, storedGroups.filter((f) => f !== field)))}>${i ? this.#text("thenBy", { field: groupTitle(field) }) : this.#text("groupedBy", { field: groupTitle(field) })} ✕</button>
        ${grouped.length > 1 ? html`<button type="button" class="aster-grid-tool" data-group-action="earlier" aria-label=${this.#text("moveGroupingEarlier", { field: groupTitle(field) })} ?disabled=${i === 0}
          @click=${() => this.#reorderGroup(field, -1)}>↑</button>
          <button type="button" class="aster-grid-tool" data-group-action="later" aria-label=${this.#text("moveGroupingLater", { field: groupTitle(field) })} ?disabled=${i === grouped.length - 1}
          @click=${() => this.#reorderGroup(field, 1)}>↓</button>` : nothing}
      </span>`)}
      ${refusedGroups.map((field) => html`<span class="aster-grid-group-tools" data-group-field=${field} data-refused>
        <button type="button" class="aster-grid-tool" data-group-action="remove" title=${this.#text("removeRefusedGrouping", { reason: this.#groupRefusal(field) ?? this.#text("groupingRefused") })}
          @click=${() => this.#setView(setGroup(view, storedGroups.filter((f) => f !== field)))}>${this.#text("groupedBy", { field: groupTitle(field) })} ✕</button>
      </span>`)}
      ${options.filters === false || this.#chrome.value.filterRow === false ? nothing : html`<button type="button" class="aster-grid-tool aster-grid-filter-tool" aria-label=${filters ? this.#text("filtersActive", { count: filters }) : this.#text("filters")} aria-pressed=${this.#filtersShown() ? "true" : "false"}
        ?disabled=${!anyFilterable && filters === 0} title=${!anyFilterable && filters === 0 ? (filterRefusal ?? this.#text("filterRefused")) : filters ? this.#text("filtersActive", { count: filters }) : this.#text("filters")}
        @click=${() => this.#toggleFilters(view)}>${actionIcons.filter}${filters ? html`<span aria-hidden="true">${filters}</span>` : nothing}</button>`}
      ${options.advanced === false ? nothing : html`<button type="button" class="aster-grid-tool" aria-label=${this.#text("advancedFilter")} aria-haspopup="dialog" aria-pressed=${view.criteria ? "true" : "false"}
        ?disabled=${!anyFilterable} title=${!anyFilterable ? (filterRefusal ?? this.#text("filterRefused")) : this.#text("advancedFilter")}
        @click=${(e: Event) => this.#openAdvanced(e.currentTarget as HTMLElement)}>${actionIcons.advancedFilter}</button>`}
      ${!anyFilterable ? html`<span class="aster-sr-only">${filterRefusal ?? this.#text("filterRefused")}</span>` : nothing}
      ${view.criteria ? html`<span class="aster-grid-expression" role="status">${this.#criteriaCheck.value?.valid === false
        ? this.#text("criteriaNeedsRepair")
        : describeCriteria(view.criteria, this.#collection!.type, messagesOf(this))}</span>` : nothing}
      ${options.columns === false ? nothing : tool("columns", this.#text("columns"), actionIcons.columns)}
      ${options.views === false || !this.#persist.value ? nothing : tool("views", this.#text("views"))}
      ${options.add ? html`<button type="button" class="aster-grid-tool aster-grid-add" aria-label=${options.add.label}
        title=${options.add.label} aria-haspopup=${options.add.opensDialog ? "dialog" : nothing}
        @click=${(event: MouseEvent) => options.add!.run(event.currentTarget as HTMLElement)}>${actionIcons.add}</button>` : nothing}
      ${options.extra ?? nothing}
      ${panel === "sort" ? this.#sortPanel(view) : panel === "columns" ? this.#columnsPanel(view) : panel === "views" ? this.#viewsPanel(view) : nothing}
    </div>`;
  }

  #sortPanel(view: GridView): View {
    const fieldTitle = (field: string) => this.#title(field);
    const offered = this.#visibleColumns(view)
      .filter((column) => this.#sortable(column.field))
      .map((column) => ({ field: column.field, offered: true, refusal: undefined as string | undefined }));
    const shown = new Set(offered.map((row) => row.field));
    // A sort on a hidden or now-refused column still shows, with its reason:
    // the panel never says nothing is sorted, and the stored key stays clearable.
    const rows: { field: string; offered: boolean; refusal: string | undefined }[] = [...offered];
    for (const key of view.sort) {
      if (shown.has(key.field)) continue;
      shown.add(key.field);
      rows.push({ field: key.field, offered: false, refusal: this.#sortRefusal(key.field) });
    }
    const active = view.sort.filter((key) => this.#sortable(key.field));
    const priority = new Map(active.map((key, i) => [key.field, i + 1]));
    const toggle = (field: string) => {
      const key = view.sort.find((sortKey) => sortKey.field === field);
      const sorted = key !== undefined;
      const descending = key?.descending === true;
      const name = fieldTitle(field);
      const action = sorted
        ? this.#text("sortActionNow", { field: name, direction: descending ? this.#text("directionDescending") : this.#text("directionAscending") })
        : this.#text("sortAction", { field: name });
      return html`<button type="button" class="aster-grid-sort-direction" aria-label=${action} aria-pressed=${sorted ? "true" : "false"}
        title=${`${action}. ${sorted ? this.#text("sortReverse") : this.#text("sortAscending")}.`}
        @click=${() => this.#setView(sortDirection(view, field, sorted ? !descending : false, this.#multiSort()))}>
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d=${sorted
          ? descending ? "M2 3.5 5 6.5l3-3" : "M2 6.5 5 3.5l3 3"
          : "M2 3.5 5 .5l3 3M2 6.5 5 9.5l3-3"}/></svg>
      </button>`;
    };
    return html`<div class="aster-grid-panel aster-grid-sort-panel aster-popover" popover="manual" ${openWhen(true)}
      ${styles(anchorPlace(`${this.#id}-tool-sort`))} id=${`${this.#id}-sort`} role="group" aria-label=${this.#text("sortRows")}
      @keydown=${(e: KeyboardEvent) => this.#panelKey(e)}>
      <p class="aster-grid-panel-title">${this.#text("sortRows")}</p>
      ${rows.length === 0
        ? html`<p class="aster-grid-panel-note">${this.#text("noSortableColumns")}</p>`
        : html`<ul>
          ${rows.map(({ field, offered, refusal }) => html`<li data-field=${field} ?data-refused=${refusal !== undefined}>
            <span class="aster-grid-sort-name"><span class="aster-grid-sort-title">${fieldTitle(field)}</span>
              ${refusal ? html`<small class="aster-grid-sort-reason">${refusal}</small>` : nothing}</span>
            <span class="aster-grid-sort-actions">
              <small class="aster-grid-sort-priority" aria-hidden="true">${priority.has(field) && active.length > 1 ? priority.get(field) : ""}</small>
              ${priority.has(field) && active.length > 1 ? html`<span class="aster-sr-only">${this.#text("sortPriority", { priority: priority.get(field)! })}</span>` : nothing}
              ${refusal ? nothing : toggle(field)}
              <button type="button" class="aster-grid-sort-clear" aria-label=${this.#text("clearFieldSorting", { field: fieldTitle(field) })} ?disabled=${!view.sort.some((key) => key.field === field)}
                @click=${(e: MouseEvent) => {
                  // Clearing disables this button, so focus a control that survives the render.
                  if (offered) (e.currentTarget as HTMLElement).closest("li")?.querySelector<HTMLElement>(".aster-grid-sort-direction")?.focus();
                  else this.querySelector<HTMLElement>(`.aster-grid-tool[aria-controls="${this.#id}-sort"]`)?.focus();
                  this.#setView(removeSort(view, field));
                }}>
                <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2.5 2.5 7.5 7.5M7.5 2.5 2.5 7.5"/></svg>
              </button>
            </span>
          </li>`)}
        </ul>`}
      <button type="button" class="aster-grid-panel-action" ?disabled=${view.sort.length === 0}
        @click=${() => {
          const first = this.querySelector<HTMLElement>(".aster-grid-sort-panel .aster-grid-sort-direction");
          (first ?? this.querySelector<HTMLElement>(`.aster-grid-tool[aria-controls="${this.#id}-sort"]`))?.focus();
          this.#setView({ ...view, sort: [] });
        }}>${this.#text("clearSorting")}</button>
    </div>`;
  }

  readonly #columnFields = new FieldSelectionModel();

  #columnSchema: DataContext["schema"] | undefined;
  #columnSource: DataContext["schema"] | undefined;

  /**
   * Points the shared field-selection model at this view. The top level is
   * the view's columns in order; a relationship opens from its foreign-key
   * column; the ticked fields are the shown columns.
   */
  #syncColumnFields(view: GridView): FieldSelectionModel {
    const model = this.#columnFields;
    const ctx = this.#ctx.value;
    const type = ctx && this.set ? this.#collection?.type : undefined;
    const policy = this.#policy.value;
    const inView = new Set(view.columns.map(column => column.field));
    if (ctx && this.#columnSchema !== ctx.schema) {
      this.#columnSchema = ctx.schema;
      this.#columnSource = columnFieldSource(ctx.schema);
    }
    // A related column is reached through the relationship its key column opens, when every step is offered;
    // any other related column is listed at the top level, with its breadcrumb, so each column has one row.
    const offered: FieldSelectionOffered = (path, kind) => !kind.collection && (inView.has(path) || columnDiscoverable(this.#policy.peek(), path));
    const attached = (path: string) => {
      const navigation = type?.navigation(path.split("/")[0]!);
      if (!type || !ctx || !this.set || !navigation || navigation.keys.length !== 1 || !inView.has(navigation.keys[0]![0])) return false;
      return columnPath(path, type, ctx.schema) && columnDiscoverable(policy, path)
        && fieldPathReachable(this.#columnSource!, this.set, path, { maxDepth: model.maxDepth, relationships: "foreign-keys", offered });
    };
    const root = view.columns.filter(column => !column.field.includes("/") || !attached(column.field)).map(column => ({ path: column.field, label: this.#title(column.field) }));
    const shown = new Set(this.#visibleColumns(view).map(column => column.field));
    const reasons: Record<string, { hide?: string; move?: string }> = {};
    for (const column of view.columns) {
      const hide = shown.has(column.field) ? this.#hideRefusal(column.field) : undefined;
      const move = this.#moveRefusal(column.field);
      if (hide !== undefined || move !== undefined) reasons[column.field] = { ...(hide !== undefined ? { hide } : {}), ...(move !== undefined ? { move } : {}) };
    }
    untracked(() => {
      if (ctx && this.set && type) {
        model.relationships = "foreign-keys";
        model.offered = offered;
        model.value = [];
        model.source = { schema: this.#columnSource!, entitySet: this.set, root };
      } else {
        model.relationships = "rows";
        model.offered = undefined;
        model.value = [];
        model.source = { fields: root };
      }
      model.policy = reasons;
      model.value = view.columns.filter(column => shown.has(column.field)).map(column => column.field);
    });
    return model;
  }

  /**
   * Applies the picker's ticked fields. Columns that stay shown take the
   * picker's order in their own slots; a new column follows the field before
   * it in the picker's order. Only a column whose tick changed has its hidden
   * flag changed, so a stored preference survives a temporary policy.
   */
  #applyColumnFields(view: GridView, value: readonly string[]): void {
    const chosen = new Set(value);
    const before = new Set(this.#visibleColumns(view).map(column => column.field));
    const known = new Map(view.columns.map(column => [column.field, column]));
    const shownAgain = (column: GridColumn): GridColumn => { const { hidden: _, ...rest } = column; return rest; };
    const queue = value.filter(field => before.has(field));
    const columns: GridColumn[] = view.columns.map(column => {
      if (before.has(column.field) && !chosen.has(column.field)) return { ...column, hidden: true };
      if (!before.has(column.field) && chosen.has(column.field)) return shownAgain(column);
      return before.has(column.field) ? known.get(queue.shift()!)! : column;
    });
    value.forEach((field, index) => {
      if (known.has(field)) return;
      const previous = index > 0 ? columns.findIndex(column => column.field === value[index - 1]) : -1;
      columns.splice(previous + 1, 0, { field });
    });
    const visible = columns.filter(column => !column.hidden).length;
    this.#setView({ ...view, columns, frozen: Math.min(view.frozen, Math.max(0, visible - 1)) });
  }

  #columnsPanel(view: GridView): View {
    const model = this.#syncColumnFields(view);
    return html`<div class="aster-grid-panel aster-grid-columns-panel aster-popover" popover="manual" ${openWhen(true)} ${styles(anchorPlace(`${this.#id}-tool-columns`))}
      id=${`${this.#id}-columns`} role="group" aria-label=${this.#text("columns")}
      @keydown=${(e: KeyboardEvent) => this.#panelKey(e)}>
      <aster-field-selection class="aster-grid-column-fields" .model=${model} .label=${this.#text("columns")} .chrome=${COLUMN_FIELDS_CHROME}
        @value-change=${(event: CustomEvent<FieldSelectionChange>) => {
          event.stopPropagation();
          const current = this.#view.peek();
          if (current) this.#applyColumnFields(current, event.detail.value);
        }}></aster-field-selection>
      <button type="button" class="aster-grid-panel-action" @click=${() => this.#reset()}>${this.#text("resetView")}</button>
    </div>`;
  }

  #viewsPanel(view: GridView): View {
    const saved = this.#saved.value;
    const names = Object.keys(saved.named).sort();
    // The name is read from the input on submit: a re-render mustn't lose what was typed.
    const save = (form: HTMLFormElement) => {
      const n = (form.querySelector("input")?.value ?? "").trim();
      if (!n) return;
      this.#saved.value = { ...saved, named: { ...saved.named, [n]: view } };
      this.#panel.value = undefined;
    };
    return html`<div class="aster-grid-panel aster-popover" popover="manual" ${openWhen(true)} ${styles(anchorPlace(`${this.#id}-tool-views`))}
      id=${`${this.#id}-views`} role="group" aria-label=${this.#text("views")}
      @keydown=${(e: KeyboardEvent) => this.#panelKey(e)}>
      <p class="aster-grid-panel-title">${this.#text("savedViews")}</p>
      ${names.length === 0 ? html`<p class="aster-grid-panel-note">${this.#text("noSavedViews")}</p>` : nothing}
      <ul>
        ${names.map(
          (n) => html`<li>
            <button type="button" class="aster-grid-panel-view" @click=${() => {
              this.#setView(this.#reconcile(saved.named[n]!, this.#offered ?? view));
              this.#panel.value = undefined;
            }}>${n}</button>
            <button type="button" aria-label=${this.#text("deleteView", { name: n })} @click=${() => {
              const { [n]: _, ...rest } = saved.named;
              this.#saved.value = { ...saved, named: rest };
            }}>${this.#text("delete")}</button>
          </li>`,
        )}
      </ul>
      <form class="aster-grid-panel-save" @submit=${(e: SubmitEvent) => (e.preventDefault(), save(e.currentTarget as HTMLFormElement))}>
        <label class="aster-field" data-ring-owner>
          <input aria-label=${this.#text("viewName")} placeholder=${this.#text("viewNamePlaceholder")}>
        </label>
        <button type="submit" class="aster-grid-panel-action">${this.#text("save")}</button>
      </form>
      <button type="button" class="aster-grid-panel-action" @click=${() => this.#reset()}>${this.#text("resetView")}</button>
    </div>`;
  }

  #reset(): void {
    if (this.#offered) this.#setView(this.#offered);
    this.#panel.value = undefined;
  }

  /** Escape in an open panel, or on the toolbar while one is open, closes it; focus goes to its button. */
  #panelKey(e: KeyboardEvent): void {
    const panel = this.#panel.peek();
    if (e.key !== "Escape" || !panel) return;
    e.stopPropagation();
    this.#panel.value = undefined;
    this.querySelector<HTMLElement>(`.aster-grid-tool[aria-controls="${this.#id}-${panel}"]`)?.focus();
  }

  // ── header ──

  #header(column: GridColumn, field: Field | undefined, i: number, view: GridView, numeric: boolean, frozen: number, style: StyleEntries, active: boolean, offset: number): View {
    // Only an effective key counts as sorted: a stored key the page refuses
    // is reported by the drift note, not drawn as if the rows came sorted.
    const keys = view.sort.filter((key) => this.#sortable(key.field));
    const sort = keys.findIndex((key) => key.field === column.field);
    const key = sort >= 0 ? keys[sort] : undefined;
    const ariaSort = sort === 0 ? (key!.descending ? "descending" : "ascending") : nothing;
    const title = this.#title(column.field);
    const align = this.#presentation.value.columns?.[column.field]?.align;
    const refusal = this.#sortRefusal(column.field);
    const move = this.#moveRefusal(column.field);
    const resize = this.#resizeRefusal(column.field);
    const multi = this.#multiSort();
    const hint = [
      refusal ?? this.#text("sortBy", { field: title }) + (multi ? this.#text("addToSort") : ""),
      move ?? this.#text("dragToMove"),
      resize ?? this.#text("dragToResize"),
    ].join(". ");
    return html`<div class="aster-grid-cell aster-grid-header" role="columnheader" aria-colindex=${i + offset} id=${`${this.#id}-h-${i}`}
      data-col=${i} aria-sort=${ariaSort} ?data-numeric=${numeric} ?data-frozen=${i < frozen} data-release=${(i < frozen ? frozenRelease(this.#responsive.value, i) : undefined) ?? nothing} ?data-active=${active} ${styles(style)}
      data-align=${align ?? nothing}
      data-field=${column.field} data-sortable=${refusal ? "false" : "true"} ?data-movable=${!move} ?data-resizable=${!resize}
      @pointerdown=${(e: PointerEvent) => { if (!this.#ownsPress(e)) this.#dragColumn(e, column.field); }}
      @click=${(e: MouseEvent) => { if (!this.#ownsPress(e)) this.#sort(column.field, e.shiftKey); }}>
      ${gridHeaderControls({ title, hint, refusal, description: this.#presentation.value.columns?.[column.field]?.hint,
        sort: key ? { descending: key.descending === true, index: sort + 1, total: keys.length } : undefined,
        menu: this.showHeaderMenu ? { label: this.#text("columnOptions", { field: title }), open: (event) => this.#openMenu(column.field, event.currentTarget as HTMLElement) } : undefined,
        resize: resize ? undefined : { start: (event) => this.#resize(event, column.field), reset: () => this.#setView(setWidth(this.#view.peek()!, column.field, undefined)) },
      })}
    </div>`;
  }

  #menuItems(field: string): MenuItem[] {
    const view = this.#view.peek()!;
    const title = this.#title(field);
    const visible = this.#visibleColumns(view);
    const frozen = this.#frozenCount(view, visible);
    const at = visible.findIndex((c) => c.field === field);
    const set = (v: GridView) => this.#setView(v);
    const width = (delta: number) => set(setWidth(view, field, (visible[at]?.width ?? this.#measuredWidth(field)) + delta));
    const frozenHere = at + 1 === frozen;
    const move = (to: number) => set(moveColumn(view, field, view.columns.findIndex((c) => c.field === visible[to]?.field)));
    const sortedFields = groupFields(view);
    const groupRefusal = this.#groupRefusal(field);
    const freezeRefusal = this.#freezeThroughRefusal(field);
    const moveRefusal = this.#moveRefusal(field);
    const resizeRefusal = this.#resizeRefusal(field);
    const hideRefusal = at < 0 ? undefined : this.#hideRefusal(field);
    const moveItem = (label: string, run: () => void, unavailable?: string): MenuItem =>
      moveRefusal ? { label, run: () => {}, disabled: moveRefusal } : { label, run, ...(unavailable ? { disabled: unavailable } : {}) };
    const custom = this.#columnMenu.value(field);
    return [
      ...custom,
      ...(custom.length ? [{ kind: "separator" as const }] : []),
      ...(this.#sortable(field)
        ? [
            gridSortMenu(view, field, { messages: messagesOf(this), multi: this.#multiSort(), change: set, labels: {
              sort: this.#text("menuSort"), ascending: this.#text("ascending"), descending: this.#text("descending"),
              notSorted: this.#text("notSorted"), addToSort: this.#text("addToSortMenu"),
            } }),
            { kind: "separator" as const },
          ]
        : []),
      groupRefusal
        ? { label: this.#text("groupBy", { field: title }), run: () => {}, disabled: groupRefusal }
        : { kind: "check", label: this.#text("groupBy", { field: title }), checked: sortedFields.includes(field), run: () => set(setGroup(view, sortedFields.includes(field) ? sortedFields.filter((f) => f !== field) : [...sortedFields, field])) },
      freezeRefusal
        ? { label: this.#text("freezeUpTo", { field: title }), run: () => {}, disabled: freezeRefusal }
        : {
            kind: "check",
            label: this.#text("freezeUpTo", { field: title }),
            checked: frozenHere,
            run: () => set(frozenHere ? { ...view, frozen: 0 } : freezeThrough(view, field, (f) => this.#measuredWidth(f))),
          },
      {
        kind: "submenu",
        label: this.#text("menuMove"),
        items: [
          moveItem(this.#text("moveLeft"), () => set(nudgeColumn(view, field, -1)), at > 0 ? undefined : this.#text("firstColumn")),
          moveItem(this.#text("moveRight"), () => set(nudgeColumn(view, field, 1)), at < visible.length - 1 ? undefined : this.#text("lastColumn")),
          moveItem(this.#text("moveToStart"), () => move(0), at > 0 ? undefined : this.#text("firstColumn")),
          moveItem(this.#text("moveToEnd"), () => move(visible.length - 1), at < visible.length - 1 ? undefined : this.#text("lastColumn")),
        ],
      },
      {
        kind: "submenu",
        label: this.#text("menuWidth"),
        items: resizeRefusal
          ? [this.#text("wider"), this.#text("narrower"), this.#text("fitSpace")].map((label): MenuItem => ({ label, run: () => {}, disabled: resizeRefusal }))
          : [
              { label: this.#text("wider"), run: () => width(40) },
              { label: this.#text("narrower"), run: () => width(-40) },
              { label: this.#text("fitSpace"), run: () => set(setWidth(view, field, undefined)) },
            ],
      },
      { kind: "separator" },
      hideRefusal
        ? { label: this.#text("hideField", { field: title }), run: () => {}, disabled: hideRefusal }
        : { label: this.#text("hideField", { field: title }), run: () => set(setHidden(view, field, true)) },
      { label: this.#text("columnsEllipsis"), run: () => (this.#panel.value = "columns") },
    ];
  }

  #openMenu(field: string, anchor: HTMLElement, returnTo: HTMLElement = anchor): void {
    const title = this.#title(field);
    this.querySelector<Menu>(".aster-grid-menu")?.openFrom(anchor, this.#menuItems(field), this.#text("rowColumn", { field: title }), returnTo);
  }

  /**
   * The row's menu: the page's actions for the record, then the column's
   * own options as a submenu. At the pointer, or under the active cell.
   */
  #openRowMenu(row: number, col: number, point?: { x: number; y: number }): void {
    const item = untracked(() => this.#layout()).at(row);
    const field = this.#visibleColumns(this.#view.peek()!)[col]?.field;
    if (!field) return;
    const title = this.#collection!.type.field(field)?.title ?? field;
    const key = item.kind === "row" ? item.key : undefined;
    const entity = key === undefined ? undefined : untracked(() => this.#collection!.record(key)?.entity);
    const actions = key !== undefined && entity ? this.#rowMenu.peek()(entity, key) : [];
    const items: MenuItem[] = [
      ...actions,
      ...(actions.length ? [{ kind: "separator" as const }] : []),
      { kind: "submenu", label: this.#text("rowColumn", { field: title }), items: this.#menuItems(field) },
    ];
    const cell = this.querySelector<HTMLElement>(`#${CSS.escape(`${this.#id}-${row}-${col}`)}`);
    const rect = cell?.getBoundingClientRect();
    const at = point ?? { x: rect?.left ?? 0, y: rect?.bottom ?? 0 };
    this.querySelector<Menu>(".aster-grid-menu")?.openAt(at, items, key !== undefined ? this.#text("rowMenu") : this.#text("rowColumn", { field: title }), this.querySelector(".aster-grid-scroll"));
  }

  // ── filters ──

  /** A filter cell whose operator allowlist leaves no usable control. */
  #filterRefused(reason: string): View {
    return html`<span class="aster-grid-filter-refused" data-filterable="false" title=${reason}>${this.#text("notFilterable")}<span class="aster-sr-only"> ${reason}</span></span>`;
  }

  #filter(column: GridColumn, field: Field | undefined, view: GridView): View {
    if (!field) return nothing;
    const refusal = this.#filterRefusal(column.field);
    if (refusal) return this.#filterRefused(refusal);
    const operators = this.#operators(column.field);
    const title = this.#title(column.field);
    const current = view.filters[column.field];
    const lookup = this.#lookups.value[column.field];
    if (lookup && !operators.includes("in")) return this.#filterRefused(this.#filterOperatorRefusal(column.field, "in")!);
    if (!lookup && (field.type === "Edm.Boolean" || field.allowedValues) && !operators.includes("eq")) return this.#filterRefused(this.#filterOperatorRefusal(column.field, "eq")!);
    const ranged = isNumeric(field) || field.type === "Edm.Date";
    if (!lookup && !(field.type === "Edm.Boolean" || field.allowedValues) && !ranged && !operators.includes("contains")) {
      return this.#filterRefused(this.#filterOperatorRefusal(column.field, "contains")!);
    }
    if (!lookup && ranged && !["eq", "gt", "ge", "lt", "le"].some((op) => operators.includes(op))) {
      return this.#filterRefused(this.#filterOperatorRefusal(column.field, "eq")!);
    }
    const pick = (options: readonly Option[], value: Value | undefined, to: (v: Value) => Criteria | undefined) =>
      html`<aster-choice .label=${this.#text("filterField", { field: title })} .placeholder=${GRID_TEXT.text(this, "any")} .options=${[{ value: "\u0000any", label: GRID_TEXT.text(this, "any") }, ...options]}
        .value=${value ?? "\u0000any"}
        @change=${(e: CustomEvent<Value>) => this.#setView(setFilter(this.#view.peek()!, column.field, e.detail === "\u0000any" ? undefined : to(e.detail)))}></aster-choice>`;
    const eq = (v: Value): Criteria => ({ op: "eq", field: column.field, value: v });
    // The grid's own filters are plain values; a relative date shows as no choice.
    const chosen = current && current.op === "eq" && "value" in current && !isRelative(current.value) ? current.value : undefined;
    if (lookup) {
      // Any of several: chips, and an `in` filter.
      const values = !current ? [] : current.op === "in" ? current.values : chosen !== undefined ? [chosen] : [];
      return html`<aster-picker .options=${this.#optionsFor(column.field, lookup)} .multiple=${true} .values=${values}
        .label=${this.#text("filterField", { field: title })} .placeholder=${GRID_TEXT.text(this, "any")}
        @change=${(e: CustomEvent<readonly Value[]>) =>
          this.#setView(setFilter(this.#view.peek()!, column.field, e.detail.length ? { op: "in", field: column.field, values: e.detail } : undefined))}></aster-picker>`;
    }
    if (field.type === "Edm.Boolean") return pick([{ value: true, label: GRID_TEXT.text(this, "yes") }, { value: false, label: GRID_TEXT.text(this, "no") }], chosen, eq);
    if (field.allowedValues) return pick(field.allowedValues.map((a) => ({ value: a.value, label: a.label ?? String(a.value) })), chosen, eq);
    const text = this.#filterText.value[column.field] ?? (ranged ? rangeText(current, this.#regional()?.locale) : current && "value" in current ? String(current.value) : "");
    const error = this.#filterErrors.value[column.field];
    const errorId = `${this.#id}-filter-${column.field}`;
    const date = field.type === "Edm.Date";
    const anchor = `${this.#id}-filter-anchor-${column.field}`;
    const dialog = `${this.#id}-filter-calendar`;
    const open = date && this.#filterCalendar.open.value && this.#filterCalendarField.value === column.field;
    const button = `${this.#id}-filter-date-${column.field}`;
    const close = (refocus: boolean) => {
      this.#filterCalendar.open.value = false;
      if (refocus) this.querySelector<HTMLElement>(`#${CSS.escape(button)}`)?.focus();
    };
    return html`<label class="aster-field" data-ring-owner ${styles(date ? anchorName(anchor) : {})}>
        <input .value=${live(text)} aria-label=${this.#text("filterField", { field: title })} aria-invalid=${error ? "true" : nothing}
          aria-describedby=${error ? errorId : nothing}
          placeholder=${GRID_TEXT.text(this, ranged ? (date ? "datePlaceholder" : "numberPlaceholder") : "containsPlaceholder")}
          @input=${(e: InputEvent) => this.#typeFilter(column.field, field, (e.target as HTMLInputElement).value, ranged)}
          @keydown=${(e: KeyboardEvent) => e.key === "Enter" && this.#flushFilter(column.field)}
          @blur=${() => {
            this.#flushFilter(column.field);
            // Back at rest, a filter that applied shows its criteria the region's way and the next edit starts under it.
            if (ranged && this.#filterLocale.delete(column.field) && !this.#filterErrors.peek()[column.field]) {
              const { [column.field]: _, ...rest } = this.#filterText.peek();
              this.#filterText.value = rest;
            }
          }}>
        ${date
          ? html`<button type="button" class="aster-date-button" id=${button} aria-label=${this.#text("chooseFilterDate", { field: title })}
              aria-haspopup="dialog" aria-expanded=${open ? "true" : "false"} aria-controls=${dialog}
              @click=${(e: MouseEvent) => {
                e.preventDefault();
                if (open) return close(false);
                this.#filterCalendarField.value = column.field;
                const shown = current && "value" in current && typeof current.value === "string" ? current.value : undefined;
                this.#filterCalendar.show(/\d{4}-\d{2}-\d{2}/.exec(text)?.[0] ?? shown, today(this.#ctx.peek() ?? scopeOf(this)?.ctx));
                closeOutside(this.#filterCalendar, this);
              }}>
              <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M5.5 2v3M10.5 2v3"/></svg>
            </button>`
          : nothing}
      </label>
      ${open
        ? calendarView(this.#filterCalendar, {
            messages: messagesOf(this),
            locale: this.#regional()?.locale,
            weekStart: this.#regional() ? weekStart(this.#regional()!.locale) : undefined,
            id: dialog,
            anchor,
            value: undefined,
            today: today(this.#ctx.peek() ?? scopeOf(this)?.ctx),
            label: this.#text("chooseFilterDate", { field: title }),
            choose: (d) => {
              close(true);
              this.#typeFilter(column.field, field, withDate(text, d), ranged);
            },
            dismiss: close,
          })
        : nothing}
      ${error ? html`<p class="aster-error" id=${errorId}>${error}</p>` : nothing}`;
  }

  /** Applies a filter being typed now, rather than after the pause: Enter or leaving the input. */
  #flushFilter(name: string): void {
    const pending = this.#filterApply.get(name);
    if (!pending) return;
    clearTimeout(this.#filterTimers.get(name));
    pending();
  }

  readonly #filterApply = new Map<string, () => void>();

  /** The locale each filter's typed text began under; it reads that text until the input returns to rest. */
  readonly #filterLocale = new Map<string, string>();

  #typeFilter(name: string, field: Field, text: string, ranged: boolean): void {
    this.#filterText.value = { ...this.#filterText.peek(), [name]: text };
    const regional = this.#regional()?.locale;
    if (!this.#filterLocale.has(name) && regional) this.#filterLocale.set(name, regional);
    const locale = this.#filterLocale.get(name);
    clearTimeout(this.#filterTimers.get(name));
    const apply = () => {
      this.#filterApply.delete(name);
        const parsed: { criteria?: Criteria | undefined; error?: string } = ranged
          ? parseRange(field, text, messagesOf(this), locale)
          : { criteria: containsText(name, text) };
        const refused = parsed.criteria && !parsed.error ? this.#criteriaOperatorRefusal(name, parsed.criteria) : undefined;
        if (refused) parsed.error = refused;
        const { [name]: _, ...errors } = this.#filterErrors.peek();
        this.#filterErrors.value = parsed.error ? { ...errors, [name]: parsed.error } : errors;
        if (!parsed.error) this.#setView(setFilter(this.#view.peek()!, name, parsed.criteria));
    };
    this.#filterApply.set(name, apply);
    this.#filterTimers.set(name, setTimeout(apply, FILTER_DELAY));
  }

  #toggleFilters(view: GridView): void {
    if (this.#chrome.peek().filterRow === false) return;
    const showing = this.#filtersShown();
    if (showing && Object.keys(view.filters).length > 0) {
      this.#filterText.value = {};
      this.#filterErrors.value = {};
      this.#setView({ ...view, filters: {} });
    }
    // A forced row stays open; the button still clears its filters.
    if (this.#chrome.peek().filterRow === true) return;
    this.#showFilters.value = !showing;
  }

  #optionsFor(field: string, lookup: Lookup): PickerOptions {
    let options = this.#options.get(field);
    if (!options) {
      const ctx = this.#ctx.peek()!;
      options = new PickerOptions(ctx, { set: lookup.set, display: lookup.display, pageSize: 500 });
      void options.all.loadAll();
      this.#options.set(field, options);
      const all = options.all;
      this.onDisconnect(() => ctx.release(all));
    }
    return options;
  }

  // ── cells ──

  #cell(column: GridColumn, field: Field | undefined, entity: Entity, key: KeyText, ctx: DataContext, mapped?: MappedValue, hidden?: ReadonlySet<string>, known?: ReadonlySet<string>): View | string {
    const value: Value | undefined = entity[column.field];
    const legacy = this.#presentation.value.columns?.[column.field];
    const descriptor = resolveFieldPresentation(field, column.field, this.#fieldPresentation.value, { ...(legacy?.format ? { format: legacy.format } : {}), ...(legacy?.valueMap ? { valueMap: legacy.valueMap } : {}) });
    const regional = this.#regional();
    if (Object.keys(descriptor).length) return presentField({ field, name: column.field, value, entity, key, hidden, known, regional, messages: messagesOf(this) }, descriptor);
    if (value === undefined) return "";
    if (mapped) return mapped.label;
    const lookup = this.#lookups.value[column.field];
    if (lookup && value !== null && value !== undefined) {
      const related = ctx.lookup(lookup.set, keyText([value])).value;
      return related ? String(related[lookup.display] ?? "") : html`<span class="aster-grid-skeleton"></span>`;
    }
    return cellText(field, value, this.#presentation.value.columns?.[column.field]?.format, regional, messagesOf(this));
  }

  /** The page's regional formats, read so a change re-renders the cells that use them. */
  #regional(): RegionalFormats | undefined {
    return scopeOf(this)?.regional?.value;
  }

  #external(): Collection | undefined {
    const binding = this.#binding.value;
    if (binding) return binding;
    // A tree owns one collection per level; a supplied selection is state, not the data binding.
    if (this.#treeOptions.value) return undefined;
    return this.#selection.value?.collection;
  }

  #syncBound(): void {
    const collection = this.#external();
    const view = this.#view.value;
    const base = this.#base.value;
    const paths = this.#sortPaths.value;
    // Capability changes alter the projected query even when the view doesn't.
    this.#policy.value;
    this.#ctx.value;
    if (!collection) { this.#bound = undefined; return; }
    const query = collection.query;
    untracked(() => {
      if (collection !== this.#bound || query !== this.#boundQuery) {
        const sameFilter = collection === this.#bound && JSON.stringify(query.filter) === JSON.stringify(this.#boundQuery?.filter);
        const initial = this.#bound === undefined;
        this.#bound = collection;
        this.#boundQuery = query;
        if (!sameFilter) this.#boundBase = query.filter;
        const reverse = new Map(Object.entries(paths).map(([field, path]) => [path, field]));
        const { criteria: _, ...rest } = view ?? defaultView(collection.type);
        this.view = { ...(sameFilter || initial ? (view ?? rest) : rest), ...(!sameFilter && !initial ? { filters: {} } : {}),
          sort: (query.orderBy ?? []).map((sort) => ({ ...sort, field: reverse.get(sort.field) ?? sort.field })) };
        return;
      }
      if (!view) return;
      const parts = [this.#boundBase, base].filter((c): c is Criteria => c !== undefined);
      const filter = parts.length > 1 ? { op: "and" as const, args: parts } : parts[0];
      // View entries go through capability filtering; refused filters drop out and the drift note reports them.
      const projected = this.#query(query.set, view, filter, paths);
      if (JSON.stringify([query.filter, query.orderBy, query.select]) === JSON.stringify([projected.filter, projected.orderBy, projected.select])) return;
      const { filter: _filter, orderBy: _orderBy, ...rest } = query;
      const next: Query = { ...rest, ...projected };
      this.#boundQuery = next;
      collection.setQuery(next);
    });
  }

  #recoverActive(): void {
    this.#version.value;
    // Paged mode keeps the active row inside the page it chose.
    if (this.#pagedMode()) return;
    const grouping = this.#grouping;
    if (grouping) {
      const rows = grouping.rows.value;
      const total = grouping.total.value;
      const key = this.#activeKey.value;
      const header = this.#groupFocus.value;
      untracked(() => {
        const { row, col } = this.#active.peek();
        if (row < 0 || total === undefined) return;
        let next = rows.findIndex((r) => r.kind === "row" ? key !== undefined && r.key === key : key === undefined && r.id === header?.id);
        if (next < 0 && header) {
          for (let n = header.path.length; n > 0 && next < 0; n--) next = rows.findIndex((r) => r.kind === "group" && JSON.stringify(r.path) === JSON.stringify(header.path.slice(0, n)));
        }
        if (next < 0) next = Math.min(row, Math.max(0, rows.length - 1));
        if (next !== row) this.#active.value = { row: next, col };
        const target = rows[next];
        if (target?.kind === "group" && (key !== undefined || header?.id !== target.id)) {
          this.#activeKey.value = undefined;
          this.#groupFocus.value = { id: target.id, path: target.path };
        }
      });
      return;
    }
    const collection = this.#collection;
    if (!collection || !this.#external()) return;
    const keys = collection.keys.value;
    if (collection.count.value === undefined) return;
    const active = this.#activeKey.value;
    untracked(() => {
      const { row, col } = this.#active.peek();
      if (row < 0) return;
      const found = active === undefined ? -1 : keys.indexOf(active);
      const next = found >= 0 ? found : Math.min(row, Math.max(0, keys.length - 1));
      if (next !== row) this.#active.value = { row: next, col };
      // An evicted position keeps its navigation key until that position is loaded again.
      if (keys[next] !== undefined || keys.length === 0) this.#activeKey.value = keys[next];
    });
  }

  #canDeselect(selection: Selection): boolean {
    return !selection.multiple && !selection.fallback && this.#selectFeature().deselectOnRepeat === true;
  }

  #choose(key: KeyText, index: number, extend: boolean, toggle: boolean): boolean {
    if (!this.#selectionAllowed()) return false;
    const selection = this.#selection.peek();
    if (!selection) return false;
    let accepted = true;
    if (extend && selection.multiple) {
      accepted = selection.selectAll(this.#shiftRange(selection, key, index, this.#selectionAnchor));
    } else if (!extend && this.#cascadeEnabled(selection)) {
      // Cascades settle several keys at once: toggling the clicked row first
      // would keep it selected when an ordered selection rejects the whole.
      accepted = this.#cascadeChoose(selection, key, !selection.keys.peek().includes(key));
      this.#selectionAnchor = { key, index, query: selection.collection.query };
    } else {
      if (this.#canDeselect(selection) && selection.key.peek() === key) selection.clear();
      else if (toggle || selection.ordered) accepted = selection.toggle(key);
      else selection.select(key);
      this.#selectionAnchor = { key, index, query: selection.collection.query };
    }
    this.#selectionNote.value = accepted ? "" : GRID_TEXT.text(this, "selectLimit", { max: String(selection.maxOrdered) });
    return accepted;
  }

  /** The keys between the anchor and the click: visible tree order when there is a tree, membership order otherwise. */
  #shiftRange(selection: Selection, key: KeyText, index: number, anchor: { key: KeyText; index: number; query: Query } | undefined): KeyText[] {
    if (this.#tree && anchor) {
      const visible = this.#layout().keys;
      const from = visible.indexOf(anchor.key);
      const to = visible.indexOf(key);
      if (from >= 0 && to >= 0) {
        return visible.slice(Math.min(from, to), Math.max(from, to) + 1).filter((k): k is KeyText => k !== undefined);
      }
    }
    const slots = selection.collection.keys.peek();
    const loaded = anchor ? slots.indexOf(anchor.key) : -1;
    const from = loaded >= 0 ? loaded : anchor?.query === selection.collection.query ? anchor.index : index;
    return slots.slice(Math.min(from, index), Math.max(from, index) + 1).filter((k): k is KeyText => k !== undefined);
  }

  /** Cascade needs a tree, a multiple shared selection and the tree's switch. */
  #cascadeEnabled(selection: Selection): boolean {
    return selection.multiple && this.#tree !== undefined && this.#treeOptions.value?.cascadeSelection === true;
  }

  /** The loaded tree rows whose parent chain passes through `key`. */
  #loadedDescendants(key: KeyText): KeyText[] {
    const rows = this.#tree?.rows.peek() ?? [];
    const parentOf = new Map<KeyText, KeyText | undefined>();
    for (const row of rows) if (row.key !== undefined) parentOf.set(row.key, row.parent);
    const under = (candidate: KeyText): boolean => {
      let parent = parentOf.get(candidate);
      while (parent !== undefined) {
        if (parent === key) return true;
        parent = parentOf.get(parent);
      }
      return false;
    };
    return rows.flatMap((row) => (row.key !== undefined && under(row.key) ? [row.key] : []));
  }

  /**
   * Applies a selection to a node's loaded descendants, and settles each
   * ancestor on whether all its loaded children are chosen. `choosing` is
   * the clicked row's state before this call, which itself changes nothing.
   */
  #cascadeChoose(selection: Selection, key: KeyText, choosing: boolean): boolean {
    const rows = this.#tree?.rows.peek() ?? [];
    const parentOf = new Map<KeyText, KeyText | undefined>();
    for (const row of rows) if (row.key !== undefined) parentOf.set(row.key, row.parent);
    const under = new Set<KeyText>([key, ...this.#loadedDescendants(key)]);
    let next = [...selection.keys.peek()];
    if (choosing) {
      for (const row of rows) if (row.key !== undefined && under.has(row.key) && !next.includes(row.key)) next.push(row.key);
    } else {
      next = next.filter((candidate) => !under.has(candidate));
    }
    let parent = parentOf.get(key);
    while (parent !== undefined) {
      const children = rows.flatMap((row) => (row.key !== undefined && row.parent === parent ? [row.key] : []));
      const completed = children.length > 0 && children.every((child) => next.includes(child));
      if (completed && !next.includes(parent)) next.push(parent);
      if (!completed) next = next.filter((candidate) => candidate !== parent);
      parent = parentOf.get(parent);
    }
    return selection.selectAll(next);
  }

  #moveSelection(key: KeyText, delta: number): void {
    if (!this.#selectionAllowed()) return;
    const selection = this.#selection.peek();
    if (!selection) return;
    const index = selection.keys.peek().indexOf(key) + delta;
    if (selection.move(key, index)) this.#selectionNote.value = GRID_TEXT.text(this, "movedTo", { position: index + 1 });
  }

  #selectionControl(key: KeyText, entity: Entity | undefined, chosen: readonly KeyText[], hidden?: ReadonlySet<string>): View {
    const selection = this.#selection.value!;
    const index = chosen.indexOf(key);
    const field = this.#collection!.type.titleField;
    const name = field && hidden?.has(field) ? this.#text("hiddenValue") : String((entity && field ? entity[field] : undefined) ?? key);
    return html`<span class="aster-grid-selection" @click=${(e: Event) => e.stopPropagation()}
      @dblclick=${(e: Event) => e.stopPropagation()}
      @focusout=${(e: FocusEvent) => {
        const node = e.currentTarget as HTMLElement;
        queueMicrotask(() => { if (!node.contains(document.activeElement)) this.#selectionInside.value = undefined; });
      }} @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault(); this.#selectionInside.value = undefined; this.focus();
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          const buttons = [...(e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
          buttons[(index + step(e) + buttons.length) % buttons.length]?.focus();
        }
        if (e.key !== "Tab") e.stopPropagation();
      }}>
      <button type="button" class="aster-grid-pick" tabindex=${this.#selectionInside.value === key ? 0 : -1} aria-pressed=${String(index >= 0)}
        aria-label=${GRID_TEXT.text(this, index >= 0 && (selection.multiple || this.#canDeselect(selection)) ? "deselectRow" : "selectRow", { name })}
        @click=${() => this.#choose(key, this.#collection!.keys.peek().indexOf(key), false, selection.multiple)}>
        ${index < 0
          ? html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="4.5"/></svg>`
          : selection.ordered ? String(index + 1)
            : html`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3 8 3.5 3.5L13 5"/></svg>`}</button>
      ${selection.ordered && index >= 0 ? html`<span class="aster-sr-only">${GRID_TEXT.text(this, "selectionPosition", { position: index + 1, total: chosen.length })}</span>
        <button type="button" tabindex=${this.#selectionInside.value === key ? 0 : -1} class="aster-grid-pick" aria-label=${GRID_TEXT.text(this, "moveEarlier", { name })}
          ?disabled=${index === 0} @click=${() => this.#moveSelection(key, -1)}>↑</button>
        <button type="button" tabindex=${this.#selectionInside.value === key ? 0 : -1} class="aster-grid-pick" aria-label=${GRID_TEXT.text(this, "moveLater", { name })}
          ?disabled=${index === chosen.length - 1} @click=${() => this.#moveSelection(key, 1)}>↓</button>` : nothing}
    </span>`;
  }

  /**
   * The selection column's header. With a multiple shared selection it is a
   * select-all for the loaded rows, mixed when only some are chosen; a single
   * or owned selection has nothing to select in bulk.
   */
  #selectionHead(selection: Selection | undefined, chosen: readonly KeyText[]): View {
    const loaded = this.#tree
      ? this.#tree.rows.peek().flatMap((row) => (row.key !== undefined ? [row.key] : []))
      : this.#collection?.keys.value.filter((key): key is KeyText => key !== undefined) ?? [];
    const loadedSet = new Set(loaded);
    const picked = loaded.filter((key) => chosen.includes(key));
    const checked = loaded.length > 0 && picked.length === loaded.length;
    const mixed = picked.length > 0 && !checked;
    const multiple = selection?.multiple === true;
    return html`<div class="aster-grid-cell aster-grid-select aster-grid-select-head" role="columnheader" aria-colindex="1" id=${`${this.#id}-h-s`}>
      ${multiple
        ? html`<input type="checkbox" .checked=${checked} .indeterminate=${mixed} tabindex="0"
            aria-label=${GRID_TEXT.text(this, checked ? "clearLoaded" : mixed ? "selectAllSome" : "selectAll")}
            @change=${(e: Event) => {
              const input = e.currentTarget as HTMLInputElement;
              if (!selection) return;
              if (checked) {
                const keep = chosen.filter((key) => !loadedSet.has(key));
                selection.selectAll(keep);
                this.#selectionNote.value = keep.length ? GRID_TEXT.text(this, keep.length === 1 ? "keptRow" : "keptRows", { count: keep.length }) : "";
              } else if (selection.selectAll([...new Set([...chosen, ...loaded])])) {
                this.#selectionNote.value = "";
              } else {
                this.#selectionNote.value = GRID_TEXT.text(this, "selectLimit", { max: String(selection.maxOrdered) });
              }
              const now = selection.keys.peek();
              const picked = loaded.filter((key) => now.includes(key)).length;
              input.checked = loaded.length > 0 && picked === loaded.length;
              input.indeterminate = picked > 0 && picked < loaded.length;
            }}>`
        : html`<span class="aster-sr-only">${GRID_TEXT.text(this, "selection")}</span>`}
    </div>`;
  }

  /** One row's checkbox in the leading selection column. */
  #selectionCell(key: KeyText | undefined, index: number, selection: Selection | undefined, chosen: readonly KeyText[], entity: Entity | undefined, hidden?: ReadonlySet<string>): View {
    if (key === undefined) return html`<div class="aster-grid-cell aster-grid-select" role="gridcell" aria-colindex="1" data-col="-1"></div>`;
    const chosenIndex = chosen.indexOf(key);
    const checked = selection ? chosenIndex >= 0 : key === this.#selected.value;
    const field = this.#collection?.type.titleField;
    const name = field && hidden?.has(field) ? this.#text("hiddenValue") : String((entity && field ? entity[field] : undefined) ?? key);
    // A folder with some chosen descendants is mixed while cascade is on.
    const mixed = !checked && selection?.multiple === true && this.#tree !== undefined && this.#treeOptions.value?.cascadeSelection === true
      && this.#loadedDescendants(key).some((descendant) => chosen.includes(descendant));
    const label = mixed
      ? GRID_TEXT.text(this, "selectAllUnder", { name })
      : GRID_TEXT.text(this, selection && (selection.multiple || this.#canDeselect(selection)) ? (checked ? "deselectRow" : "selectRow") : (checked ? "selectedRow" : "selectRow"), { name });
    return html`<div class="aster-grid-cell aster-grid-select" role="gridcell" aria-colindex="1" data-col="-1">
      <input type="checkbox" .checked=${checked} .indeterminate=${mixed} tabindex="-1" aria-label=${label}
        @change=${(e: Event) => {
          const input = e.currentTarget as HTMLInputElement;
          if (selection) this.#choose(key, this.#collection!.keys.peek().indexOf(key), false, selection.multiple);
          else this.#activate(index, this.#active.peek().col);
          // The native toggle ran first; settle it on the state that resulted.
          input.checked = selection ? selection.keys.peek().includes(key) : key === this.#selected.peek();
          const chosenNow = selection?.keys.peek() ?? [];
          input.indeterminate = !input.checked && selection?.multiple === true && this.#tree !== undefined && this.#treeOptions.peek()?.cascadeSelection === true
            && this.#loadedDescendants(key).some((descendant) => chosenNow.includes(descendant));
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === "Escape") {
            e.preventDefault();
            this.focus();
          } else if (e.key !== "Tab") e.stopPropagation();
        }}
        @dblclick=${(e: MouseEvent) => e.stopPropagation()}
        @contextmenu=${(e: MouseEvent) => e.stopPropagation()}>
      ${selection?.ordered && chosenIndex >= 0 ? html`<span class="aster-grid-select-rank" aria-hidden="true">${chosenIndex + 1}</span>` : nothing}
    </div>`;
  }

  // ── data and view ──

  /** With `persist`, the person's last view replaces the page's, reconciled with today's columns. */
  #reconcile(stored: GridView, offered: GridView): GridView {
    const ctx = this.#ctx.peek();
    return reconcile(stored, ctx && this.set ? offerStoredColumnPaths(stored, offered, ctx.schema.set(this.set).type, ctx.schema) : offered);
  }

  #restore(): void {
    const key = this.#persist.value;
    const offered = this.#offered;
    if (!key || !offered) return;
    // Tracked, so supplying other preferences reads their views.
    const preferences = this.preferences;
    untracked(() => {
      const saved = loadViews(preferences, key);
      this.#restored = true;
      this.#saved.value = saved;
      if (saved.current) this.#view.value = this.#reconcile(saved.current, offered);
    });
  }

  /** The one place views are written: the current view and the named ones, whenever either changes. */
  #keep(): void {
    const view = this.#view.value;
    const saved = this.#saved.value;
    const key = this.#persist.value;
    if (!key || !view || !this.#restored) return;
    storeViews(this.preferences, key, { named: saved.named, current: view });
  }

  /** Stored views have been read; until then, writing would replace them. */
  #restored = false;
  /** The view and effective selection the change events last reported. */
  #viewBefore: GridView | undefined;
  #selectionBefore: string | undefined;

  /** Publishes the shared selection or active row, plus view and total. */
  #announce(): void | (() => void) {
    const key = this.#publish.value;
    const scope = scopeOf(this);
    this.#version.value;
    const ctx = this.#ctx.peek();
    const collection = this.#collection;
    if (!key || !scope || !ctx || !collection) return undefined;
    const shared = this.#selection.value;
    const publication = shared ? selectionPublication(shared) : undefined;
    return scope.publish(key, {
      values: {
        key: this.#selected,
        selected: computed(() => {
          const k = this.#selected.value;
          return k === undefined ? undefined : collection.record(k)?.entity;
        }),
        any: computed(() => this.#selected.value !== undefined),
        ...publication?.values,
        view: computed(() => this.#view.value),
        total: computed(() => this.#layout().total),
      },
      types: { selected: collection.type },
      ...(publication?.hidden ? { hidden: publication.hidden } : {}),
    });
  }

  /** Drift is announced once per set of dropped entries; dismissing hides the note, not the announcement. */
  #driftAnnounced = "";

  /** Notifies after the view changed, whichever code changed it; never cancelable. */
  #viewChanged(): void {
    const view = this.#view.value;
    if (view === this.#viewBefore) return;
    const before = this.#viewBefore;
    this.#viewBefore = view;
    if (!before || !view) return;
    if (JSON.stringify(before.sort) !== JSON.stringify(view.sort)) this.emit("sort-change", { sort: view.sort }, { cancelable: false });
    if (JSON.stringify(before.filters) !== JSON.stringify(view.filters)) this.emit("filter-change", { filters: view.filters }, { cancelable: false });
    if (JSON.stringify(before.criteria) !== JSON.stringify(view.criteria)) this.emit("criteria-change", { criteria: view.criteria }, { cancelable: false });
  }

  /** Notifies after the effective selection changed; owned selection reports its one key. */
  #selectionChanged(): void {
    const shared = this.#selection.value;
    const keys = shared ? [...shared.keys.value] : this.#selected.value === undefined ? [] : [this.#selected.value];
    const id = keys.join("\u0000");
    if (id === this.#selectionBefore) return;
    const first = this.#selectionBefore === undefined;
    this.#selectionBefore = id;
    if (!first) this.emit("selection-change", { keys }, { cancelable: false });
  }

  #driftAnnounce(): void {
    const entries = this.#drift.value;
    const key = this.#driftKey(entries);
    if (!entries.length) {
      this.#driftAnnounced = "";
      this.#driftDismissed.value = "";
      return;
    }
    if (key === this.#driftAnnounced) return;
    this.#driftAnnounced = key;
    announce(this.#driftText(entries));
  }

  #setView(view: GridView): void {
    const request = ++this.#viewRequest;
    if (this.#editing.peek() && (JSON.stringify(this.#groupedFields(view)) !== JSON.stringify(this.#groupedFields(this.#view.peek())) || JSON.stringify(view.criteria) !== JSON.stringify(this.#view.peek()?.criteria))) {
      void this.#endEdit(true).then((saved) => {
        if (saved && this.isConnected && request === this.#viewRequest) this.#commitView(view);
      });
      return;
    }
    this.#commitView(view);
  }

  #commitView(view: GridView): void {
    this.#intendView(view);
    const beforeGroups = this.#groupedFields(this.#view.peek());
    const afterGroups = this.#groupedFields(view);
    const focused = this.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>(".aster-grid-group-tools") : null;
    if (focused && JSON.stringify(beforeGroups) !== JSON.stringify(afterGroups)) {
      const field = focused.dataset.groupField!;
      this.#groupToolFocus = { field: afterGroups.includes(field) ? field : afterGroups[Math.min(beforeGroups.indexOf(field), afterGroups.length - 1)],
        action: (document.activeElement as HTMLElement)?.dataset.groupAction ?? "remove" };
    }
    const before = this.#view.peek()?.sort;
    this.#view.value = view;
    if (before && JSON.stringify(before) !== JSON.stringify(view.sort)) announce(this.#sortText(view));
  }

  /** Uses a supplied collection, or owns one whose query follows the view. */
  #follow(): void {
    const ctx = this.#ctx.value;
    const set = this.set;
    const binding = this.#external();
    if (!ctx || !set) return;
    if (binding) {
      untracked(() => {
        this.#selected.value = undefined;
        this.#ownedOptions = undefined;
        if (this.#collection === binding) { this.#ownsCollection = false; return; }
        if (this.#ownsCollection && this.#collection) (this.#collectionCtx ?? ctx).release(this.#collection);
        this.#ownsCollection = false;
        this.#collection = binding;
        this.#collectionCtx = undefined;
        this.#version.value++;
      });
      return;
    }
    untracked(() => {
      if (!this.#view.peek()) this.view = defaultView(ctx.schema.set(set).type);
    });
    const options = this.#collectionOptions();
    const optionsKey = JSON.stringify(options);
    // A new data context needs a collection of its own, even for the same set and options.
    if (this.#collectionCtx === ctx && this.#collection?.query.set === set && (this.#tree || (this.#ownsCollection && this.#ownedOptions === optionsKey))) return;
    const treeOptions = untracked(() => this.#treeOptions.value);
    if (treeOptions) {
      untracked(() => {
        this.#ownedOptions = undefined;
        this.#tree?.dispose();
        const filters = computed((): Criteria | undefined => {
          return this.#query(set, this.#view.value ?? { columns: [], sort: [], filters: {}, frozen: 0 }).filter;
        });
        this.#tree = new Tree(ctx, {
          set,
          ...treeOptions,
          base: computed(() => this.#base.value),
          filter: filters,
          orderBy: computed(() => viewQuery(set, this.#view.value ?? { columns: [], sort: [], filters: {}, frozen: 0 }, undefined, this.#sortPaths.value, this.#capabilities()).orderBy ?? []),
          // Related columns are read through the same select as a flat grid's, so each level loads them.
          select: computed(() => this.#query(set, this.#view.value ?? { columns: [], sort: [], filters: {}, frozen: 0 }).select),
        });
        this.#collection = this.#tree.level(undefined);
        this.#collectionCtx = ctx;
        this.#autoOpen(this.#tree, treeOptions.autoOpen ?? 0);
        this.#version.value++;
      });
      this.onDisconnect(() => {
        this.#tree?.dispose();
        this.#tree = undefined;
        this.#collection = undefined;
      });
      return;
    }
    const query = computed(() => this.#query(set, this.#view.value ?? { columns: [], sort: [], filters: {}, frozen: 0 }, this.#base.value, this.#sortPaths.value));
    untracked(() => {
      if (this.#ownsCollection && this.#collection) (this.#collectionCtx ?? ctx).release(this.#collection);
      this.#collection = ctx.collection(query, options);
      this.#collectionCtx = ctx;
      this.#ownsCollection = true;
      this.#ownedOptions = optionsKey;
      this.#version.value++;
    });
  }

  /** The owned collection's data options, so a change recreates it. */
  #ownedOptions: string | undefined;
  /** The context the owned collection or tree belongs to, so a new context recreates it. */
  #collectionCtx: DataContext | undefined;

  /** A new query (filter, sort, grouping, base) starts at the top, with its first row active. */
  #toTop(): void {
    const view = this.#view.value;
    // Before the view arrives there's no query to compare with.
    if (!view) return;
    const key = JSON.stringify([view.filters, view.criteria, view.sort, view.groupBy, this.#base.value, this.#external()?.query, this.#capabilitiesVersion.value]);
    untracked(() => {
      if (this.#lastQuery !== undefined && this.#lastQuery !== key) {
        this.#page.value = 0;
        // The rows on screen stay where they are until the new ones replace them.
        this.#toTopPending = true;
        this.#top.value = 0;
        this.#reveal = undefined;
        // A sort or filter made from the header or filter row keeps the active cell there.
        const { row, col } = this.#active.peek();
        this.#active.value = { row: row < 0 ? row : 0, col };
      }
      this.#lastQuery = key;
    });
  }

  #lastQuery: string | undefined;

  /** Remembers the rows being shown, to hold while the next query loads. */
  #hold<T>(collection: unknown, top: number, bottom: number, countText: string | undefined, rowCount: number, rows: T): T {
    this.#held = collection ? { collection, top, bottom, countText, rowCount, rows } : undefined;
    return rows;
  }

  /** A view that changes what the rows are, or their order, is a deliberate change to them. */
  #intendView(view: GridView | undefined): void {
    const rows = (v: GridView | undefined) => JSON.stringify([v?.sort, v?.groupBy, v?.filters, v?.criteria]);
    if (this.#view.peek() && rows(view) !== rows(this.#view.peek())) this.#intend(true);
  }

  /** Records where the rows are now, for the change about to be made; see `#intent`. */
  #intend(query: boolean, group?: { readonly id: string; readonly rows: number }): void {
    this.#drop();
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (!scroll || (this.#tree && query) || motionAt(this, "reorder") === "off") return;
    const table = scroll.querySelector<HTMLElement>(".aster-grid-table")!;
    const first = measureKeys(table, scroll.getBoundingClientRect(), ROW_MARGIN);
    // A sort or grouping that replaces the rows crossfades from a picture of them.
    const still = query ? stillRows(table) : undefined;
    this.#intent = { first, query, still, group, timer: setTimeout(() => this.#drop(), DELIBERATE_LIMIT_MS) };
  }

  #drop(): void {
    clearTimeout(this.#intent?.timer);
    this.#intent = undefined;
  }

  /** Plays the change `#intent` recorded, once the rows it produced are on screen. */
  #playIntent(scroll: HTMLElement, added: readonly HTMLElement[]): void {
    const intent = this.#intent;
    if (!intent) {
      if (added.length && this.#revealing && motionAt(this, "reorder") === "on") fadeIn(this, added);
      return;
    }
    if (intent.query && (this.#holding || this.#rootState()?.status.peek() === "loading")) return;
    // A group or node whose rows load before they take any room plays when they arrive.
    if (intent.group && (this.#grouping ?? this.#tree)?.rows.peek().length === intent.group.rows) return;
    this.#drop();
    // A few nearby rows slide; a wholesale sort or regrouping, whose paths would cross, crossfades.
    playKeys(this, scroll.querySelector(".aster-grid-table")!, intent.first, scroll.getBoundingClientRect(), ROW_MARGIN, { crossing: CROSSING, still: intent.still });
  }

  /**
   * Loads the pages the viewport shows, once scrolling pauses: of the
   * collection, or of each expanded group in view.
   */
  #load(): void {
    const collection = this.#collection;
    this.#version.value;
    if (!collection || this.#deferred()) return;
    const layout = this.#layout();
    this.#heights.setKeys(layout.keys);
    const { start, end } = this.#heights.window(this.#top.value, this.#viewport.value, OVERSCAN);
    const wanted = new Map<Collection, { from: number; to: number }>();
    if (this.#pagedMode()) {
      const first = layout.first ?? 0;
      const size = Math.max(1, this.#pageSize.peek());
      wanted.set(collection, { from: first, to: Math.max(first + 1, layout.total === undefined ? first + size : Math.min(layout.total, first + size)) });
    } else if (!this.#groupedFields().length && !this.#tree) wanted.set(collection, { from: start, to: Math.max(end, 1) });
    else {
      // A tree's top level loads before it has lines to look at.
      if (this.#tree && collection.count.value === undefined) wanted.set(collection, { from: 0, to: 1 });
      for (let i = start; i < end; i++) {
        const item = layout.at(i);
        if (item.kind !== "row" || !item.collection) continue;
        const range = wanted.get(item.collection) ?? { from: item.local, to: item.local + 1 };
        wanted.set(item.collection, { from: Math.min(range.from, item.local), to: Math.max(range.to, item.local + 1) });
      }
    }
    // One load at a time, always for the latest position: while one is in
    // flight, the newest wanted range waits and the ones scrolled past drop.
    const pending = this.#pendingFocus.value;
    const retain = [this.#active.peek().row, ...(pending === undefined ? [] : [pending])];
    const run = () => {
      // A missing collection needs an explicit retry or a new query.
      const pages = [...wanted].filter(([c]) => {
        const error = c.error.peek();
        return c.count.peek() !== undefined || !(error instanceof ODataError && error.status === 404);
      });
      if (!pages.length) return;
      this.#loadingRows = true;
      void Promise.all(pages.map(([c, r]) => c.view(r.from, r.to, c === this.#external() ? retain : []).catch(() => {}))).finally(() => {
        this.#loadingRows = false;
        const next = this.#nextLoad;
        this.#nextLoad = undefined;
        next?.();
      });
    };
    if (this.#loadingRows) this.#nextLoad = run;
    else run();
  }

  #loadingRows = false;
  #nextLoad: (() => void) | undefined;

  /** The grid's lines: the collection's keys, or groups with the rows of those expanded. */
  #layout(): Layout {
    const collection = this.#collection!;
    const view = this.#view.value;
    const tree = this.#tree;
    if (tree) {
      const nodes = tree.rows.value;
      const keys = nodes.map((n) => n.key);
      return {
        keys,
        total: collection.count.value,
        ...atLeast(collection),
        groups: undefined,
        at: (i) => {
          const n = nodes[i]!;
          return { kind: "row", key: n.key, collection: n.collection, local: n.index, node: n };
        },
      };
    }
    if (this.#pagedMode()) {
      const keys = collection.keys.value;
      const total = collection.count.value;
      const size = Math.max(1, this.#pageSize.value);
      const pages = total === undefined ? undefined : Math.max(1, Math.ceil(total / size));
      const page = pages === undefined ? Math.max(0, this.#page.value) : Math.min(Math.max(0, this.#page.value), pages - 1);
      const first = page * size;
      const end = total === undefined ? Math.min(keys.length, first + size) : Math.min(total, first + size);
      const slice = keys.slice(first, end);
      return {
        keys: slice,
        total,
        ...atLeast(collection),
        groups: undefined,
        first,
        at: (i) => ({ kind: "row", key: slice[i], collection, local: first + i }),
      };
    }
    if (!this.#groupedFields(view).length) {
      const keys = collection.keys.value;
      const total = collection.count.value;
      return { keys, total, ...atLeast(collection), groups: undefined, at: (i) => ({ kind: "row", key: keys[i], collection, local: i }) };
    }
    const grouping = this.#grouping;
    const rows = grouping?.rows.value ?? [];
    const keys = rows.map((row) => row.kind === "group" ? row.id : row.key);
    return { keys, total: grouping?.total.value, groups: grouping?.root.rows.value?.length, at: (i) => rows[i]! };
  }

  #groupRow(item: GroupingHeader, index: number, rowIndex: number, columns: number, _view: GridView, active: boolean): View {
    const field = this.#collection!.type.field(item.field);
    const label = this.#groupLabel(item.field, field, item.group.value);
    const fields = this.#groupedFields(this.#view.value);
    const path = item.path.map((value, i) => String(this.#groupLabel(fields[i]!, this.#collection!.type.field(fields[i]!), value))).join(" / ");
    return html`<div class="aster-grid-row aster-grid-group" role="row" aria-rowindex=${rowIndex} data-index=${index}
      data-key=${item.id} aria-level=${item.level} aria-posinset=${item.position} aria-setsize=${item.siblings}
      aria-expanded=${item.expanded ? "true" : "false"} aria-busy=${item.loading ? "true" : "false"} ${styles({ "--level": item.level - 1 })}>
      <div class="aster-grid-cell" role="gridcell" id=${`${this.#id}-${index}-0`} aria-colindex="1" aria-colspan=${columns}
        ?data-active=${active} @click=${(e: MouseEvent) => { if (!(e.target as Element).closest("button")) this.#toggleGroup(item.id); }}>
        <svg viewBox="0 0 10 10" aria-hidden="true" data-mirror><path d="M3.5 2 6.5 5l-3 3"/></svg>
        <span class="aster-sr-only">${this.#title(item.field)}: </span>
        <span class="aster-grid-group-label">${label}</span>
        <span class="aster-grid-group-count">${new Intl.NumberFormat(this.#regional()?.locale ?? "en-GB").format(item.group.count)}</span>
        ${item.totalsAvailable ? this.#summaries.value.map((summary, i) => summary.method === "count" ? nothing : html`<span class="aster-grid-group-summary">${this.#summaryLabel(summary)}: ${this.#summaryValue(summary, item.group.totals[`s${i}`] ?? null)}</span>`) : nothing}
        ${item.loading ? html`<span class="aster-grid-group-loading" role="status">${this.#text("loading")}</span>` : nothing}
        ${item.error !== undefined ? html`<span class="aster-error" role="status">${this.#text("groupLoadFailed")}</span>
          <button type="button" class="aster-grid-tool" aria-label=${this.#text("retryGroup", { group: path })} @click=${() => { this.#activate(index, 0); this.focus({ preventScroll: true }); void this.#grouping?.retry(item.id).catch(() => {}); }}>${this.#text("retry")}</button>` : nothing}
      </div>
    </div>`;
  }

  #aggregates(summaries: readonly GridSummary[]): Aggregate[] {
    return summaries.flatMap((s, i) => s.method === "count" ? [] : [{ field: s.field, method: s.method, as: `s${i}` }]);
  }

  #summarize(): void {
    this.#version.value;
    const ctx = this.#ctx.value;
    const collection = this.#collection;
    const config = this.#summaries.value;
    untracked(() => {
      if (this.#summaryConfig !== undefined && this.#summaryCollection === collection && this.#summaryConfig === config && this.#summaryContext === ctx) return;
      this.#summary?.dispose();
      this.#summary = undefined;
      this.#summaryCollection = collection;
      this.#summaryConfig = config;
      this.#summaryContext = ctx;
      if (ctx && collection && config.length) {
        this.#summary = ctx.summary(computed(() => collection.query), this.#aggregates(config));
      }
      this.#version.value++;
    });
  }

  #summaryLabel(summary: GridSummary): string {
    if (summary.label) return summary.label;
    if (summary.method === "count") return this.#text("summaryRows");
    const title = this.#title(summary.field);
    switch (summary.method) {
      case "sum":
        return this.#text("summarySum", { field: title });
      case "min":
        return this.#text("summaryMinimum", { field: title });
      case "max":
        return this.#text("summaryMaximum", { field: title });
      case "average":
        return this.#text("summaryAverage", { field: title });
      case "countdistinct":
        return this.#text("summaryDistinct", { field: title });
      default:
        return title;
    }
  }

  #summaryValue(summary: GridSummary, value: Value): View | string {
    if (value === null) return "—";
    if (summary.method === "count" || summary.method === "countdistinct") return new Intl.NumberFormat(this.#regional()?.locale ?? "en-GB").format(Number(value));
    const field = this.#collection?.type.field(summary.field);
    const format = this.#presentation.value.columns?.[summary.field]?.format;
    const regional = this.#regional();
    return format || regional ? cellText(field, value, format, regional, messagesOf(this)) : formatValue(field, value);
  }

  #summaryView(): View {
    const summary = this.#summary;
    if (!summary) return nothing;
    const values = summary.values.value;
    const status = summary.status.value;
    return html`<section class="aster-grid-summary" aria-label=${this.#text("summaryAria", { label: this.#label.value })} aria-busy=${status === "loading" ? "true" : "false"}>
      <aster-progress-status class="aster-grid-summary-status" .busy=${status === "loading"}
        .error=${status === "error" ? this.#text("summaryLoadFailed") : undefined} .progressPolicy=${this.#progressPolicy.value}
        .pendingText=${this.#text("summaryLoading")} .completeText=${this.#text("summariesUpdated")}></aster-progress-status>
      ${status === "error" ? html`<button type="button" class="aster-grid-tool" @click=${() => { this.focus({ preventScroll: true }); void summary.refresh(); }}>${this.#text("retrySummaries")}</button>` : nothing}
      ${values ? html`<dl>${this.#summaries.value.map((s, i) => html`<div><dt>${this.#summaryLabel(s)}</dt><dd>${this.#summaryValue(s, values[s.method === "count" ? "count" : `s${i}`] ?? null)}</dd></div>`)}</dl>` : nothing}
    </section>`;
  }

  #groupLabel(name: string, field: Field | undefined, value: Value): View | string {
    const column = this.#presentation.value.columns?.[name];
    const mapped = mappedValue(column, value);
    if (mapped) return mapped.label;
    if (value === null) return GRID_TEXT.text(this, "none");
    const lookup = this.#lookups.value[name];
    if (lookup) return String(this.#ctx.peek()!.lookup(lookup.set, keyText([value])).value?.[lookup.display] ?? "…");
    const regional = this.#regional();
    if (column?.format) return cellText(field, value, column.format, regional, messagesOf(this));
    if (field?.type === "Edm.Boolean") return GRID_TEXT.text(this, value ? "yes" : "no");
    if (field?.type === "Edm.Date" && typeof value === "string") return formatDate(value, "medium", regional);
    if (field?.type === "Edm.DateTimeOffset" && typeof value === "string") return absoluteTime(value, undefined, { formats: regional });
    return regional ? cellText(field, value, undefined, regional) : formatValue(field, value);
  }

  async #toggleGroup(id: string): Promise<void> {
    const grouping = this.#grouping;
    if (!grouping) return;
    const editing = this.#editing.peek();
    if (editing && grouping.open.peek().has(id)) {
      const rows = grouping.rows.peek();
      const parent = rows.find((r): r is GroupingHeader => r.kind === "group" && r.id === id);
      const record = rows.find((r) => r.kind === "row" && r.key === editing.key);
      const leaf = record && rows.find((r): r is GroupingHeader => r.kind === "group" && r.id === record.parent);
      if (parent && leaf && JSON.stringify(leaf.path.slice(0, parent.path.length)) === JSON.stringify(parent.path)) {
        if (!(await this.#endEdit(true)) || !this.isConnected || this.#grouping !== grouping) return;
      }
    }
    const rows = grouping.rows.peek();
    const index = rows.findIndex((r) => r.kind === "group" && r.id === id);
    if (index < 0) return;
    // Collapse can remove the active descendant. Keep its parent header active.
    const active = rows[this.#active.peek().row];
    if (grouping.open.peek().has(id) && active && active !== rows[index]) {
      const parent = active.kind === "group" ? active.path : rows.find((r): r is GroupingHeader => r.kind === "group" && r.id === active.parent)?.path;
      const target = (rows[index] as GroupingHeader).path;
      if (parent && JSON.stringify(parent.slice(0, target.length)) === JSON.stringify(target)) this.#activate(index, 0);
    }
    this.#toggleOpen(grouping, id);
  }

  /**
   * Starts revealing group `id` as it opens, or ends the reveal when it
   * runs out, its group closes or another opens. For 400 ms, with or without
   * motion, the group shows no placeholders: rows that arrive by then fill
   * blank space instead of replacing a flash of placeholders.
   */
  /** Opens or closes group or tree node `id`, recording the rows to slide and starting or ending its reveal. */
  #toggleOpen(rows: Tree | Grouping, id: string): void {
    this.#intend(false, { id, rows: rows.rows.peek().length });
    if (!rows.open.peek().has(id)) this.#revealGroup(id);
    else if (this.#revealing?.[0] === id) this.#revealGroup();
    void rows.toggle(id).catch(() => {});
  }

  #revealGroup(id?: string): void {
    clearTimeout(this.#revealing?.[1]);
    this.#revealing = id ? [id, setTimeout(() => this.#revealGroup(), DELIBERATE_LIMIT_MS)] : undefined;
    this.querySelector(".aster-grid-scroll")?.toggleAttribute("data-revealing", !!id);
  }

  #reorderGroup(field: string, step: -1 | 1): void {
    const view = this.#view.peek();
    if (!view) return;
    const stored = [...groupFields(view)];
    const effective = this.#groupedFields(view);
    const neighbour = effective[effective.indexOf(field) + step];
    if (neighbour === undefined) return;
    const a = stored.indexOf(field);
    const b = stored.indexOf(neighbour);
    if (a < 0 || b < 0) return;
    [stored[a], stored[b]] = [stored[b]!, stored[a]!];
    this.#setView(setGroup(view, stored));
  }

  #groupSummaryConfig: readonly GridSummary[] | undefined;
  #groupFieldsKey = "";
  #groupContext: DataContext | undefined;

  /** Grouping order creates the model; query signals update its open branches. */
  #group(): void {
    const ctx = this.#ctx.value;
    const set = this.set;
    const fields = this.#groupedFields(this.#view.value);
    const key = JSON.stringify([set, fields]);
    const summaries = this.#summaries.value;
    untracked(() => {
      if (this.#grouping && this.#groupContext === ctx && this.#groupFieldsKey === key) {
        if (this.#groupSummaryConfig !== summaries) {
          this.#groupSummaryConfig = summaries;
          this.#grouping.setAggregates(this.#aggregates(summaries));
        }
        return;
      }
      this.#grouping?.dispose();
      this.#grouping = undefined;
      this.#groupContext = ctx;
      this.#groupFieldsKey = key;
      this.#groupSummaryConfig = summaries;
      if (ctx && set && fields.length) {
        const query = computed(() => this.#query(set, this.#view.value ?? { columns: [], sort: [], filters: {}, frozen: 0 }, this.#base.value, this.#sortPaths.value));
        const autoOpen = feature(this.#features.peek(), "group")?.autoOpen ?? 0;
        this.#grouping = ctx.grouping(query, fields, this.#aggregates(summaries), { pageSize: 100, keepPages: 4, autoOpen });
      }
      this.#version.value++;
    });
  }

  #scrolled(scroll: HTMLElement): void {
    this.#top.value = scroll.scrollTop;
  }

  /** The scroll box resized: the viewport follows, and a new width re-measures the rows. Returns whether it did. */
  #boxResized(scroll: HTMLElement): boolean {
    // Retained views have no geometry while an ancestor is hidden.
    if (scroll.clientWidth === 0 || scroll.clientHeight === 0) return false;
    this.#viewport.value = scroll.clientHeight;
    if (scroll.clientWidth === this.#scrollWidth) return false;
    this.#scrollWidth = scroll.clientWidth;
    const rows = [...this.querySelectorAll<HTMLElement>(".aster-grid-row[data-key]")];
    this.#measured(rows.map((r) => [r, r.getBoundingClientRect().height]));
    return true;
  }

  /** Records rows' heights; when any changed, re-renders with the row at the viewport's top held in place. */
  #measured(sizes: readonly (readonly [HTMLElement, number])[]): void {
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    if (!scroll) return;
    const index = this.#heights.indexAt(scroll.scrollTop);
    const delta = scroll.scrollTop - this.#heights.offset(index);
    let changed = false;
    for (const [row, height] of sizes) {
      const key = row.dataset.key;
      if (!key || !row.isConnected || height <= 0) continue;
      if (this.#heights.measure(key, Math.round(height * 100) / 100)) changed = true;
    }
    if (!changed) return;
    this.#anchor = { index, delta };
    this.#version.value++;
  }

  #frozenOffsets(columns: readonly GridColumn[], frozen: number, base = 0): number[] {
    const out: number[] = [];
    let left = base;
    for (let i = 0; i < Math.min(frozen, columns.length); i++) {
      out.push(left);
      left += columns[i]!.width ?? 0;
    }
    return out;
  }

  /** A column's rendered width, for fixing it when it's frozen or nudged. */
  #measuredWidth(field: string): number {
    const header = this.querySelector<HTMLElement>(`.aster-grid-header[data-field="${CSS.escape(field)}"]`);
    return Math.round(header?.getBoundingClientRect().width ?? naturalWidth(this.#collection?.type.field(field)));
  }

  /**
   * A column sorts by its own values. A foreign key shows a related record's
   * field, and sorting it by the key would look sorted but isn't, so it
   * doesn't sort until the server can order by the related field.
   */
  #sortable(field: string): boolean {
    return this.#sortRefusal(field) === undefined;
  }

  /**
   * Lookup columns sort by the related record's display field, through the
   * navigation whose key is the column (`personId` sorts by `person/name`).
   */
  readonly #sortPaths = computed((): Readonly<Record<string, string>> => {
    const ctx = this.#ctx.value;
    const type = ctx && this.set ? ctx.schema.set(this.set).type : undefined;
    if (!type) return {};
    const paths: Record<string, string> = {};
    for (const [field, lookup] of Object.entries(this.#lookups.value)) {
      const nav = type.navigations.find((n) => !n.collection && n.keys.length === 1 && n.keys[0]![0] === field);
      if (nav) paths[field] = `${nav.name}/${lookup.display}`;
    }
    for (const column of this.#view.value?.columns ?? []) if (column.sortField) paths[column.field] = column.sortField;
    return paths;
  });

  #sort(field: string, add: boolean): void {
    if (this.#dragged) return;
    const refusal = this.#sortRefusal(field);
    if (refusal) {
      this.#refused.value = refusal;
      announce(refusal);
      return;
    }
    this.#refused.value = undefined;
    const view = this.#view.peek();
    if (view) this.#setView(sortBy(view, field, add && this.#multiSort()));
  }

  /** Drag the right edge of a header; JS writes only the column's width. */
  #resize(e: PointerEvent, field: string): void {
    if (e.button !== 0 || this.#resizeRefusal(field)) return;
    e.preventDefault();
    e.stopPropagation();
    const handle = e.currentTarget as HTMLElement;
    handle.setPointerCapture(e.pointerId);
    const from = e.clientX;
    const width = this.#measuredWidth(field);
    const move = (m: PointerEvent) => this.#setView(setWidth(this.#view.peek()!, field, width + (m.clientX - from) * inlineSign(handle)));
    const up = () => handle.removeEventListener("pointermove", move);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up, { once: true });
    handle.addEventListener("pointercancel", up, { once: true });
  }

  #dragged = false;

  /** The whole header sorts and drags, except where its own controls take the press. */
  #ownsPress(e: Event): boolean {
    return !!(e.target as Element).closest(".aster-grid-header-menu, .aster-grid-resize");
  }

  /** Drag a header sideways to move its column; a press without moving sorts. */
  #dragColumn(e: PointerEvent, field: string): void {
    if (e.button !== 0) return;
    const refusal = this.#moveRefusal(field);
    if (refusal) {
      this.#refused.value = refusal;
      announce(refusal);
      return;
    }
    const button = e.currentTarget as HTMLElement;
    const from = e.clientX;
    this.#dragged = false;
    button.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      if (!this.#dragged && Math.abs(m.clientX - from) < 6) return;
      this.#dragged = true;
      this.toggleAttribute("data-dragging", true);
    };
    const up = (u: PointerEvent) => {
      button.removeEventListener("pointermove", move);
      this.toggleAttribute("data-dragging", false);
      if (!this.#dragged) return;
      const headers = [...this.querySelectorAll<HTMLElement>(".aster-grid-header")];
      const target = headers.find((h) => {
        const r = h.getBoundingClientRect();
        return u.clientX >= r.left && u.clientX < r.right;
      });
      const view = this.#view.peek()!;
      if (target?.dataset.field && target.dataset.field !== field) {
        this.#setView(moveColumn(view, field, view.columns.findIndex((c) => c.field === target.dataset.field)));
      }
      // The click that follows the drag isn't a sort.
      setTimeout(() => (this.#dragged = false));
    };
    button.addEventListener("pointermove", move);
    button.addEventListener("pointerup", up, { once: true });
    button.addEventListener("pointercancel", up, { once: true });
  }

  #treeMoveCapabilities(): { grip: boolean; reorder: boolean; reparent: boolean } {
    const options = this.#treeOptions.value;
    const grip = !!this.#tree && !!options?.draggable && this.#policy.value.editable !== false
      && (options.reparent !== false || options.reorder !== undefined);
    return {
      grip,
      reorder: grip && options?.reorder !== undefined,
      reparent: grip && options?.reparent !== false && (options?.saveReparent !== undefined || this.#editEnabled()),
    };
  }

  #treeMoveTitle(tree: Tree, key: KeyText): string {
    const record = this.#ctx.peek()?.store.get(tree.options.set, key);
    const field = tree.type.titleField ?? this.#visibleColumns(this.#view.peek()!)[0]?.field;
    return field && !record?.hidden?.has(field) ? String(record?.entity[field] ?? key) : this.#text("rowMenu");
  }

  #treeGrip(node: TreeRow, active: boolean, disabled: boolean): View {
    const label = this.#text("treeMoveRow", { title: this.#treeMoveTitle(this.#tree!, node.key!) });
    return html`<button type="button" class="aster-grid-tree-handle" aria-label=${label} title=${label} aria-haspopup="menu"
      tabindex=${active ? "0" : "-1"} ?disabled=${disabled || this.#movingTree.value}
      @click=${(e: MouseEvent) => {
        e.stopPropagation();
        if (e.detail === 0 || e.timeStamp - this.#treeDragEnd > 400) this.#openTreeMoveMenu(node, e.currentTarget as HTMLElement);
      }}>${actionIcons.grip}</button>`;
  }

  #reparentMove(tree: Tree, key: KeyText, toParent: KeyText | undefined): GridTreeReparent {
    return { kind: "reparent", key, fromParent: treeParent(tree, key), toParent };
  }

  #treeMoveRefusal(tree: Tree, move: GridTreeMove, ancestryChecked = false): string | undefined {
    const capabilities = this.#treeMoveCapabilities();
    if ((!capabilities.reorder && !capabilities.reparent) || this.#editing.peek()?.key === move.key || !tree.entity(move.key)) return this.#text("treeMoveUnavailable");
    if (!ancestryChecked && this.#movingTree.peek()) return this.#text("treeMoveBusy");
    const options = this.#treeOptions.peek()!;
    if (move.kind === "reparent") {
      if (!capabilities.reparent) return this.#text("treeReparentRefused");
      if (move.toParent === move.fromParent) return this.#text("treeSameParent");
      if (!ancestryChecked && treePathIncludes(tree, move.toParent, move.key)) return this.#text("treeCycleRefused");
      if (move.toParent !== undefined) {
        if (!tree.entity(move.toParent)) return this.#text("treeMoveUnavailable");
        if (options.dropOnLeaves === false && tree.hasChildren(move.toParent, treeParent(tree, move.toParent)) === false) {
          return this.#text("treeLeafRefused");
        }
      }
    } else if (!capabilities.reorder || move.anchor === move.key || !tree.entity(move.anchor) ||
        treeParent(tree, move.key) !== move.parent || treeParent(tree, move.anchor) !== move.parent) {
      return this.#text("treeReorderRefused");
    }
    try {
      return options.canMove?.(move, tree);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }

  #openTreeMoveMenu(node: TreeRow, opener: HTMLElement): void {
    const tree = this.#tree!;
    const key = node.key!;
    const title = this.#treeMoveTitle(tree, key);
    const capabilities = this.#treeMoveCapabilities();
    const items: MenuItem[] = [];
    const topLevel = this.#reparentMove(tree, key, undefined);
    if (capabilities.reparent && topLevel.fromParent !== undefined) {
      const reason = this.#treeMoveRefusal(tree, topLevel);
      items.push({
        label: this.#text("treeMoveToTop"),
        ...(reason !== undefined ? { disabled: reason } : {}),
        run: () => void this.#applyTreeMove(tree, topLevel),
      });
    }
    if (capabilities.reparent) items.push({
      label: this.#text("treeMoveTo"),
      run: () => {
        this.#treeMoveError.value = undefined;
        this.#treeDestination.value = { key, title };
        requestAnimationFrame(() => this.querySelector<Dialog>(".aster-grid-move-dialog")?.show(opener,
          () => this.querySelector<HTMLElement>(".aster-grid-move-dialog .aster-drill-heading")));
      },
    });
    if (capabilities.reorder) {
      const keys = node.collection.keys.peek();
      for (const position of ["before", "after"] as const) {
        const anchor = keys[node.index + (position === "before" ? -1 : 1)];
        const move: GridTreeReorder | undefined = anchor === undefined ? undefined : { kind: "reorder", key, parent: node.parent, anchor, position };
        const reason = move ? this.#treeMoveRefusal(tree, move) : this.#text("treeNoSibling");
        items.push({
          label: this.#text(position === "before" ? "treeMoveUp" : "treeMoveDown"),
          ...(reason !== undefined ? { disabled: reason } : {}),
          run: () => { if (move) void this.#applyTreeMove(tree, move); },
        });
      }
    }
    this.querySelector<Menu>(".aster-grid-move-menu")?.openFrom(opener, items, this.#text("treeMoveRow", { title }));
  }

  #treeMoveDialog(): View {
    const asking = this.#treeDestination.value;
    const tree = this.#tree;
    if (!tree || !asking) return nothing;
    const busy = this.#movingTree.value;
    const notice = this.#treeMoveError.value;
    const topLevel = this.#reparentMove(tree, asking.key, undefined);
    const dialog = () => this.querySelector<Dialog>(".aster-grid-move-dialog");
    const choose = async (move: GridTreeReparent) => {
      if (await this.#applyTreeMove(tree, move)) dialog()?.close();
    };
    return html`<aster-dialog class="aster-grid-move-dialog" .title=${this.#text("treeMoveRow", { title: asking.title })}
      .dismissOnEscape=${!busy} .dismissOnBackdrop=${!busy}
      @close=${() => { this.#treeDestination.value = undefined; }}
      .content=${html`<aster-tree-navigator .tree=${tree} .label=${this.#text("treeTopLevel")} .chooseLabel=${this.#text("treeMoveUnder")}
        .choosable=${(entity: Entity) => this.#treeMoveRefusal(tree, this.#reparentMove(tree, asking.key, keyText([entity[tree.key]!])))}
        @choose=${(e: CustomEvent<KeyText>) => void choose(this.#reparentMove(tree, asking.key, e.detail))}
        @cancel=${() => { if (!busy) dialog()?.close(); }}></aster-tree-navigator>
        ${notice ? html`<p class="aster-error" role="alert">${notice}</p>` : nothing}`}
      .footer=${html`<aster-button .label=${this.#text("expansionCancel")} .disabled=${busy} @click=${() => dialog()?.close()}></aster-button>
        <aster-button .label=${this.#text("treeMoveToTop")} .reason=${this.#treeMoveRefusal(tree, topLevel)}
          @click=${() => void choose(topLevel)}></aster-button>`}></aster-dialog>`;
  }

  #treeDropTarget(tree: Tree, key: KeyText, x: number, y: number): TreeDropTarget | undefined {
    const under = document.elementFromPoint(x, y);
    if (under?.closest("aster-grid") !== this) return undefined;
    const capabilities = this.#treeMoveCapabilities();
    const head = under.closest<HTMLElement>(".aster-grid-root-drop");
    if (head) return capabilities.reparent ? { el: head, move: this.#reparentMove(tree, key, undefined) } : undefined;
    const into = under.closest<HTMLElement>(".aster-grid-row[data-key]");
    const anchor = into?.dataset.key;
    if (!into || !anchor) return undefined;
    const parent = treeParent(tree, key);
    if (capabilities.reorder && treeParent(tree, anchor) === parent) {
      const rect = into.getBoundingClientRect();
      const part = (y - rect.top) / rect.height;
      if (!capabilities.reparent || part < 0.25 || part > 0.75) {
        return { el: into, move: { kind: "reorder", key, parent, anchor, position: part < 0.5 ? "before" : "after" } };
      }
    }
    return capabilities.reparent ? { el: into, move: this.#reparentMove(tree, key, anchor) } : undefined;
  }

  #treeDropLabel(tree: Tree, move: GridTreeMove): string {
    if (move.kind === "reorder") {
      return this.#text(move.position === "before" ? "treeDropBefore" : "treeDropAfter", { title: this.#treeMoveTitle(tree, move.anchor) });
    }
    return move.toParent === undefined ? this.#text("treeMoveToTop")
      : this.#text("treeDropUnder", { title: this.#treeMoveTitle(tree, move.toParent) });
  }

  #treeMoveProblem(message: string, variant: "warning" | "error", inDialog = true): void {
    if (inDialog && this.#treeDestination.peek()) {
      this.#treeMoveError.value = message;
      return;
    }
    let toaster = this.ownerDocument.querySelector<Toaster>("aster-toaster:not(.aster-grid-move-toaster)")
      ?? this.querySelector<Toaster>(":scope > .aster-grid-move-toaster");
    if (!toaster) {
      toaster = this.ownerDocument.createElement("aster-toaster") as Toaster;
      toaster.className = "aster-grid-move-toaster";
      this.append(toaster);
    }
    toaster.show(message, { variant, id: `${this.#id}-tree-move` });
  }

  #dragRow(e: PointerEvent): void {
    const tree = this.#tree;
    const target = e.target as Element;
    const capabilities = this.#treeMoveCapabilities();
    if (!tree || (!capabilities.reorder && !capabilities.reparent) || this.#movingTree.peek() || e.button !== 0 || target.closest("aster-grid") !== this) return;
    if (target.closest("button:not(.aster-grid-tree-handle), input, textarea, select, a, [data-editing], .aster-grid-expansion, .aster-grid-controls")) return;
    const row = target.closest<HTMLElement>(".aster-grid-row[data-key]:not(.aster-grid-head)");
    const key = row?.dataset.key;
    if (!row || !key || !tree.entity(key)) return;
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll")!;
    const handle = target.closest<HTMLElement>(".aster-grid-tree-handle");
    const outdentParents = handle && capabilities.reparent ? treeOutdentParents(tree, key) : [];
    const touch = holds(e);
    const title = this.#treeMoveTitle(tree, key);
    let label: HTMLElement | undefined;
    let preview: DragPreview | undefined;
    let guide: HTMLElement | undefined;
    let indent = 0;
    let over: TreeDropTarget | undefined;
    const clearDrop = () => {
      over?.el.removeAttribute("data-drop");
      over?.el.removeAttribute("data-drop-position");
    };
    pressDrag(e, { distance: 6, escape: true, capture: scroll, scroller: () => scroll, inset: () => this.querySelector<HTMLElement>(".aster-grid-headgroup")?.offsetHeight ?? 0 }, {
      lift: () => {
        preview = dragPreview(row, row.parentElement!, e.clientY, touch);
        label = document.createElement("div");
        label.className = "aster-grid-drag";
        label.textContent = title;
        preview.frame.append(label);
        if (handle && outdentParents.length) {
          guide = document.createElement("span");
          guide.className = "aster-grid-level-guide";
          guide.setAttribute("aria-hidden", "true");
          handle.append(guide);
          indent = guide.getBoundingClientRect().width;
        }
        this.toggleAttribute("data-dragging", true);
        this.#lifted.value = key;
        const canDropAtTop = capabilities.reparent && treeParent(tree, key) !== undefined;
        this.toggleAttribute("data-top-level-drop", canDropAtTop);
        announce(this.#text(!capabilities.reorder
          ? (canDropAtTop ? "dragPickedUp" : "treePickedUpUnder")
          : !capabilities.reparent ? "treePickedUpReorder" : "treePickedUpBoth", { field: title }));
      },
      move: (x, y) => {
        preview!.move(y);
        clearDrop();
        over = this.#treeDropTarget(tree, key, x, y);
        if (handle && over?.el === row) {
          const steps = indent > 0 ? Math.min(outdentParents.length, Math.floor(((e.clientX - x) * inlineSign(row)) / indent)) : 0;
          if (guide && steps > 0) {
            guide.style.setProperty("--outdent-steps", String(steps));
            over = { el: guide, move: this.#reparentMove(tree, key, outdentParents[steps - 1]) };
          } else {
            over = undefined;
          }
        }
        if (!over || (touch && over.el === row) ||
          (over.move.kind === "reparent" && over.move.toParent === over.move.fromParent)) {
          over = undefined;
          if (label!.textContent !== title) label!.textContent = title;
          preview!.frame.removeAttribute("data-level");
          return;
        }
        const reason = this.#treeMoveRefusal(tree, over.move);
        const description = reason ?? this.#treeDropLabel(tree, over.move);
        if (label!.textContent !== description) label!.textContent = description;
        // The picture takes the indent the row would have where it lands; a refused target keeps its own.
        if (reason === undefined) {
          preview!.frame.style.setProperty("--drop-level", String(treeChildLevel(tree, over.move.kind === "reorder" ? over.move.parent : over.move.toParent)));
          preview!.frame.setAttribute("data-level", "");
        } else {
          preview!.frame.removeAttribute("data-level");
        }
        over.el.setAttribute("data-drop", reason === undefined ? "ok" : "refused");
        if (over.move.kind === "reorder") over.el.setAttribute("data-drop-position", over.move.position);
      },
      end: (drop) => {
        this.toggleAttribute("data-dragging", false);
        this.removeAttribute("data-top-level-drop");
        this.#treeDragEnd = performance.now();
        clearDrop();
        guide?.remove();
        // A dropped row's picture stays where it was let go until the move is saved and shown.
        const done = () => {
          this.#lifted.value = undefined;
          preview!.frame.remove();
        };
        if (drop && over) return void this.#applyTreeMove(tree, over.move).finally(done);
        done();
        announce(this.#text("dragNotMoved", { field: title }));
      },
    });
  }

  async #applyTreeMove(tree: Tree, move: GridTreeMove): Promise<boolean> {
    if (!this.isConnected || tree !== this.#tree) return false;
    if (move.kind === "reparent") {
      move = this.#reparentMove(tree, move.key, move.toParent);
      if (move.toParent === move.fromParent) return false;
    }
    const why = this.#treeMoveRefusal(tree, move);
    if (why !== undefined) {
      this.#treeMoveProblem(why, "warning");
      return false;
    }
    const title = this.#treeMoveTitle(tree, move.key);
    this.#movingTree.value = true;
    this.#treeMoveError.value = undefined;
    let saved = false;
    try {
      if (move.kind === "reorder") {
        await this.#treeOptions.peek()!.reorder!(move);
        saved = true;
        if (this.isConnected && tree === this.#tree) await tree.level(move.parent).refresh();
      } else {
        const saveReparent = this.#treeOptions.peek()?.saveReparent;
        if (saveReparent) {
          const ancestors = move.toParent === undefined ? [] : await tree.ancestors(move.toParent);
          if (!this.isConnected || tree !== this.#tree || this.#treeOptions.peek()?.saveReparent !== saveReparent) return false;
          const refusal = ancestors.includes(move.key) ? this.#text("treeCycleRefused")
            : treeParent(tree, move.key) !== move.fromParent ? this.#text("treeMoveUnavailable")
            : this.#treeMoveRefusal(tree, move, true);
          if (refusal !== undefined) {
            this.#treeMoveProblem(refusal, "warning");
            return false;
          }
          await saveReparent(move);
          saved = true;
          if (!this.isConnected || tree !== this.#tree) return true;
          await this.#ctx.peek()!.reload(tree.options.set, move.key, "external");
          if (!this.isConnected || tree !== this.#tree) return true;
          await tree.refresh();
        } else {
          await tree.move(move.key, move.toParent);
          saved = true;
        }
        if (this.isConnected && tree === this.#tree && move.toParent !== undefined) await tree.expand(move.toParent);
      }
    } catch (err) {
      if (this.isConnected && tree === this.#tree) {
        if (saved) this.#treeMoveProblem(this.#text("treeRefreshAfterMoveFailed"), "warning", false);
        else this.#treeMoveProblem(err instanceof Error ? err.message : String(err), "error");
      }
      if (!saved) return false;
    } finally {
      this.#movingTree.value = false;
    }
    if (this.isConnected && tree === this.#tree) {
      if (move.kind === "reparent") this.emit("moved", { key: move.key, from: move.fromParent, to: move.toParent });
      announce(this.#text("treeMoved", { field: title }));
    }
    return true;
  }

  // ── keyboard and focus ──

  #dblclick(e: MouseEvent): void {
    if ((e.target as Element).closest("button, input, select, textarea, a[href], [contenteditable], [data-editing]")) return;
    const row = (e.target as Element).closest<HTMLElement>('[role="row"][data-index]:not(.aster-grid-group)');
    const pressed = (e.target as Element).closest<HTMLElement>('[role="gridcell"]');
    if (row?.dataset.key && pressed && Number(pressed.dataset.col ?? -1) >= 0) {
      const column = Number(pressed.dataset.col);
      const target = { key: row.dataset.key, field: this.#visibleColumns(this.#view.peek()!)[column]?.field, row: Number(row.dataset.index), column, originalEvent: e };
      if (!this.emit("cell-double-click", target)) return;
    }
    if (row?.dataset.key && !this.emit("row-open", { key: row.dataset.key })) return;
    // With expansion, a double-click opens the row rather than editing it in
    // place, and closes it again unless it has unsaved changes.
    if (this.#expansion.peek() && row?.dataset.key && !(e.target as Element).closest("[data-editing]")) {
      const key = row.dataset.key;
      if (!this.#open.peek().includes(key)) this.expand(key);
      else if (!this.#editors.get(key)?.dirty?.peek()) void this.collapse(key);
      return;
    }
    if (!this.#editEnabled() || (e.target as Element).closest("[data-editing]")) return;
    const cell = (e.target as Element).closest<HTMLElement>('[role="gridcell"]');
    if (row?.dataset.key) this.#startEdit(row.dataset.key, Number(cell?.dataset.col ?? 0));
  }

  /**
   * Starts editing a row: an edit model with the grid's rules in a child
   * scope where the row is published as `row`. Any other row being edited
   * saves first, and stays if it can't.
   */
  async #startEdit(key: KeyText, col: number): Promise<void> {
    if (!this.#editEnabled() || this.#editing.peek()?.key === key) return;
    const columns = this.#visibleColumns(this.#view.peek()!);
    const field = columns[col]?.field;
    const type = this.#collection?.type;
    // Cell mode edits the pressed cell; a cell that isn't editable starts nothing.
    if (this.editMode === "cell" && (!field || !this.#fieldEditable(field) || type?.field(field)?.computed)) return;
    if (!this.emit("edit-start", { key, field }, { cancelable: true })) return;
    if (!(await this.#endEdit(true))) return;
    const ctx = this.#ctx.peek()!;
    const set = this.#collection!.query.set;
    const edit = new EditModel(ctx, set, key);
    const scope = (scopeOf(this) ?? undefined)?.child();
    const withdraw = scope?.publish("row", editPublication(edit));
    const rules = this.#rules.peek();
    if (scope && Object.keys(rules).length) edit.applyRules(scope, `${this.#publish.peek() || "grid"}.row`, rules);
    // The draft's values change signal is the single source for cell-change.
    let before = { ...edit.values.peek() };
    const stopChanges = effect(() => {
      const values = edit.values.value;
      for (const [name, value] of Object.entries(values)) {
        if (JSON.stringify(value) === JSON.stringify(before[name])) continue;
        this.emit("cell-change", { key, field: name, value, previous: before[name] }, { cancelable: false });
      }
      before = { ...values };
    });
    this.#editing.value = { key, field: field ?? "", column: col, edit, stop: () => (stopChanges(), withdraw?.(), edit.dispose()) };
    requestAnimationFrame(() => this.#focusEditor(key, col));
  }

  #focusEditor(key: KeyText, col: number): void {
    const row = this.querySelector<HTMLElement>(`.aster-grid-row[data-key="${CSS.escape(key)}"]`);
    // A user may choose another control before deferred initial focus runs.
    if (row?.contains(document.activeElement)) return;
    const cells = row ? [...row.querySelectorAll<HTMLElement>('[role="gridcell"][data-col]')] : [];
    const target =
      cells.find((cell) => Number(cell.dataset.col) === col)?.querySelector<HTMLElement>("input:not([readonly]), textarea:not([readonly]), [role=combobox]:not([aria-readonly])") ??
      row?.querySelector<HTMLElement>("input:not([readonly]), textarea:not([readonly]), [role=combobox]:not([aria-readonly])");
    target?.focus();
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) target.select();
  }

  /**
   * Ends editing. Saving: a row with errors or a conflict stays in edit and
   * returns false. The grid takes focus back when `refocus`, on the row,
   * wherever the save moved it.
   */
  async #endEdit(save: boolean, refocus = false, only?: { readonly key: KeyText }): Promise<boolean> {
    const editing = this.#editing.peek();
    if (!editing || (only && editing !== only)) return true;
    if (save && editing.edit.dirty.peek()) {
      const changes: Record<string, Value> = {};
      const values = editing.edit.values.peek();
      const baseline = editing.edit.baseline.peek();
      for (const [field, value] of Object.entries(values)) {
        if (JSON.stringify(value) !== JSON.stringify(baseline[field])) changes[field] = value;
      }
      if (!this.emit("edit-save", { key: editing.key, changes }, { cancelable: true })) return false;
      const saving = this.#saving = { key: editing.key, keys: this.#grouping ? undefined : this.#collection?.keys.peek() };
      // A failure that isn't the server's answer (the network, a handler) is reported the same way.
      const saved = await editing.edit.save().catch(() => undefined).finally(() => { if (this.#saving === saving) this.#saving = undefined; });
      if (!saved) {
        const outcome = editing.edit.outcome.peek();
        this.emit("edit-error", {
          key: editing.key,
          error: editing.edit.formError.peek() ?? GRID_TEXT.text(this, "rowNotSaved"),
          errors: editing.edit.errors.peek(),
          ...(outcome ? { outcome } : {}),
        }, { cancelable: false });
        requestAnimationFrame(() => this.querySelector<HTMLElement>(`.aster-grid-row[data-editing] [aria-invalid="true"]`)?.focus());
        return false;
      }
    }
    if (this.#editing.peek() !== editing) return true;
    editing.stop();
    this.#editing.value = undefined;
    if (refocus) {
      this.focus();
      requestAnimationFrame(() => {
        const index = untracked(() => this.#layout()).keys.indexOf(editing.key);
        if (index >= 0) this.#activate(index, this.#active.peek().col);
      });
    }
    return true;
  }

  #editKey(e: KeyboardEvent): void {
    if ((e.target as Element).closest('[aria-expanded="true"]')) return;
    // Shift+Enter is a new line in long text; Enter alone saves the row.
    if (e.key === "Enter" && e.shiftKey && (e.target as Element).matches("textarea")) return;
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void this.#endEdit(true, true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.#editing.peek()?.edit.revert();
      void this.#endEdit(false, true);
    }
  }

  /**
   * WebKit doesn't focus a checkbox, radio or button that's pressed: its
   * mousedown blurs the row's field, which reads as focus leaving the row and
   * saves it before the click lands. Here the press focuses the control
   * instead, and its click still toggles or activates it.
   */
  #focusPressed(e: MouseEvent): void {
    const control = (e.target as Element).closest<HTMLElement>('input[type="checkbox"], input[type="radio"], button, [role="checkbox"], [role="switch"]');
    if (!control || control.matches(":disabled")) return;
    e.preventDefault();
    control.focus({ preventScroll: true });
  }

  /** Focus leaving the row saves it; within the row, or into a list it opened, it doesn't. */
  #editBlur(e: FocusEvent): void {
    const row = e.currentTarget as HTMLElement;
    const next = e.relatedTarget as Node | null;
    if (next && row.contains(next)) return;
    const editing = this.#editing.peek();
    requestAnimationFrame(() => {
      if (row.contains(document.activeElement) || !editing) return;
      void this.#endEdit(true, false, editing);
    });
  }

  #contextMenu(e: MouseEvent): void {
    const cell = (e.target as Element).closest<HTMLElement>('[role="gridcell"]');
    const row = cell?.closest<HTMLElement>('[role="row"][data-index]:not(.aster-grid-group)');
    if (!cell || !row || (e.target as Element).closest("[data-editing]")) return;
    e.preventDefault();
    const index = Number(row.dataset.index);
    const col = Number(cell.dataset.col ?? 0);
    if (row.dataset.key && col >= 0) {
      const target = { key: row.dataset.key, field: this.#visibleColumns(this.#view.peek()!)[col]?.field, row: index, column: col, originalEvent: e };
      if (!this.emit("cell-context-menu", target)) return;
    }
    this.#activate(index, Math.max(0, col));
    this.#openRowMenu(index, Math.max(0, col), { x: e.clientX, y: e.clientY });
  }

  #click(e: MouseEvent): void {
    const cell = (e.target as Element).closest<HTMLElement>('[role="gridcell"]');
    const row = cell?.closest<HTMLElement>('[role="row"][data-index]');
    if (!cell || !row) return;
    if ((e.target as Element).closest("button, input, select, textarea, a[href], [contenteditable], [data-editing]")) return;
    const index = Number(row.dataset.index);
    const column = Number(cell.dataset.col ?? 0);
    const field = this.#visibleColumns(this.#view.peek()!)[column]?.field;
    const layout = untracked(() => this.#layout());
    const item = layout.at(index);
    if (item.kind === "row" && item.key !== undefined && column >= 0) {
      const target = { key: item.key, field, row: index, column, originalEvent: e };
      // Both action events fire; either may veto the default.
      const cellOk = this.emit("cell-click", target);
      const rowOk = this.emit("row-click", { key: item.key, row: index, originalEvent: e });
      if (!cellOk || !rowOk) return;
      // Selection indices are collection-relative; later pages render rows that start mid-collection.
      this.#choose(item.key, (layout.first ?? 0) + index, e.shiftKey, e.ctrlKey || e.metaKey);
    }
    this.#activate(index, row.classList.contains("aster-grid-group") ? this.#active.peek().col : Math.max(0, column));
  }

  #key(e: KeyboardEvent, columns: number): void {
    const eventTarget = e.target as Element;
    if (eventTarget.closest(".aster-grid-filters, .aster-grid-panel, .aster-grid-selection, .aster-grid-tree-handle, [data-editing], .aster-grid-group button")) return;
    if (e.key === " " && eventTarget.matches(".aster-grid-select-head input")) return;
    // Focus can still be on the grid during the frame an edit starts in; Escape ends it all the same.
    if (e.key === "Escape" && this.#editing.peek()) {
      e.preventDefault();
      this.#editing.peek()!.edit.revert();
      void this.#endEdit(false, true);
      return;
    }
    const layout = untracked(() => this.#layout());
    const count = layout.keys.length;
    const { row, col } = this.#active.peek();
    if (row < 0) return this.#headKey(e, row, col, columns, count);
    if (!count) return;
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") && this.#groupKey(e, row, col)) return;
    if (col === 0 && (e.key === "ArrowRight" || e.key === "ArrowLeft") && this.#treeKey(e, row)) return;
    const item = layout.at(row);
    if (this.#selection.peek()?.ordered && e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && item.kind === "row" && item.key !== undefined) {
      e.preventDefault(); this.#moveSelection(item.key, e.key === "ArrowUp" ? -1 : 1); return;
    }
    if (e.key === " " && this.#selection.peek() && item.kind === "row" && item.key !== undefined) {
      e.preventDefault(); this.#choose(item.key, (layout.first ?? 0) + row, e.shiftKey, this.#selection.peek()!.multiple); return;
    }
    const page = Math.max(1, Math.floor(this.#viewport.peek() / this.#heights.estimate) - 1);
    let next: { row: number; col: number };
    switch (e.key) {
      case "ArrowDown":
        next = { row: row + 1, col };
        break;
      case "ArrowUp":
        if (row === 0) {
          // Above the first row: the filter row when shown, else the header when it is reachable.
          if (this.#filtersShown()) {
            e.preventDefault();
            this.#active.value = { row: FILTER_ROW, col };
          } else if (this.#headerShown()) {
            e.preventDefault();
            this.#active.value = { row: HEADER, col };
          }
          return;
        }
        next = { row: row - 1, col };
        break;
      case "ArrowRight":
      case "ArrowLeft":
        next = { row, col: col + step(e) };
        break;
      case "PageDown":
        next = { row: row + page, col };
        break;
      case "PageUp":
        next = { row: row - page, col };
        break;
      case "Home":
        next = e.ctrlKey || e.metaKey ? { row: 0, col: 0 } : { row, col: 0 };
        break;
      case "End":
        next = e.ctrlKey || e.metaKey ? { row: count - 1, col: columns - 1 } : { row, col: columns - 1 };
        break;
      case "Enter":
      case "F2": {
        if (item.kind !== "row" || item.key === undefined) return;
        const selection = this.#selection.peek();
        const selectColumn = this.#selectionColumnOn();
        if (e.key === "F2" && selection && (selectColumn || this.#selectionPicksOn(selection)) && (!this.#editEnabled() || e.shiftKey)) {
          e.preventDefault();
          this.#selectionInside.value = item.key;
          const pick = selectColumn ? ".aster-grid-select input" : ".aster-grid-pick";
          queueMicrotask(() => this.querySelector<HTMLElement>(`.aster-grid-row[data-key="${CSS.escape(item.key!)}"] ${pick}`)?.focus());
          return;
        }
        if (e.key === "Enter" && !this.emit("row-open", { key: item.key })) { e.preventDefault(); return; }
        // With expansion, Enter expands the row, as a double-click does; F2 still edits in place.
        if (e.key === "Enter" && this.#expansion.peek()) {
          e.preventDefault();
          this.expand(item.key);
          return;
        }
        if (!this.#editEnabled()) return;
        e.preventDefault();
        this.#startEdit(item.key, col);
        return;
      }
      case "Escape": {
        // Closes the active row's expansion, as Escape inside it does.
        if (item.kind !== "row" || item.key === undefined || !this.#open.peek().includes(item.key)) return;
        e.preventDefault();
        void this.collapse(item.key);
        return;
      }
      case "F10":
      case "ContextMenu": {
        if (e.key === "F10" && !e.shiftKey) return;
        e.preventDefault();
        this.#openRowMenu(row, col);
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    const target = Math.max(0, Math.min(count - 1, next.row));
    if (this.#selection.peek() && e.shiftKey && target !== row) {
      const destination = layout.at(target);
      if (destination.kind === "row" && destination.key !== undefined) this.#choose(destination.key, (layout.first ?? 0) + target, true, false);
    }
    this.#activate(target, Math.max(0, Math.min(columns - 1, next.col)));
  }

  #sortText(view: GridView): string {
    const sort = view.sort.filter((key) => this.#sortable(key.field));
    if (!sort.length) return this.#text("notSorted");
    const entries = sort.map((key) => this.#text("sortEntry", {
      field: this.#title(key.field),
      direction: key.descending ? this.#text("directionDescending") : this.#text("directionAscending"),
    }));
    return this.#text("sortedBy", { sorts: entries.join(this.#text("sortSeparator")) });
  }

  /** The first column's indent and tree controls. */
  #treeLead(node: TreeRow, grip: View): View {
    const options = this.#treeOptions.value;
    const folder = node.folder !== false && node.key !== undefined;
    const icon = folder ? options?.folderIcon : options?.nodeIcon;
    const opener = options?.showOpener !== false;
    return html`<span class="aster-grid-tree" ${styles({ "--level": node.level - 1 })}>${opener
      ? folder
        ? html`<button type="button" class="aster-grid-opener" tabindex="-1" aria-hidden="true" ?data-open=${node.open}
            @pointerdown=${(e: PointerEvent) => e.stopPropagation()}
            @click=${(e: MouseEvent) => {
              e.stopPropagation();
              if (this.#tree) this.#toggleOpen(this.#tree, node.key!);
            }}><svg viewBox="0 0 10 10" data-mirror><path d="M3.5 2 6.5 5l-3 3"/></svg></button>`
        : html`<span class="aster-grid-opener" aria-hidden="true"></span>`
      : nothing}
      ${grip}${icon ? html`<span class="aster-grid-tree-icon" aria-hidden="true">${icon}</span>` : nothing}</span>`;
  }

  /**
   * Opens the levels a tree loads with: `autoOpen` levels below the top, or
   * every folder for Expand all. Bounded by `openLimit` and by the first page
   * of each level.
   */
  async #expandLevels(tree: Tree, depth: number, limit: number): Promise<number> {
    let opened = 0;
    let parents: (KeyText | undefined)[] = [undefined];
    for (let level = 0; level < depth && parents.length > 0 && opened < limit; level++) {
      const next: KeyText[] = [];
      for (const parent of parents) {
        const collection = tree.level(parent);
        await collection.ensure(0, collection.pageSize);
        if (!this.isConnected || this.#tree !== tree) return opened;
        for (const key of collection.keys.peek()) {
          if (key === undefined || tree.isOpen(key)) continue;
          const node = tree.rows.peek().find((row) => row.key === key);
          if (node?.folder === false) continue;
          await tree.expand(key);
          next.push(key);
          if (++opened >= limit) return opened;
        }
      }
      parents = next;
    }
    return opened;
  }

  /** Expand all: every folder in the loaded pages, up to `openLimit`. */
  async #expandAll(): Promise<void> {
    const tree = this.#tree;
    if (!tree) return;
    const limit = this.#treeOptions.peek()?.openLimit ?? 200;
    const opened = await this.#expandLevels(tree, Number.POSITIVE_INFINITY, limit);
    announce(opened >= limit ? this.#text("foldersLimit", { limit }) : this.#text("foldersOpened"));
  }

  #collapseAll(): void {
    this.#tree?.setOpen([]);
    if (this.#tree) announce(this.#text("foldersClosed"));
  }

  /** Opens the configured initial depth once, when the tree is built. */
  #autoOpen(tree: Tree, depth: number): void {
    if (!(depth > 0)) return;
    const limit = this.#treeOptions.peek()?.openLimit ?? 200;
    void this.#expandLevels(tree, depth, limit).catch(() => {});
  }

  /**
   * → on a closed folder opens it, on an open one goes to its first child;
   * ← on an open folder closes it, otherwise goes to the parent. Only in the
   * tree's column; elsewhere the arrows move between cells.
   */
  #treeKey(e: KeyboardEvent, row: number): boolean {
    const tree = this.#tree;
    const item = untracked(() => this.#layout()).at(row);
    if (!tree || item.kind !== "row" || !item.node || item.key === undefined) return false;
    const node = item.node;
    e.preventDefault();
    if (step(e) === 1) {
      if (node.folder === false) return true;
      if (node.open) this.#activate(row + 1, 0);
      else this.#toggleOpen(tree, item.key);
      return true;
    }
    if (node.open) this.#toggleOpen(tree, item.key);
    else if (node.parent !== undefined) {
      const at = untracked(() => tree.rows.value).findIndex((r) => r.key === node.parent);
      if (at >= 0) this.#activate(at, 0);
    }
    return true;
  }

  #filtersShown(): boolean {
    const filterRow = this.#chrome.value.filterRow ?? "auto";
    if (filterRow === false) return false;
    if (filterRow === true) return true;
    return this.#showFilters.value || Object.keys(this.#view.value?.filters ?? {}).length > 0;
  }

  #headerShown(): boolean {
    return this.#chrome.value.header !== false;
  }

  #groupKey(e: KeyboardEvent, row: number, col: number): boolean {
    const grouping = this.#grouping;
    if (!grouping) return false;
    const rows = grouping.rows.peek();
    const item = rows[row];
    if (!item) return false;
    if (item.kind === "group" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (item.error !== undefined) void grouping.retry(item.id).catch(() => {});
      else this.#toggleGroup(item.id);
      return true;
    }
    if (item.kind !== "group" && col !== 0) return false;
    e.preventDefault();
    if (step(e) === 1) {
      if (item.kind === "group") {
        if (!item.expanded) this.#toggleGroup(item.id);
        else if (rows[row + 1]?.parent === item.id) this.#activate(row + 1, 0);
      } else return false;
    } else if (step(e) === -1) {
      if (item.kind === "group" && item.expanded) this.#toggleGroup(item.id);
      else if (item.parent !== undefined) {
        const parent = rows.findIndex((r) => r.kind === "group" && r.id === item.parent);
        if (parent >= 0) this.#activate(parent, 0);
      }
    } else return false;
    return true;
  }

  /**
   * Keys on the header row (Enter or Space sorts, with Shift adding to the
   * sort; Shift+F10 or the Menu key opens the column's menu) and the filter
   * row (Enter or F2 goes into the filter; Escape there comes back).
   */
  #headKey(e: KeyboardEvent, row: number, col: number, columns: number, count: number): void {
    const field = this.#visibleColumns(this.#view.peek()!)[col]?.field;
    const move = (to: { row: number; col: number }) => {
      e.preventDefault();
      this.#active.value = { row: to.row, col: Math.max(0, Math.min(columns - 1, to.col)) };
    };
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowRight":
        return move({ row, col: col + step(e) });
      case "Home":
        return move({ row, col: 0 });
      case "End":
        return move({ row, col: columns - 1 });
      case "ArrowUp":
        return row === FILTER_ROW && this.#headerShown() ? move({ row: HEADER, col }) : undefined;
      case "ArrowDown":
        if (row === HEADER && this.#filtersShown()) return move({ row: FILTER_ROW, col });
        if (!count) return;
        e.preventDefault();
        this.#activate(0, col);
        return;
      case "Enter":
      case " ":
      case "F2":
        if (!field) return;
        e.preventDefault();
        if (row === FILTER_ROW) {
          this.querySelector<HTMLElement>(`#${CSS.escape(`${this.#id}-f-${col}`)}`)?.querySelector<HTMLElement>("input, [role='combobox']")?.focus();
        } else if (e.key !== "F2") {
          this.#sort(field, e.shiftKey);
        }
        return;
      case "F10":
      case "ContextMenu": {
        if ((e.key === "F10" && !e.shiftKey) || row !== HEADER || !field || !this.showHeaderMenu) return;
        e.preventDefault();
        const opener = this.querySelector<HTMLElement>(`.aster-grid-header[data-field="${CSS.escape(field)}"] .aster-grid-header-menu`);
        if (opener) this.#openMenu(field, opener, this.querySelector<HTMLElement>(".aster-grid-scroll") ?? opener);
        return;
      }
    }
  }

  /** Escape in a filter (its list closed) returns to the grid, on that filter's cell. */
  #filterKey(e: KeyboardEvent): void {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    const cell = (e.target as Element).closest<HTMLElement>(".aster-grid-filter");
    if (!cell) return;
    e.preventDefault();
    this.#active.value = { row: FILTER_ROW, col: Number(cell.dataset.col ?? 0) };
    this.querySelector<HTMLElement>(".aster-grid-scroll")?.focus();
  }

  /** Reveals the active cell; only an owned grid without shared selection chooses its row. */
  #activate(row: number, col: number): void {
    this.#focusRequest++;
    this.#pendingFocus.value = undefined;
    this.#anchor = undefined;
    this.#active.value = { row, col };
    const item = untracked(() => this.#layout()).at(row);
    if (this.#grouping && item) {
      const header = item.kind === "group" ? item : this.#grouping.rows.peek().find((r): r is GroupingHeader => r.kind === "group" && r.id === item.parent);
      this.#groupFocus.value = header ? { id: header.id, path: header.path } : undefined;
    }
    if (item.kind === "row" && item.key !== undefined) {
      this.#activeKey.value = item.key;
      if (this.#selectionAllowed() && !this.#selection.peek() && !this.#external()) this.#selected.value = item.key;
    } else this.#activeKey.value = undefined;
    // A row already drawn at its measured height is in place; one still estimated is held in view as it arrives.
    const key = this.#heights.keyAt(row);
    this.#reveal = key !== undefined && this.#heights.has(key) && this.querySelector(`.aster-grid-row[data-key="${CSS.escape(key)}"]`) ? undefined : row;
    this.#revealRow(row);
  }

  /**
   * Scrolls the least distance that shows row `row` below the header. After a
   * render, the scroll event brings `#top` along, as the anchor does; a signal
   * written during the render would not reach the window or the loading.
   */
  #revealRow(row: number, rendering = false): void {
    const scroll = this.querySelector<HTMLElement>(".aster-grid-scroll");
    const head = this.querySelector<HTMLElement>(".aster-grid-headgroup");
    if (!scroll) return;
    const headHeight = head?.offsetHeight ?? 0;
    const top = this.#heights.offset(row);
    const bottom = this.#heights.offset(row + 1);
    if (top < scroll.scrollTop) scroll.scrollTop = top;
    else if (bottom + headHeight > scroll.scrollTop + scroll.clientHeight) scroll.scrollTop = bottom + headHeight - scroll.clientHeight;
    if (!rendering) this.#top.value = scroll.scrollTop;
  }
}


/** A press that leaves focus in the editor, so it doesn't end the edit (a click doesn't focus a button everywhere). */
function keepFocus(e: PointerEvent): void {
  e.preventDefault();
}

function and(a: Criteria | undefined, b: Criteria): Criteria {
  return a ? { op: "and", args: [a, b] } : b;
}


define("aster-grid", Grid);
