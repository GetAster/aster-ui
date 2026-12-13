import type { ReadonlySignal } from "@preact/signals-core";
import { html, nothing, type TemplateResult } from "lit-html";
import { AsterElement, define, uid, type View } from "../base/element.ts";
import { isRtl } from "../base/direction.ts";
import { anchorName, anchorPlace, openWhen } from "../overlay/anchor.ts";
import { styles } from "../base/styles.ts";
import { inlineStep } from "../base/direction.ts";
import { ariaKeyshortcuts, hasMenuIcons } from "./config.ts";

/** An entry of a menu. Without a `kind` it's an action. */
export type MenuItem =
  | { readonly kind?: "action"; readonly label: string; readonly run: () => void; readonly disabled?: string; readonly icon?: View; readonly shortcut?: string }
  | { readonly kind: "link"; readonly label: string; readonly href: string; readonly activate?: (event: MouseEvent) => void; readonly icon?: View; readonly shortcut?: string }
  | { readonly kind: "check" | "radio"; readonly label: string; readonly checked: boolean; readonly run: () => void; readonly icon?: View; readonly shortcut?: string }
  | { readonly kind: "submenu"; readonly label: string; readonly items: readonly MenuItem[]; readonly icon?: View; readonly shortcut?: string }
  | { readonly kind: "group"; readonly label: string; readonly items: readonly MenuItem[] }
  | { readonly kind: "separator" };

type Focusable = Exclude<MenuItem, { kind: "separator" } | { kind: "group" }>;
type Direction = "auto" | "start" | "end";

/**
 * A menu in the top layer (Popover API), following the APG menu pattern: it
 * opens at a point (a context menu) or against an element, focuses its
 * first item, and moves with the arrows, Home, End and type-ahead. the arrow toward the inline end (→ in left-to-right text) opens a
 * submenu and the opposite arrow closes it; check and radio items toggle in place. Escape
 * closes one level, a press outside or focus leaving closes all, and focus
 * returns to the opener. Disabled items stay focusable and say why.
 *
 * The popovers are manual because an auto popover opened from `contextmenu`
 * is dismissed by the same click's pointer-up in some engines. A menu opened
 * at a point writes only the point; one opened against an element, and every
 * submenu, is placed by CSS anchor positioning and flips at the edges.
 */
export class Menu extends AsterElement {
  readonly #items = this.prop<readonly MenuItem[]>([]);
  readonly #label = this.prop("");
  /** The open submenus: indexes into each level's focusable items. */
  readonly #path = this.prop<readonly number[]>([]);
  readonly #open = this.prop(false);
  readonly #anchor = this.prop<string | undefined>(undefined);
  /** Check and radio marks changed since the menu opened; items keep the state they were given. */
  readonly #marks = this.prop<ReadonlyMap<MenuItem, boolean>>(new Map());
  readonly #showIcons = this.prop(true);
  readonly #showShortcuts = this.prop(true);
  readonly #submenuDirection = this.prop<Direction>("auto");
  readonly #autoDismiss = this.prop(true);
  readonly #emptyMessage = this.prop("");
  readonly #id = uid("aster-menu");
  #opener: HTMLElement | null = null;
  /** The item to focus once its menu has rendered and its popover is open. */
  #focusNext: { readonly depth: number; readonly index: number } | undefined;
  #stop: (() => void) | undefined;

