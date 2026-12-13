import "../select/choice-element.ts";
import { styles } from "../base/styles.ts";
import { holds, pressDrag } from "../base/drag.ts";
import { inlineStep } from "../base/direction.ts";
import { validateFieldSelectionChrome, type FieldSelectionChrome } from "./config.ts";
import { html, nothing } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { AsterElement, define, each, uid, type View } from "../base/element.ts";
import { FIELD_SELECTION_TEXT } from "./text.ts";
import { messagesOf } from "../messages/messages.ts";
import { FieldSelectionModel, type FieldSelectionFilter, type FieldSelectionOffered, type FieldSelectionPolicy, type FieldSelectionRelationships, type FieldSelectionRow, type FieldSelectionSource } from "./model.ts";

const GRIP = html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3h.01M11 3h.01M5 8h.01M11 8h.01M5 13h.01M11 13h.01"/></svg>`;
const CHEVRON = html`<svg viewBox="0 0 10 10" aria-hidden="true" data-mirror><path d="M3.8 2 6.8 5l-3 3"/></svg>`;

/**
 * A searchable tree of fields. Ticking a field keeps it where it is in its
 * relationship; selected fields carry a grab handle at the start of the row
 * and reorder with a drag or Alt+Up and Alt+Down.
 */
export class FieldSelection extends AsterElement {
  readonly #model = this.prop(new FieldSelectionModel());
  readonly #chrome = this.prop<Readonly<FieldSelectionChrome>>({});
  readonly #active = this.prop<string | undefined>(undefined);
  readonly #label = this.prop<string | undefined>(undefined);
  readonly #drop = this.prop<{ path: string; before: string | undefined } | undefined>(undefined);
  readonly #said = this.prop("");
  readonly #id = uid("aster-field-selection");

