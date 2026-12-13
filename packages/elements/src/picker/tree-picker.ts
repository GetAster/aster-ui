import { signal } from "@preact/signals-core";
import { inlineStep } from "../base/direction.ts";
import { keyFromText, keyText, type Field as FieldMeta, type KeyText, type Tree, type TreeRow, type Value } from "@getaster/data";
import { html, nothing } from "lit-html";
import { live } from "lit-html/directives/live.js";
import { actionIcons } from "../action-icons.ts";
import { define, type View } from "../base/element.ts";
import { BoundField, type ControlContext } from "../field/bound-field.ts";
import { fieldActionButton, fieldActions, validateFieldActions, type FieldAction } from "../field/actions.ts";
import { anchorName, anchorPlace, openWhen } from "../overlay/anchor.ts";
import { styles } from "../base/styles.ts";
import { TreeChoices } from "./tree-choices.ts";
import { PICKER_TEXT } from "./text.ts";

const SEARCH_DELAY = 200;
const CHEVRON = html`<svg class="aster-picker-chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.8 5 6.8l3-3"/></svg>`;

/**
 * A combobox whose popup is a tree (APG editable combobox, `aria-haspopup`
 * tree): for choosing one node of a hierarchy where names repeat across
 * branches. The closed control shows the chosen node's name with its path
 * under it. Opening reveals the chosen node; typing filters the tree to the
 * matches and the folders leading to them.
 *
 * Keyboard: ↓/↑ open and move, Home/End go to the first and last row, → opens
 * a folder or moves into it, ← closes it or moves to its parent, Enter
 * chooses (or opens a folder that can't be chosen), Escape closes and
 * restores the text. ←/→ move the caret instead until ↓/↑ have moved in the
 * tree since the last typing. Focus stays in the input; the active row is
 * its `aria-activedescendant`.
 */
export class TreePicker extends BoundField {
  readonly #options = this.prop<TreeChoices | undefined>(undefined);
  readonly #placeholder = this.prop("");
  readonly #clearable = this.prop(false);
  readonly #actions = this.prop<readonly FieldAction[]>([]);
  readonly #open = this.prop(false);
  readonly #query = this.prop<string | undefined>(undefined);
  readonly #active = this.prop<KeyText | undefined>(undefined);
  /** The typed text the tree's filter follows, after a pause. */
  readonly #search = signal("");
  readonly #tree = this.prop<Tree | undefined>(undefined);
  #treeFor: TreeChoices | undefined;
  #navigating = false;
  #searchTimer: ReturnType<typeof setTimeout> | undefined;

  get options(): TreeChoices | undefined {
    return this.#options.value;
  }
  set options(v: TreeChoices | undefined) {
    this.#options.value = v;
  }
  get placeholder(): string {
    return this.#placeholder.value;
  }
  set placeholder(v: string) {
    this.#placeholder.value = v;
  }
  get clearable(): boolean {
    return this.#clearable.value;
  }
  set clearable(v: boolean) {
    this.#clearable.value = v;
  }
  get actions(): readonly FieldAction[] {
    return this.#actions.value;
  }
  set actions(v: readonly FieldAction[]) {
    validateFieldActions(v);
    this.#actions.value = v;
  }

  override focus(options?: FocusOptions): void {
    this.querySelector("input")?.focus(options);
  }

  override disconnectedCallback(): void {
    this.#close();
    this.#tree.peek()?.dispose();
    this.#tree.value = undefined;
    this.#treeFor = undefined;
    super.disconnectedCallback();
  }

  protected override describe(_meta: FieldMeta | undefined, value: Value | undefined): string {
    const source = this.#options.peek();
    const record = source?.record(value ?? null)?.value;
    if (!source || !record) return value === null || value === undefined ? "" : String(value);
    const trail = source.trail(record);
    return trail.length ? `${source.text(record)} in ${trail.join(", ")}` : source.text(record);
  }