  /** Whether items with an `icon` draw it. Default `true`; an icon column appears only when one is set. */
  get showIcons(): boolean { return this.#showIcons.value; }
  set showIcons(v: boolean) { this.#showIcons.value = v === true; }

  /** Whether items with a `shortcut` show its hint. Default `true`. */
  get showShortcuts(): boolean { return this.#showShortcuts.value; }
  set showShortcuts(v: boolean) { this.#showShortcuts.value = v === true; }

  /** Where a submenu opens: `"auto"` flips at the edges (default), `"end"` or `"start"` fixes the side. */
  get submenuDirection(): "auto" | "start" | "end" { return this.#submenuDirection.value; }
  set submenuDirection(v: "auto" | "start" | "end") {
    if (v !== "auto" && v !== "start" && v !== "end") throw new TypeError('submenuDirection must be "auto", "start" or "end"');
    this.#submenuDirection.value = v;
  }

  /** Whether choosing an action closes the menu. Default `true`. */
  get autoDismiss(): boolean { return this.#autoDismiss.value; }
  set autoDismiss(v: boolean) { this.#autoDismiss.value = v === true; }

  /** Text shown when the menu has nothing to choose. Default `""`: nothing is drawn. */
  get emptyMessage(): string { return this.#emptyMessage.value; }
  set emptyMessage(v: string) {
    if (typeof v !== "string") throw new TypeError("emptyMessage must be a string");
    this.#emptyMessage.value = v;
  }

  /** Whether the menu is open. Bind it to the opener, such as `button.expanded = menu.opened`. */
  get opened(): ReadonlySignal<boolean> { return this.#open; }

  /** Opens at a point, such as a right-click. */
  openAt(point: { x: number; y: number }, items: readonly MenuItem[], label: string, opener: HTMLElement | null): void {
    this.style.setProperty("--menu-x", `${point.x}px`);
    this.style.setProperty("--menu-y", `${point.y}px`);
    this.#show(items, label, opener, undefined);
  }

  /** Opens against `anchor`, below it, flipping at the edges; focus returns to `opener`. */
  openFrom(anchor: HTMLElement, items: readonly MenuItem[], label: string, opener: HTMLElement = anchor): void {
    const name = `${this.#id}-anchor`;
    anchor.style.setProperty("anchor-name", `--${name}`);
    this.#show(items, label, opener, name);
  }

  /**
   * Replaces the items of the open menu, and its label if given, without
   * reopening it. Focus stays on the item that had it when the same item
   * object is in the new items, and otherwise moves to the menu itself. Open
   * submenus stay open while their item remains. Does nothing when closed.
   */
  replaceItems(items: readonly MenuItem[], label: string = this.#label.peek()): void {
    if (!this.#open.peek()) return;
    if (items === this.#items.peek() && label === this.#label.peek()) return;
    const oldPath = this.#path.peek();
    const oldLevels = levelsOf(this.#items.peek(), oldPath);
    const active = document.activeElement as HTMLElement | null;
    let focused: { readonly depth: number; readonly item: Focusable | undefined } | undefined;
    if (active && this.contains(active)) {
      const depth = Number(active.closest<HTMLElement>(".aster-menu[data-depth]")?.dataset.depth ?? 0);
      focused = { depth, item: oldLevels[depth]?.[this.#level(depth).indexOf(active)] };
    }
    const path: number[] = [];
    for (const [depth, index] of oldPath.entries()) {
      const parent = oldLevels[depth]?.[index];
      const at = parent ? levelsOf(items, path).at(-1)!.indexOf(parent) : -1;
      if (at < 0) break;
      path.push(at);
    }
    this.#items.value = items;
    this.#label.value = label;
    this.#path.value = path;
    if (focused) {
      // Rendering reuses item elements by position, so focus is always placed again.
      const depth = Math.min(focused.depth, path.length);
      const index = depth === focused.depth && focused.item ? levelsOf(items, path)[depth]!.indexOf(focused.item) : -1;
      this.#focusNext = { depth, index };
    }
  }

  close(): void {
    if (!this.#open.peek()) return;
    this.#open.value = false;
    this.#path.value = [];
    this.#closed();
  }

  protected render(): View {
    if (!this.#open.value) return nothing;
    const path = this.#path.value;
    const levels: { items: readonly MenuItem[]; label: string }[] = [{ items: this.#items.value, label: this.#label.value }];
    for (const index of path) {
      const parent = focusables(levels.at(-1)!.items)[index];
      if (parent?.kind !== "submenu") break;
      levels.push({ items: parent.items, label: parent.label });
    }
    const anchored = this.#anchor.value;
    const direction = this.#submenuDirection.value;
    const icons = this.#showIcons.value;
    const shortcuts = this.#showShortcuts.value;
    return html`${levels.map((level, depth) => {
      const place =
        depth > 0 ? anchorPlace(this.#itemId(depth - 1, path[depth - 1]!)) : anchored ? anchorPlace(anchored) : {};
      const items = focusables(level.items);
      const empty = items.length === 0;
      return html`<div class="aster-menu" popover="manual" role=${empty ? nothing : "menu"} aria-label=${empty ? nothing : level.label || nothing}
        data-depth=${depth} ?data-anchored=${depth > 0 || anchored !== undefined}
        data-submenu=${depth > 0 && direction !== "auto" ? direction : nothing}
        ${styles(place)} tabindex="-1" ${openWhen(true)}
        @keydown=${(e: KeyboardEvent) => this.#key(e, depth)}>
        ${empty ? this.#empty() : nothing}
        ${this.#entries(level.items, depth, { next: 0 }, icons && hasMenuIcons(items), shortcuts)}
      </div>`;
    })}`;
  }

  #empty(): View {
    const message = this.#emptyMessage.value;
    return message ? html`<div class="aster-menu-empty">${message}</div>` : nothing;
  }

  #entries(items: readonly MenuItem[], depth: number, counter: { next: number }, icons: boolean, shortcuts: boolean): TemplateResult[] {
    return items.map((item) => {
      if (item.kind === "separator") return html`<div role="separator" class="aster-menu-separator"></div>`;
      if (item.kind === "group") {
        const id = `${this.#id}-g${depth}-${counter.next}`;
        return html`<div role="group" aria-labelledby=${id}>
          <div class="aster-menu-heading" id=${id}>${item.label}</div>
          ${this.#entries(item.items, depth, counter, icons, shortcuts)}
        </div>`;
      }
      const index = counter.next++;
      const id = this.#itemId(depth, index);
      const expanded = this.#path.value[depth] === index;
      const enter = () => this.#hover(depth, index, item);
      const icon = icons ? html`<span class="aster-menu-icon" aria-hidden="true">${item.icon ?? nothing}</span>` : nothing;
      const shortcut = shortcuts && item.shortcut
        ? html`<span class="aster-menu-shortcut" aria-hidden="true">${item.shortcut}</span>`
        : nothing;
      const keys = shortcuts ? ariaKeyshortcuts(item.shortcut, isRtl(this)) : undefined;
      switch (item.kind) {
        case "link":
          return html`<a role="menuitem" tabindex="-1" id=${id} href=${item.href} aria-keyshortcuts=${keys ?? nothing} @pointerenter=${enter}
            @click=${(event: MouseEvent) => { if (this.#autoDismiss.peek()) this.close(); item.activate?.(event); }}><span class="aster-menu-mark" aria-hidden="true"></span>${icon}${item.label}${shortcut}</a>`;
        case "check":
        case "radio":
          {
            const checked = this.#marks.value.get(item) ?? item.checked;
            return html`<button type="button" role=${item.kind === "check" ? "menuitemcheckbox" : "menuitemradio"} tabindex="-1"
              id=${id} aria-checked=${checked ? "true" : "false"} aria-keyshortcuts=${keys ?? nothing} @pointerenter=${enter} @click=${() => this.#choose(item)}>
              <span class="aster-menu-mark" aria-hidden="true">${checked ? (item.kind === "check" ? "✓" : "•") : ""}</span>${icon}${item.label}${shortcut}</button>`;
          }
        case "submenu":
          return html`<button type="button" role="menuitem" tabindex="-1" id=${id} aria-haspopup="menu"
            aria-expanded=${expanded ? "true" : "false"} aria-keyshortcuts=${keys ?? nothing} ${styles(anchorName(id))}
            @pointerenter=${enter} @click=${() => this.#openSub(depth, index, true)}>
            <span class="aster-menu-mark" aria-hidden="true"></span>${icon}${item.label}${shortcut}<span class="aster-menu-more" aria-hidden="true">›</span></button>`;
        default:
          return html`<button type="button" role="menuitem" tabindex="-1" id=${id}
            aria-disabled=${item.disabled ? "true" : nothing} aria-keyshortcuts=${keys ?? nothing} title=${item.disabled ?? nothing}
            @pointerenter=${enter} @click=${() => this.#choose(item)}>
            <span class="aster-menu-mark" aria-hidden="true"></span>${icon}${item.label}${shortcut}</button>`;
      }
    });
  }

  #show(items: readonly MenuItem[], label: string, opener: HTMLElement | null, anchor: string | undefined): void {
    this.#items.value = items;
    this.#label.value = label;
    this.#opener = opener;
    this.#anchor.value = anchor;
    this.#path.value = [];
    this.#marks.value = new Map();
    this.#open.value = true;
    this.#focusNext = { depth: 0, index: 0 };
    this.#watchOutside();
  }

  protected override updated(): void {
    const next = this.#focusNext;
    if (!next) return;
    // After the popovers this render opened (they open in a microtask too).
    queueMicrotask(() => {
      const target = this.#level(next.depth)[next.index];
      this.#focusNext = undefined;
      if (target) target.focus();
      else this.#container(next.depth)?.focus();
    });
  }

  #itemId(depth: number, index: number): string {
    return `${this.#id}-${depth}-${index}`;
  }

  #level(depth: number): HTMLElement[] {
    const menu = this.querySelector<HTMLElement>(`.aster-menu[data-depth="${depth}"]`);
    return menu ? [...menu.querySelectorAll<HTMLElement>(':scope > [role^="menuitem"], :scope > [role="group"] > [role^="menuitem"]')] : [];
  }

  #container(depth: number): HTMLElement | null {
    return this.querySelector<HTMLElement>(`.aster-menu[data-depth="${depth}"]`);
  }

  #choose(item: Focusable): void {
    if (item.kind === "submenu" || item.kind === "link") return;
    if ((item.kind === undefined || item.kind === "action") && item.disabled) return;
    if (item.kind === "check" || item.kind === "radio") {
      const marks = new Map(this.#marks.peek());
      if (item.kind === "check") marks.set(item, !(marks.get(item) ?? item.checked));
      else for (const other of siblings(this.#items.peek(), item) ?? [item]) if (other.kind === "radio") marks.set(other, other === item);
      this.#marks.value = marks;
      item.run();
      return;
    }
    if (this.#autoDismiss.peek()) this.close();
    item.run();
  }

  #openSub(depth: number, index: number, focus: boolean): void {
    this.#path.value = [...this.#path.peek().slice(0, depth), index];
    if (focus) this.#focusNext = { depth: depth + 1, index: 0 };
  }

  /** Pointing at an item opens its submenu, or closes deeper ones. */
  #hover(depth: number, index: number, item: Focusable): void {
    const path = this.#path.peek();
    if (item.kind === "submenu") {
      if (path[depth] !== index) this.#openSub(depth, index, false);
    } else if (path.length > depth) {
      this.#path.value = path.slice(0, depth);
    }
    this.#level(depth)[index]?.focus();
  }

  #key(e: KeyboardEvent, depth: number): void {
    e.stopPropagation();
    const items = this.#level(depth);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const focus = (n: number) => {
      e.preventDefault();
      items[(n + items.length) % items.length]?.focus();
    };
    switch (e.key) {
      case "ArrowDown":
        return focus(i + 1);
      case "ArrowUp":
        return focus(i - 1);
      case "Home":
        return focus(0);
      case "End":
        return focus(items.length - 1);
      case "ArrowRight":
      case "ArrowLeft":
      case "Enter":
      case " ":
      case "Escape": {
        // Toward the inline end opens a submenu; toward the inline start (or Escape) closes one level.
        const step = inlineStep(e.key, this);
        if (step !== -1 && e.key !== "Escape") {
          const current = items[i];
          if (current?.getAttribute("aria-haspopup") === "menu") {
            e.preventDefault();
            this.#openSub(depth, i, true);
          } else if (step === 0) {
            e.preventDefault();
            current?.click();
          }
          return;
        }
        e.preventDefault();
        if (depth === 0) {
          if (e.key === "Escape") this.close();
          return;
        }
        {
          const parent = this.#path.peek()[depth - 1]!;
          this.#path.value = this.#path.peek().slice(0, depth - 1);
          this.#focusNext = { depth: depth - 1, index: parent };
        }
        return;
      }
      case "Tab":
        this.close();
        return;
      default: {
        if (e.key.length !== 1 || !/\S/.test(e.key)) return;
        const k = e.key.toLowerCase();
        for (let step = 1; step <= items.length; step++) {
          const n = (i + step) % items.length;
          if ((items[n]?.textContent ?? "").trim().toLowerCase().startsWith(k)) return focus(n);
        }
      }
    }
  }

  #watchOutside(): void {
    this.#stop?.();
    const dismiss = (e: Event) => {
      const target = e.target as Node;
      if (this.contains(target)) return;
      // A popup's trigger handles its own activation, including toggling closed.
      if (this.#anchor.peek() && this.#opener?.contains(target)) return;
      this.close();
    };
    document.addEventListener("pointerdown", dismiss, true);
    document.addEventListener("focusin", dismiss, true);
    this.#stop = () => {
      document.removeEventListener("pointerdown", dismiss, true);
      document.removeEventListener("focusin", dismiss, true);
      this.#stop = undefined;
    };
  }

  override disconnectedCallback(): void {
    this.#stop?.();
    super.disconnectedCallback();
  }

  #closed(): void {
    this.#stop?.();
    const opener = this.#opener;
    this.#opener = null;
    if (opener?.isConnected && (!document.activeElement || document.activeElement === document.body || this.contains(document.activeElement))) {
      opener.focus();
    }
  }
}

/** The list that holds `item`, searched through groups and submenus. */
function siblings(items: readonly MenuItem[], item: MenuItem): readonly MenuItem[] | undefined {
  if (items.includes(item)) return items;
  for (const i of items) {
    if (i.kind === "group" || i.kind === "submenu") {
      const found = siblings(i.items, item);
      if (found) return found;
    }
  }
  return undefined;
}

/** The focusable items of each open level: the top level, then each submenu on `path`. */
function levelsOf(items: readonly MenuItem[], path: readonly number[]): Focusable[][] {
  const levels = [focusables(items)];
  for (const index of path) {
    const parent = levels.at(-1)![index];
    if (parent?.kind !== "submenu") break;
    levels.push(focusables(parent.items));
  }
  return levels;
}

function focusables(items: readonly MenuItem[]): Focusable[] {
  return items.flatMap((i): Focusable[] => (i.kind === "separator" ? [] : i.kind === "group" ? focusables(i.items) : [i]));
}

define("aster-menu", Menu);