  get model(): FieldSelectionModel { return this.#model.value; }
  set model(value: FieldSelectionModel) { this.#model.value = value; }
  get source(): FieldSelectionSource | undefined { return this.model.source; }
  set source(value: FieldSelectionSource | undefined) { this.model.source = value; }
  get value(): readonly string[] { return this.model.value; }
  set value(value: readonly string[]) { this.model.value = value; }
  get filter(): FieldSelectionFilter { return this.model.filter; }
  set filter(value: FieldSelectionFilter) { this.model.filter = value; }
  get search(): string { return this.model.search; }
  set search(value: string) { this.model.search = value; }
  get maxDepth(): number { return this.model.maxDepth; }
  set maxDepth(value: number) { this.model.maxDepth = value; }
  get policy(): Readonly<Record<string, FieldSelectionPolicy>> { return this.model.policy; }
  set policy(value: Readonly<Record<string, FieldSelectionPolicy>>) { this.model.policy = value; }
  get relationships(): FieldSelectionRelationships { return this.model.relationships; }
  set relationships(value: FieldSelectionRelationships) { this.model.relationships = value; }
  get offered(): FieldSelectionOffered | undefined { return this.model.offered; }
  set offered(value: FieldSelectionOffered | undefined) { this.model.offered = value; }
  /** `{ search?, filter? }`: hide the search box or the All / Direct / Related choice. */
  get chrome(): Readonly<FieldSelectionChrome> { return this.#chrome.value; }
  set chrome(value: Readonly<FieldSelectionChrome>) { this.#chrome.value = validateFieldSelectionChrome(value); }
  get label(): string { return this.#label.value ?? FIELD_SELECTION_TEXT.text(this, "label"); }
  set label(value: string) { this.#label.value = value; }

  /** Focuses the search box, or the tree when search is hidden. */
  override focus(options?: FocusOptions): void {
    (this.querySelector<HTMLElement>('input[type="search"]') ?? this.querySelector<HTMLElement>('[role="tree"]'))?.focus(options);
  }

  protected render(): View {
    const model = this.model;
    model.messages = messagesOf(this);
    const text = (key: Parameters<typeof FIELD_SELECTION_TEXT.text>[1], params?: Parameters<typeof FIELD_SELECTION_TEXT.text>[2]) => FIELD_SELECTION_TEXT.text(this, key, params);
    const label = this.label;
    const chrome = this.chrome;
    const selected = model.value;
    const rows = model.rows;
    const drop = this.#drop.value;
    const active = rows.find(row => row.path === this.#active.value) ?? [...rows].reverse().find(row => this.#active.value?.startsWith(`${row.path}/`) && (row.branch || row.attached)) ?? rows[0];
    const rowId = (path: string) => `${this.#id}-row-${encodeURIComponent(path)}`;
    // A row's parent is the branch or the foreign-key row whose relationship holds it.
    const holders = new Map<string, FieldSelectionRow>();
    for (const row of rows) holders.set(row.attached?.path ?? row.path, row);
    const parent = (row: FieldSelectionRow | undefined): FieldSelectionRow | undefined => {
      if (!row || row.depth === 0) return undefined;
      const slash = row.path.lastIndexOf("/");
      const holder = slash < 0 ? undefined : holders.get(row.path.slice(0, slash));
      return holder && (holder.branch || holder.attached) ? holder : undefined;
    };
    const groups = new Map<string, FieldSelectionRow[]>();
    for (const row of rows) {
      const key = parent(row)?.path ?? "";
      const siblings = groups.get(key) ?? [];
      siblings.push(row); groups.set(key, siblings);
    }
    const positions = new Map<string, { index: number; size: number }>();
    for (const siblings of groups.values()) siblings.forEach((row, index) => positions.set(row.path, { index: index + 1, size: siblings.length }));
    const expandable = (row: FieldSelectionRow) => row.branch ? !row.reason : !!row.attached;
    const expanded = (row: FieldSelectionRow) => row.branch ? row.expanded : !!row.attached?.expanded;
    const toggle = (row: FieldSelectionRow) => { if (expandable(row)) model.toggle(row.attached?.path ?? row.path); };
    const moveTo = (index: number) => {
      const row = rows[Math.max(0, Math.min(rows.length - 1, index))];
      if (!row) return;
      this.#active.value = row.path;
      queueMicrotask(() => document.getElementById(rowId(row.path))?.firstElementChild?.scrollIntoView({ block: "nearest" }));
    };
    const reasonId = (path: string, action: string) => `${this.#id}-${action}-${encodeURIComponent(path)}`;
    const tree = () => this.querySelector<HTMLElement>('[role="tree"]');
    const notify = (changed: boolean) => {
      if (!changed) return;
      const focused = document.activeElement;
      this.emit("value-change", model.change, { cancelable: false });
      queueMicrotask(() => {
        if (focused instanceof HTMLElement && (!focused.isConnected || focused.matches(":disabled"))) this.focus();
      });
    };
    const said = (path: string) => {
      const group = model.group(path);
      this.#said.value = text("position", { label: model.selected.find(field => field.path === path)?.label ?? path, position: group.indexOf(path) + 1, total: group.length });
    };
    const move = (row: FieldSelectionRow, direction: -1 | 1) => {
      const changed = model.move(row.path, direction);
      if (changed) said(row.path);
      else this.#said.value = model.moveReason(row.path, direction) ?? "";
      notify(changed);
      if (changed) queueMicrotask(() => document.getElementById(rowId(row.path))?.firstElementChild?.scrollIntoView({ block: "nearest" }));
    };
    /** The row's own line, without the group of children an expanded row holds. */
    const line = (path: string) => document.getElementById(rowId(path))?.querySelector<HTMLElement>(":scope > .aster-field-selection-row") ?? null;
    const drag = (event: PointerEvent, row: FieldSelectionRow) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      const list = tree()!;
      const touch = holds(event);
      const others = model.group(row.path).filter(path => path !== row.path);
      let before: string | undefined;
      let after: string | undefined;
      let outside = false;
      pressDrag(event, { distance: 4, vertical: true, capture: event.currentTarget as HTMLElement, escape: true }, {
        lift: () => { this.#active.value = row.path; this.#said.value = text("pickedUp", { label: row.label }); },
        move: (x, y) => {
          // Only shown neighbours count; the drop lands next to one of them by identity.
          const shown = others.filter(path => line(path));
          const above = shown.filter(path => { const box = line(path)!.getBoundingClientRect(); return box.top + box.height / 2 < y; });
          before = shown[above.length];
          after = above.at(-1);
          const box = list.getBoundingClientRect();
          outside = touch && (x < box.left || x > box.right || y < box.top - 24 || y > box.bottom + 24);
          this.#drop.value = shown.length ? { path: row.path, before } : undefined;
        },
        end: dropped => {
          this.#drop.value = undefined;
          const index = before !== undefined ? others.indexOf(before) : after !== undefined ? others.indexOf(after) + 1 : -1;
          if (dropped && !outside && index >= 0 && model.moveTo(row.path, index)) { said(row.path); notify(true); }
          else this.#said.value = text("notMoved", { label: row.label });
        },
      });
    };
    /** One treeitem; an expanded one holds its children in a group, as the treeview pattern requires. */
    const item = (row: FieldSelectionRow): View => {
      const reason = row.branch ? row.reason : model.selectionReason(row.path);
      const chosen = !row.branch && selected.includes(row.path);
      const moveRefusal = chosen ? model.policy[row.path]?.move : undefined;
      // While a search or filter hides rows, moves wait; the handle says why without adding text to every row.
      const waiting = chosen && moveRefusal === undefined && (model.search.trim() !== "" || model.filter !== "all") ? text("clearSearchToReorder") : undefined;
      const position = positions.get(row.path)!;
      const count = row.branch ? row.selectedCount : row.attached?.selectedCount ?? 0;
      const children = expanded(row) ? groups.get(row.path) ?? [] : [];
      // A refusal disables the row only when it leaves nothing to do there: no tick, no expansion, no move.
      const inert = row.branch ? reason !== undefined : reason !== undefined && !chosen && !row.attached;
      const describedBy = [reason !== undefined ? reasonId(row.path, "available") : "", moveRefusal !== undefined ? reasonId(row.path, "move") : ""].filter(Boolean).join(" ");
      return html`<li data-path=${row.path} id=${rowId(row.path)} role="treeitem"
        aria-level=${row.depth + 1} aria-posinset=${position.index} aria-setsize=${position.size}
        aria-expanded=${expandable(row) || row.branch ? String(expanded(row)) : nothing}
        aria-checked=${row.branch ? nothing : String(chosen)}
        aria-disabled=${inert ? "true" : nothing}
        aria-keyshortcuts=${chosen ? "Alt+ArrowUp Alt+ArrowDown" : nothing}
        aria-label=${count ? text("labelSelected", { label: row.label, count }) : row.label} title=${row.label} ?data-active=${active?.path === row.path}
        ?data-dragging=${drop?.path === row.path} ?data-drop-before=${drop?.before === row.path}
        aria-describedby=${describedBy || nothing}>
        <div class="aster-field-selection-row" ${styles({ "--aster-field-depth": row.depth })}
          @pointerdown=${(event: PointerEvent) => { event.preventDefault(); tree()?.focus({ preventScroll: true }); }}
          @click=${(event: MouseEvent) => {
            this.#active.value = row.path;
            if (row.branch) toggle(row);
            else if (!(event.target instanceof Element && event.target.closest("label, .aster-field-selection-expand, .aster-field-selection-handle"))) notify(model.select(row.path, !chosen));
          }}>
          ${row.branch ? html`<span class="aster-field-selection-handle-space" aria-hidden="true"></span>` : chosen
            ? html`<span class="aster-field-selection-handle" aria-hidden="true" ?data-disabled=${moveRefusal !== undefined || waiting !== undefined}
                title=${moveRefusal ?? waiting ?? text("dragHint")}
                @pointerdown=${(event: PointerEvent) => { tree()?.focus({ preventScroll: true }); if (moveRefusal === undefined && waiting === undefined) drag(event, row); }}>${GRIP}</span>`
            : html`<span class="aster-field-selection-handle-space" aria-hidden="true"></span>`}
          ${row.branch ? html`<span class="aster-field-selection-chevron" aria-hidden="true">${CHEVRON}</span>`
            : row.attached ? html`<span class="aster-field-selection-chevron aster-field-selection-expand" aria-hidden="true"
                title=${text(row.attached.expanded ? "hideRelated" : "showRelated")}
                @click=${() => { this.#active.value = row.path; toggle(row); }}>${CHEVRON}</span>`
            : html`<span class="aster-field-selection-chevron" aria-hidden="true"></span>`}
          ${row.branch ? html`<span class="aster-field-selection-branch">
            <span class="aster-field-selection-name">${row.localLabel}</span>
            <span class="aster-field-selection-hint">${text(row.collection ? "toMany" : "toOne")}</span>
            ${row.selectedCount ? html`<span class="aster-field-selection-count">${text("selectedCount", { count: row.selectedCount })}</span>` : nothing}
          </span>` : html`<label><input type="checkbox" tabindex="-1" aria-hidden="true" aria-label=${row.label}
              .checked=${chosen} ?disabled=${reason !== undefined}
              @focus=${() => tree()?.focus({ preventScroll: true })}
              @change=${(event: Event) => {
                const input = event.target as HTMLInputElement;
                tree()?.focus({ preventScroll: true });
                const changed = model.select(row.path, input.checked);
                // A refused change leaves the box showing the model's state.
                if (!changed) input.checked = model.value.includes(row.path);
                notify(changed);
              }}>
            <span class="aster-field-selection-name">${row.localLabel}</span></label>
            ${row.attached?.selectedCount ? html`<span class="aster-field-selection-count">${text("selectedCount", { count: row.attached.selectedCount })}</span>` : nothing}`}
          ${reason !== undefined ? html`<small id=${reasonId(row.path, "available")}>${reason}</small>` : nothing}
          ${moveRefusal !== undefined ? html`<small id=${reasonId(row.path, "move")}>${moveRefusal}</small>` : nothing}
        </div>
        ${children.length ? html`<ul role="group">${each(children, (child) => child.path, (child) => item(child))}</ul>` : nothing}
      </li>`;
    };
    const search = chrome.search !== false;
    return html`<section class="aster-field-selection" aria-labelledby=${`${this.#id}-title`}>
      <h3 id=${`${this.#id}-title`}>${label}</h3>
      ${search || chrome.filter !== false ? html`<div class="aster-field-selection-tools">
        ${search ? html`<label>${text("searchFields")}<input type="search" .value=${live(model.search)}
          @input=${(event: Event) => { model.search = (event.target as HTMLInputElement).value; }}></label>` : nothing}
        ${chrome.filter !== false ? html`<div class="aster-field-selection-filter"><span>${text("show")}</span><aster-choice .label=${text("show")} .value=${model.filter}
          .options=${[{ value: "all", label: text("allFields") }, { value: "direct", label: text("directFields") }, { value: "related", label: text("relatedFields") }]}
          @change=${(event: CustomEvent<FieldSelectionFilter>) => { event.stopPropagation(); model.filter = event.detail; }}></aster-choice></div>` : nothing}
      </div>` : nothing}
      ${search ? html`<p class="aster-field-selection-hint">${text("expandHint")}</p>` : nothing}
      <ul class="aster-field-selection-available" role="tree" tabindex=${rows.length ? 0 : -1} aria-labelledby=${`${this.#id}-title`}
        aria-multiselectable="true" aria-activedescendant=${active ? rowId(active.path) : nothing} ?data-drop-end=${drop !== undefined && drop.before === undefined}
        @keydown=${(event: KeyboardEvent) => {
          if (!active || event.ctrlKey || event.metaKey) return;
          this.#active.value = active.path;
          const index = rows.indexOf(active);
          if (event.altKey) {
            if ((event.key === "ArrowUp" || event.key === "ArrowDown") && selected.includes(active.path)) { event.preventDefault(); move(active, event.key === "ArrowUp" ? -1 : 1); }
            return;
          }
          switch (event.key) {
            case "ArrowDown": event.preventDefault(); moveTo(index + 1); break;
            case "ArrowUp": event.preventDefault(); moveTo(index - 1); break;
            case "Home": event.preventDefault(); moveTo(0); break;
            case "End": event.preventDefault(); moveTo(rows.length - 1); break;
            case "ArrowRight":
            case "ArrowLeft":
              event.preventDefault();
              if (inlineStep(event.key, event.currentTarget as Element) === 1) {
                if (!expandable(active)) break;
                if (!expanded(active)) toggle(active);
                else if (parent(rows[index + 1])?.path === active.path) moveTo(index + 1);
              } else if (expandable(active) && expanded(active)) toggle(active);
              else { const ancestor = parent(active); if (ancestor) moveTo(rows.indexOf(ancestor)); }
              break;
            case " ":
              event.preventDefault();
              if (!active.branch) notify(model.select(active.path, !selected.includes(active.path)));
              break;
            case "Enter":
              if (expandable(active)) { event.preventDefault(); toggle(active); }
              break;
          }
        }}>
        ${each(groups.get("") ?? [], (row) => row.path, (row) => item(row))}
      </ul>
      ${rows.length ? nothing : html`<p class="aster-field-selection-hint">${text("noMatch")}</p>`}
      <span class="aster-sr-only" role="status">${this.#said.value}</span>
    </section>`;
  }
}

define("aster-field-selection", FieldSelection);

declare global {
  interface HTMLElementTagNameMap {
    "aster-field-selection": FieldSelection;
  }
}