  protected control(c: ControlContext): View {
    const source = this.#options.value;
    const disabled = !c.state.enabled;
    const editable = !disabled && !c.state.readOnly;
    const open = this.#open.value && editable;
    const canClear = this.#clearable.value && editable && c.meta?.nullable === true && c.value != null;
    const query = this.#query.value;
    const current = source?.record(c.value ?? null)?.value;
    const label = current && source ? source.text(current) : c.value === null || c.value === undefined ? "" : String(c.value);
    const trail = current && source ? source.trail(current) : [];
    const tree = open ? this.#tree.value : undefined;
    const rows = tree?.rows.value ?? [];
    const activeKey = this.#active.value;
    const typed = query?.trim() ?? "";
    // Until a row is made active, the first match that can be chosen is.
    const first = (r: TreeRow) => {
      const e = r.key === undefined ? undefined : tree?.entity(r.key);
      return e !== undefined && source!.canChoose(e) && (!typed || source!.matches(e, typed));
    };
    const active = activeKey === undefined ? rows.findIndex(first) : rows.findIndex((r) => r.key === activeKey);
    const treeId = `${c.id}-tree`;
    const rowId = (key: KeyText) => `${c.id}-node-${encodeURIComponent(key)}`;
    const trailId = `${c.id}-trail`;
    const describedBy = [c.describedBy, trail.length ? trailId : ""].filter(Boolean).join(" ") || undefined;
    const activeRow = active < 0 ? undefined : rows[active];

    const moveTo = (i: number) => {
      const row = rows[Math.max(0, Math.min(rows.length - 1, i))];
      if (!row?.key) return;
      this.#active.value = row.key;
      this.#navigating = true;
      requestAnimationFrame(() => this.querySelector(`#${CSS.escape(rowId(row.key!))}`)?.scrollIntoView({ block: "nearest" }));
    };
    const choose = (row: TreeRow | undefined) => {
      if (!row?.key || !source || !tree) return;
      const entity = tree.entity(row.key);
      if (!entity) return;
      if (!source.canChoose(entity)) {
        if (row.folder !== false) void tree.toggle(row.key);
        return;
      }
      this.write(keyFromText(row.key)[0] ?? null);
      this.#close();
    };
    const searching = PICKER_TEXT.text(this, "searching");
    const status = !tree
      ? ""
      : tree.tooBroad.value
        ? PICKER_TEXT.text(this, "tooManyMatches")
        : tree.searching.value || this.#search.value.trim() !== typed
          ? searching
          : typed && rows.length === 0
            ? PICKER_TEXT.text(this, "nothingMatches", { query: typed })
            : "";

    return html`<div class="aster-picker aster-tree-picker">
      <div class="aster-field aster-tree-picker-field" data-ring-owner ${styles(anchorName(c.id))}>
        <input id=${c.id} role="combobox" .value=${live(query ?? label)}
          aria-label=${this.labelled ? nothing : c.label}
          placeholder=${this.#placeholder.value || (c.meta?.nullable ? PICKER_TEXT.text(this, "none") : PICKER_TEXT.text(this, "choose"))}
          aria-haspopup="tree" aria-expanded=${open ? "true" : "false"} aria-controls=${treeId} aria-autocomplete="list"
          aria-activedescendant=${open && activeRow?.key ? rowId(activeRow.key) : nothing}
          aria-required=${c.state.required ? "true" : nothing}
          aria-invalid=${c.invalid ? "true" : nothing}
          aria-describedby=${describedBy ?? nothing}
          ?readonly=${c.state.readOnly} ?disabled=${disabled}
          autocomplete="off" data-op-ignore spellcheck="false"
          @input=${(e: InputEvent) => {
            if (!disabled) this.#type((e.target as HTMLInputElement).value);
          }}
          @click=${(e: MouseEvent) => {
            if (disabled || c.state.readOnly) return;
            if (this.#open.peek()) return this.#close();
            this.#show();
            (e.target as HTMLInputElement).select();
          }}
          @focus=${(e: FocusEvent) => (e.target as HTMLInputElement).select()}
          @blur=${() => queueMicrotask(() => {
            if (!this.contains(this.ownerDocument.activeElement)) this.#close();
          })}
          @keydown=${(e: KeyboardEvent) => {
            if (c.state.readOnly || disabled) return;
            const isOpen = this.#open.peek();
            switch (e.key) {
              case "ArrowDown":
              case "ArrowUp":
                e.preventDefault();
                if (!isOpen) return this.#show();
                return moveTo(active < 0 ? 0 : active + (e.key === "ArrowDown" ? 1 : -1));
              case "Home":
              case "End":
                if (!isOpen || !this.#navigating) return;
                e.preventDefault();
                return moveTo(e.key === "Home" ? 0 : rows.length - 1);
              case "ArrowRight":
              case "ArrowLeft": {
                if (!isOpen || !this.#navigating || !activeRow?.key || !tree) return;
                if (inlineStep(e.key, e.currentTarget as Element) === 1) {
                  if (!activeRow.folder) return;
                  e.preventDefault();
                  if (!activeRow.open) return void tree.expand(activeRow.key);
                  return moveTo(active + 1);
                }
                e.preventDefault();
                if (activeRow.open) return tree.collapse(activeRow.key);
                const parent = rows.findIndex((r) => r.key === activeRow.parent);
                return parent >= 0 ? moveTo(parent) : undefined;
              }
              case "Enter":
                if (!isOpen) return;
                e.preventDefault();
                return choose(activeRow);
              case "Escape":
                if (!isOpen) return;
                e.preventDefault();
                e.stopPropagation();
                return this.#close();
            }
          }}>
        ${fieldActions(this.#actions.value, disabled, (opener) => ({
          value: this.model?.values.peek()[this.field],
          text: this.querySelector("input")?.value ?? "",
          opener,
        }))}
        ${canClear ? fieldActionButton({
          label: PICKER_TEXT.text(this, "clear", { label: c.label }), icon: actionIcons.cancel,
          run: () => {
            this.#close();
            this.write(null);
            this.focus();
          },
        }) : nothing}
        ${fieldActionButton({
          label: PICKER_TEXT.text(this, open ? "close" : "open", { label: c.label }), icon: CHEVRON, tabIndex: -1,
          controls: treeId, expanded: open, disabled: !editable || !source,
          run: () => {
            this.focus();
            if (this.#open.peek()) this.#close();
            else this.#show();
          },
        })}
      </div>
      ${trail.length
        ? html`<p class="aster-tree-picker-trail" id=${trailId}><span class="aster-sr-only">${PICKER_TEXT.text(this, "trailPrefix")}</span>${trail.map(
            (name, i) => html`${i ? html`<span aria-hidden="true"> › </span><span class="aster-sr-only">, </span>` : nothing}${name}`,
          )}</p>`
        : nothing}
      <div class="aster-picker-list aster-popover aster-tree-picker-list" popover="manual" ${openWhen(open)} ${styles(anchorPlace(c.id))}
        id=${treeId} role="tree" aria-label=${c.label} aria-busy=${status === searching ? "true" : nothing}>
        ${rows.map((row, i) => this.#row(row, i === active, c.value, typed, rowId, choose))}
        ${status || (tree && rows.length === 0) ? html`<div class="aster-picker-empty" role="none">${status || PICKER_TEXT.text(this, "noChoices")}</div>` : nothing}
      </div>
      <div class="aster-sr-only" role="status">${open && status !== searching ? status : ""}</div>
    </div>`;
  }

