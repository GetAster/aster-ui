import { signal } from "@preact/signals-core";
import type { EntityType, Messages, Navigation, Schema } from "@getaster/data";
import { FIELD_SELECTION_TEXT } from "./text.ts";
import { validateFieldSelectionDepth, validateFieldSelectionFilter, validateFieldSelectionPolicy, validateFieldSelectionRelationships, validateFieldSelectionSource, validateFieldSelectionValue } from "./config.ts";

import type { FieldSelectionOption, FieldSelectionSource, FieldSelectionFilter, FieldSelectionPolicy, SelectedField, FieldSelectionChange, FieldSelectionRow, FieldSelectionRelationships, FieldSelectionOffered } from "./types.ts";
export type { FieldSelectionOption, FieldSelectionSource, FieldSelectionFilter, FieldSelectionPolicy, SelectedField, FieldSelectionChange, FieldSelectionRow, FieldSelectionRelationships, FieldSelectionOffered } from "./types.ts";

/**
 * Metadata-only selection; each expansion visits exactly one relationship
 * level. The value is the ordered selection. Each level lists its fields in
 * their natural order (metadata, or `source.root`), and the selected fields
 * fill their own places in selection order, so ticking or clearing a field
 * never moves a row. A move swaps a field with the selected neighbour in the
 * same relationship; a top-level field carries the fields of its attached
 * relationship with it.
 */
export class FieldSelectionModel {
  readonly #source = signal<FieldSelectionSource | undefined>(undefined);
  readonly #value = signal<readonly string[]>([]);
  readonly #filter = signal<FieldSelectionFilter>("all");
  readonly #search = signal("");
  readonly #expanded = signal<ReadonlySet<string>>(new Set());
  readonly #maxDepth = signal(8);
  readonly #policy = signal<Readonly<Record<string, FieldSelectionPolicy>>>({});
  readonly #relationships = signal<FieldSelectionRelationships>("rows");
  readonly #offered = signal<FieldSelectionOffered | undefined>(undefined);

  /** The page's messages for the text this model produces; the element sets it before reading rows. */
  messages: Messages | undefined;

  constructor(source?: FieldSelectionSource, value: readonly string[] = []) {
    this.source = source;
    this.value = value;
  }

  get source(): FieldSelectionSource | undefined { return this.#source.value; }
  set source(value: FieldSelectionSource | undefined) {
    if (value !== undefined) value = validateFieldSelectionSource(value);
    const previous = this.#source.peek();
    if (value === previous) return;
    if (value && previous && sameSource(value, previous)) return;
    for (const path of this.#value.peek()) this.#resolve(path, value);
    const keep = value && previous && "schema" in value && "schema" in previous && value.schema === previous.schema && value.entitySet === previous.entitySet;
    this.#source.value = value;
    if (!keep) this.#expanded.value = new Set();
  }

  get value(): readonly string[] { return this.#value.value; }
  set value(value: readonly string[]) {
    const next = validateFieldSelectionValue(value);
    for (const path of next) this.#resolve(path);
    this.#value.value = next;
  }

  get filter(): FieldSelectionFilter { return this.#filter.value; }
  set filter(value: FieldSelectionFilter) {
    this.#filter.value = validateFieldSelectionFilter(value);
  }
  get search(): string { return this.#search.value; }
  set search(value: string) { this.#search.value = value; }
  get maxDepth(): number { return this.#maxDepth.value; }
  set maxDepth(value: number) {
    this.#maxDepth.value = validateFieldSelectionDepth(value);
  }
  get policy(): Readonly<Record<string, FieldSelectionPolicy>> { return this.#policy.value; }
  set policy(value: Readonly<Record<string, FieldSelectionPolicy>>) { this.#policy.value = validateFieldSelectionPolicy(value); }

  /**
   * How top-level relationships appear. `"rows"` (default) lists each as a
   * row of its own. `"foreign-keys"` attaches each to the top-level field
   * holding its single foreign key, so that field's row expands to the
   * related fields; a top-level relationship without one is not offered.
   */
  get relationships(): FieldSelectionRelationships { return this.#relationships.value; }
  set relationships(value: FieldSelectionRelationships) { this.#relationships.value = validateFieldSelectionRelationships(value); }

  /** Which fields and relationships are offered; every ancestor must be offered too. Default: all. */
  get offered(): FieldSelectionOffered | undefined { return this.#offered.value; }
  set offered(value: FieldSelectionOffered | undefined) {
    if (value !== undefined && typeof value !== "function") throw new TypeError("offered must be a function");
    this.#offered.value = value;
  }

  get selected(): readonly SelectedField[] { return this.value.map((path) => this.#resolve(path)); }

  get change(): FieldSelectionChange { return { value: [...this.value], fields: this.selected }; }

  /** Refusals apply to user actions; a host can restore an authored value directly. */
  selectionReason(path: string): string | undefined {
    this.#resolve(path);
    const policy = this.policy[path];
    return this.value.includes(path) ? policy?.hide : policy?.select;
  }

  /** Selects or clears a field. A related field joins the end of its relationship's selected fields. */
  select(path: string, selected: boolean): boolean {
    this.#resolve(path);
    const current = this.value;
    if (current.includes(path) === selected || this.selectionReason(path) !== undefined) return false;
    if (!selected) {
      this.value = current.filter((field) => field !== path);
      return true;
    }
    const next = [...current];
    // The field keeps its place among its siblings: it goes before the selected
    // sibling shown after it, which then keeps its own place too.
    const level = this.#level(path);
    const members = this.group(path);
    const slots = level.map((field, index) => (current.includes(field) ? index : -1)).filter((index) => index >= 0);
    const after = slots.findIndex((slot) => slot > level.indexOf(path));
    if (level.includes(path) && after >= 0 && members[after] !== undefined) {
      next.splice(next.indexOf(members[after]!), 0, path);
    } else if (members.length) {
      next.splice(next.indexOf(members.at(-1)!) + 1, 0, path);
    } else {
      // The first chosen field of a relationship follows the top-level field that holds it, and what that field already carries.
      const owner = this.#owner(path);
      let at = owner === undefined ? next.length - 1 : next.indexOf(owner);
      if (owner !== undefined) current.forEach((field, index) => { if (index > at && this.#owner(field) === owner) at = index; });
      next.splice(at < 0 ? next.length : at + 1, 0, path);
    }
    this.value = next;
    return true;
  }

  /** The fields offered beside `path` at its level, in their natural order. */
  #level(path: string): readonly string[] {
    const source = this.source;
    if (!source) return [];
    if ("fields" in source) return source.fields.map((field) => field.path);
    const key = this.#groupKey(path);
    if (key === "") return source.root ? source.root.map((option) => option.path) : source.schema.set(source.entitySet).type.fields.map((field) => field.name);
    let type = source.schema.set(source.entitySet).type;
    for (const part of key.split("/")) {
      const navigation = type.navigation(part);
      if (!navigation) return [];
      type = source.schema.set(navigation.target).type;
    }
    return type.fields.map((field) => `${key}/${field.name}`);
  }

  /** The selected fields that move together with `path`, in selection order. */
  group(path: string): readonly string[] {
    const key = this.#groupKey(path);
    return this.value.filter((field) => this.#groupKey(field) === key);
  }

  moveReason(path: string, direction: -1 | 1): string | undefined {
    this.#resolve(path);
    if (!this.value.includes(path)) return FIELD_SELECTION_TEXT.in(this.messages, "selectBeforeMoving");
    if (this.policy[path]?.move !== undefined) return this.policy[path]!.move;
    // A search or filter can hide neighbours, and a move would then jump past them unseen.
    if (this.search.trim() || this.filter !== "all") return FIELD_SELECTION_TEXT.in(this.messages, "clearSearchToReorder");
    const group = this.group(path);
    const index = group.indexOf(path) + direction;
    if (index < 0 || index >= group.length) return FIELD_SELECTION_TEXT.in(this.messages, "atEnd");
    return undefined;
  }

  move(path: string, direction: -1 | 1): boolean {
    if (direction !== -1 && direction !== 1) throw new Error("Move direction must be -1 or 1");
    if (this.moveReason(path, direction) !== undefined) return false;
    const group = this.group(path);
    const other = group[group.indexOf(path) + direction]!;
    this.value = this.relationships === "foreign-keys" && this.#groupKey(path) === ""
      ? this.#swapBlocks(path, other)
      : swap(this.value, path, other);
    return true;
  }

  /** Moves a selected field to `index` among its group, one step at a time so policy applies to each step. */
  moveTo(path: string, index: number): boolean {
    let moved = false;
    for (let guard = this.value.length; guard > 0; guard--) {
      const group = this.group(path);
      const at = group.indexOf(path);
      const target = Math.max(0, Math.min(group.length - 1, index));
      if (at < 0 || at === target || !this.move(path, at < target ? 1 : -1)) break;
      moved = true;
    }
    return moved;
  }

  toggle(path: string): boolean {
    const branch = this.#branch(path);
    if (!branch) throw new Error(`Unknown relationship path: ${path}`);
    const expanded = new Set(this.#expanded.value);
    if (expanded.has(path)) expanded.delete(path);
    else {
      if (this.#parts(path).length >= this.maxDepth) return false;
      expanded.add(path);
    }
    this.#expanded.value = expanded;
    return true;
  }

  get rows(): readonly FieldSelectionRow[] {
    const source = this.source;
    if (!source) return [];
    const filter = this.filter;
    const search = this.search.trim().toLocaleLowerCase();
    const value = this.value;
    const rank = new Map(value.map((path, index) => [path, index]));
    const matches = (field: SelectedField) => !search || `${field.path} ${field.label}`.toLocaleLowerCase().includes(search);
    // Selected fields fill their own places at each level, in selection order.
    const inPlaces = <T extends { path: string }>(rows: T[]): T[] => {
      const chosen = rows.filter((row) => rank.has(row.path)).sort((a, b) => rank.get(a.path)! - rank.get(b.path)!);
      let next = 0;
      return rows.map((row) => (rank.has(row.path) ? chosen[next++]! : row));
    };
    if ("fields" in source) return inPlaces(source.fields.map((field) => ({ ...this.#resolve(field.path), localLabel: field.label ?? field.path, selectedCount: 0, depth: 0,
      branch: false, collection: false, expanded: false }))).filter((field) => this.#offers(field.path) && this.#visible(field.path, filter) && matches(field));
    const expanded = this.#expanded.value;
    const count = (path: string) => value.filter((field) => field.startsWith(`${path}/`)).length;
    const visit = (type: EntityType, paths: readonly string[], labels: readonly string[]): FieldSelectionRow[] => {
      const top = paths.length === 0;
      const fields = top && source.root
        ? source.root.map((option) => ({ path: option.path, label: option.label ?? this.#resolve(option.path).label, localLabel: option.label ?? this.#resolve(option.path).label }))
        : type.fields.map((field) => {
          const local = fieldLabel(type, field);
          return { path: [...paths, field.name].join("/"), label: [...labels, local].join(" › "), localLabel: local };
        });
      const rows: FieldSelectionRow[] = [];
      for (const field of inPlaces(fields)) {
        if (!this.#offers(field.path) || (!top && this.#isRoot(field.path))) continue;
        const attached = top && this.relationships === "foreign-keys" ? this.#attached(type, field.path) : undefined;
        const open = attached !== undefined && filter !== "direct" && expanded.has(attached.name);
        const children = open ? visit(source.schema.set(attached.target).type, [attached.name], [this.#navigationLabel(type, attached)]) : [];
        const row: FieldSelectionRow = { ...field, selectedCount: 0, depth: paths.length, branch: false, collection: false, expanded: false,
          ...(attached ? { attached: { path: attached.name, expanded: open, selectedCount: count(attached.name) } } : {}) };
        if ((this.#visible(field.path, filter) && matches(field)) || children.length) rows.push(row, ...children);
      }
      if (filter === "direct" || paths.length >= this.maxDepth || (top && this.relationships === "foreign-keys")) return rows;
      for (const navigation of type.navigations) {
        const next = [...paths, navigation.name];
        const path = next.join("/");
        if (!this.#offers(path, navigation.collection)) continue;
        const localLabel = this.#navigationLabel(type, navigation);
        const label = [...labels, localLabel].join(" › ");
        const limited = next.length >= this.maxDepth;
        const open = !limited && expanded.has(path);
        const children = open ? visit(source.schema.set(navigation.target).type, next, [...labels, localLabel]) : [];
        if (matches({ path, label }) || children.length) rows.push({ path, label, localLabel, selectedCount: count(path), depth: paths.length, branch: true,
          collection: navigation.collection, expanded: open, ...(limited ? { reason: FIELD_SELECTION_TEXT.in(this.messages, "depthReached", { depth: this.maxDepth }) } : {}) }, ...children);
      }
      return rows;
    };
    return visit(source.schema.set(source.entitySet).type, [], []);
  }

  /** A path and every ancestor relationship are offered. */
  #offers(path: string, collection = false): boolean {
    const offered = this.offered;
    if (!offered) return true;
    // A top-level option stands on its own, whatever its path.
    if (this.#isRoot(path)) return offered(path, { branch: false, collection: false });
    const parts = path.split("/");
    return parts.every((_, index) => offered(parts.slice(0, index + 1).join("/"), index < parts.length - 1 || collection ? { branch: true, collection: index === parts.length - 1 && collection } : { branch: false, collection: false }));
  }

  #visible(path: string, filter: FieldSelectionFilter): boolean {
    switch (filter) {
      case "all": return true;
      case "direct": return !path.includes("/") || this.#isRoot(path);
      case "related": return path.includes("/") && !this.#isRoot(path);
    }
  }

  /** A top-level option supplied by `source.root`, whatever its path. */
  #isRoot(path: string): boolean {
    const source = this.source;
    return !!source && "schema" in source && !!source.root?.some((option) => option.path === path);
  }

  /** The relationship whose fields move together: `""` for the top level. */
  #groupKey(path: string): string {
    if (!path.includes("/") || this.#isRoot(path)) return "";
    return path.slice(0, path.lastIndexOf("/"));
  }

  /** The top-level field that carries `path` in `"foreign-keys"` mode. */
  #owner(path: string): string | undefined {
    const source = this.source;
    if (this.relationships !== "foreign-keys" || !source || !("schema" in source) || !path.includes("/") || this.#isRoot(path)) return undefined;
    const type = source.schema.set(source.entitySet).type;
    const navigation = type.navigation(path.split("/")[0]!);
    return navigation && navigation.keys.length === 1 ? navigation.keys[0]![0] : undefined;
  }

  /** The to-one relationship held by a top-level foreign-key field. */
  #attached(type: EntityType, field: string): Navigation | undefined {
    return foreignKeyRelationship(type, field, (name) => this.#offers(name));
  }

  #navigationLabel(type: EntityType, navigation: Navigation): string {
    if (navigation.title) return navigation.title;
    if (this.relationships === "foreign-keys" && navigation.keys.length === 1) return type.field(navigation.keys[0]![0])?.title ?? navigation.name;
    return navigation.name;
  }

  /**
   * Swaps two top-level fields together with the related fields each carries.
   * Only those two blocks trade places; every other entry keeps its slot.
   */
  #swapBlocks(a: string, b: string): readonly string[] {
    const value = this.value;
    const block = (top: string) => value.filter((field) => field === top || this.#owner(field) === top);
    const first = value.indexOf(a) < value.indexOf(b) ? [a, b] : [b, a];
    const moving = new Set([...block(a), ...block(b)]);
    const fill = [...block(first[1]!), ...block(first[0]!)];
    return value.map((field) => (moving.has(field) ? fill.shift()! : field));
  }

  #parts(path: string): string[] {
    const parts = path.split("/");
    if (parts.some((part) => !part || part.trim() !== part)) throw new Error(`Invalid field path: ${path}`);
    return parts;
  }

  #resolve(path: string, source = this.source): SelectedField {
    const parts = this.#parts(path);
    if (!source) throw new Error(`Field selection has no source: ${path}`);
    if ("fields" in source) {
      const field = source.fields.find((field) => field.path === path);
      if (!field) throw new Error(`Unknown field path: ${path}`);
      return { path, label: field.label ?? parts.join(" › ") };
    }
    const root = source.root?.find((option) => option.path === path);
    let type = source.schema.set(source.entitySet).type;
    if (root?.label !== undefined) return { path, label: root.label };
    const labels: string[] = [];
    for (const part of parts.slice(0, -1)) {
      const navigation = type.navigation(part);
      if (!navigation) {
        if (root) return { path, label: parts.join(" › ") };
        throw new Error(`Unknown relationship in field path: ${path}`);
      }
      labels.push(this.#navigationLabel(type, navigation));
      type = source.schema.set(navigation.target).type;
    }
    const field = type.field(parts.at(-1)!);
    if (!field) {
      if (root) return { path, label: parts.join(" › ") };
      throw new Error(`Unknown field path: ${path}`);
    }
    return { path, label: [...labels, field.title ?? field.name].join(" › ") };
  }

  #branch(path: string): boolean {
    const source = this.source;
    if (!source || !("schema" in source)) return false;
    let type = source.schema.set(source.entitySet).type;
    for (const part of this.#parts(path)) {
      const navigation = type.navigation(part);
      if (!navigation) return false;
      type = source.schema.set(navigation.target).type;
    }
    return true;
  }
}

function swap(list: readonly string[], a: string, b: string): readonly string[] {
  const next = [...list];
  const i = next.indexOf(a);
  const j = next.indexOf(b);
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

function sameSource(a: FieldSelectionSource, b: FieldSelectionSource): boolean {
  const sameOptions = (x: readonly FieldSelectionOption[] | undefined, y: readonly FieldSelectionOption[] | undefined) =>
    (x?.length ?? -1) === (y?.length ?? -1) && (x ?? []).every((field, index) => field.path === y![index]?.path && field.label === y![index]?.label);
  if ("schema" in a && "schema" in b) return a.schema === b.schema && a.entitySet === b.entitySet && sameOptions(a.root, b.root);
  if ("fields" in a && "fields" in b) return sameOptions(a.fields, b.fields);
  return false;
}

/**
 * The to-one relationship a field opens in `"foreign-keys"` mode: the first,
 * in metadata order, whose single foreign key is that field and which
 * `offered` allows. Hosts use the same rule to know which related fields the
 * tree can reach.
 */
export function foreignKeyRelationship(type: EntityType, field: string, offered: (name: string) => boolean = () => true): Navigation | undefined {
  return type.navigations.find((navigation) => !navigation.collection && navigation.keys.length === 1 && navigation.keys[0]![0] === field && offered(navigation.name));
}

/**
 * Whether the tree can show a row for a related field path: every step is a
 * to-one relationship, the path is within `maxDepth` fields, each prefix is
 * offered, and in `"foreign-keys"` mode the first relationship is the one its
 * key field opens. A host lists any other saved path at the top level, so
 * every field it shows has exactly one row.
 */
export function fieldPathReachable(schema: Schema, entitySet: string, path: string, options: {
  readonly maxDepth?: number;
  readonly relationships?: FieldSelectionRelationships;
  readonly offered?: FieldSelectionOffered;
} = {}): boolean {
  const parts = path.split("/");
  if (parts.length < 2 || parts.length > (options.maxDepth ?? 8)) return false;
  const offered = options.offered ?? (() => true);
  let type = schema.set(entitySet).type;
  for (const [index, part] of parts.slice(0, -1).entries()) {
    const navigation = type.navigation(part);
    if (!navigation || navigation.collection || !offered(parts.slice(0, index + 1).join("/"), { branch: true, collection: false })) return false;
    if (index === 0 && options.relationships === "foreign-keys"
      && (navigation.keys.length !== 1 || foreignKeyRelationship(type, navigation.keys[0]![0], (name) => offered(name, { branch: true, collection: false }))?.name !== navigation.name)) return false;
    type = schema.set(navigation.target).type;
  }
  return !!type.field(parts.at(-1)!) && offered(path, { branch: false, collection: false });
}

/** A field's title, with its name added when another field of the type has the same title. */
function fieldLabel(type: EntityType, field: EntityType["fields"][number]): string {
  const title = field.title ?? field.name;
  return field.title && type.fields.some((other) => other !== field && (other.title ?? other.name) === title) ? `${title} (${field.name})` : title;
}