  #row(row: TreeRow, active: boolean, chosen: Value | undefined, typed: string, rowId: (key: KeyText) => string, choose: (row: TreeRow) => void): View {
    const source = this.#options.peek()!;
    const tree = this.#tree.peek()!;
    const indent = styles({ "--level": row.level });
    if (!row.key) {
      // A row not loaded yet: ask for its page.
      queueMicrotask(() => void row.collection.ensure(row.index, row.index + row.collection.pageSize).catch(() => {}));
      return html`<div class="aster-tree-option" role="none" ${indent}><span class="aster-tree-option-twisty"></span>${PICKER_TEXT.text(this, "loading")}</div>`;
    }
    const key = row.key;
    const entity = tree.entity(key);
    const can = entity ? source.canChoose(entity) : false;
    const selected = chosen !== null && chosen !== undefined && keyText([chosen]) === key;
    const toggle = (e: MouseEvent) => {
      e.stopPropagation();
      void tree.toggle(key);
    };
    return html`<div class="aster-tree-option" role="treeitem" id=${rowId(key)} ${indent}
      aria-level=${row.level} aria-posinset=${row.position} aria-setsize=${row.siblings}
      aria-expanded=${row.folder === false || (row.folder === undefined && can) ? nothing : row.open ? "true" : "false"}
      aria-selected=${selected ? "true" : "false"}
      ?data-active=${active} ?data-group=${!can} ?data-context=${typed !== "" && entity !== undefined && !source.matches(entity, typed)}
      @pointerdown=${(e: PointerEvent) => e.preventDefault()}
      @click=${() => {
        this.#active.value = key;
        choose(row);
      }}>
      <span class="aster-tree-option-twisty" @click=${row.folder === false ? nothing : toggle}>
        ${row.folder === false || (row.folder === undefined && can) ? nothing : html`<svg viewBox="0 0 10 10" aria-hidden="true" data-mirror><path d="M3.8 2 6.8 5l-3 3"/></svg>`}
      </span>${entity ? source.text(entity) : ""}
    </div>`;
  }

  #ensureTree(): Tree | undefined {
    const source = this.#options.peek();
    if (!source) return undefined;
    if (this.#treeFor !== source) {
      this.#tree.peek()?.dispose();
      this.#tree.value = source.tree(this.#search);
      this.#treeFor = source;
    }
    return this.#tree.peek();
  }

  #show(): void {
    if (this.#open.peek()) return;
    const tree = this.#ensureTree();
    if (!tree) return;
    this.#open.value = true;
    this.#navigating = false;
    const value = this.model?.values.peek()[this.field];
    if (value === null || value === undefined) {
      this.#active.value = undefined;
      return;
    }
    const key = keyText([value]);
    this.#active.value = key;
    void tree.reveal(key).then(() => {
      if (this.#active.peek() === key) this.querySelector(`[aria-selected="true"]`)?.scrollIntoView({ block: "nearest" });
    });
  }

  #type(text: string): void {
    this.#query.value = text;
    this.#active.value = undefined;
    this.#navigating = false;
    this.#show();
    clearTimeout(this.#searchTimer);
    this.#searchTimer = setTimeout(() => (this.#search.value = text.trim()), SEARCH_DELAY);
  }

  #close(): void {
    clearTimeout(this.#searchTimer);
    this.#open.value = false;
    this.#query.value = undefined;
    this.#search.value = "";
    this.#navigating = false;
  }
}

define("aster-tree-picker", TreePicker);
