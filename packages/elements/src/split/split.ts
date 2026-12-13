import { computed } from "@preact/signals-core";
import { html, nothing } from "lit-html";
import { inlineSign } from "../base/direction.ts";
import { styles } from "../base/styles.ts";
import type { Preferences } from "@getaster/data";
import { AsterElement, define, uid, type View } from "../base/element.ts";
import { preferencesOf } from "../preferences/scope.ts";
import { defineMessages } from "../messages/messages.ts";

const SPLIT_TEXT = defineMessages("aster.split", {
  resize: "Resize",
  collapse: "Collapse pane",
  restore: "Restore pane",
  collapsed: "Collapsed",
  pixels: "{count} pixels",
});

const STEP = 16;

/** Presentational chrome for a split. */
export interface SplitChrome {
  /**
   * Where a collapsible split's collapse control sits: `"toolbar"` (default),
   * a row above the panes; `"bar"`, a button on the resize bar; or `false`,
   * none, with the host driving `collapsed`.
   */
  readonly collapse?: "toolbar" | "bar" | false;
}
/** Text for the collapse control; the defaults are "Collapse pane" and "Restore pane". */
export interface SplitLabels {
  readonly collapse?: string;
  readonly restore?: string;
}
export interface SplitNarrow {
  readonly mode: "stack" | "single";
}
const COLLAPSE = new Set<unknown>(["toolbar", "bar", false]);

/**
 * Two panes side by side with a resize bar between them. The bar is an ARIA
 * `separator`: drag it, or focus it and use ←/→ (Home and End for the
 * limits). `pane` names the pane that is sized and collapses; the other takes
 * the rest. Its size is clamped to `min` and `max` and written as
 * `--split-start` or `--split-end`; CSS lays out the panes and stacks
 * horizontal splits in narrow containers. ← and → follow the text direction.
 * With `persist`, the width, and whether a collapsible pane is collapsed,
 * are kept per viewer under that name. The width
 * asked for is kept apart from the width shown, which is always inside
 * `min` and `max`, so changing any of them in any order re-clamps it.
 */
export class Split extends AsterElement {
  readonly #wanted = this.prop(320);
  readonly #min = this.prop(220);
  readonly #max = this.prop(560);
  readonly #start = computed(() => Math.round(Math.min(this.#max.value, Math.max(this.#min.value, this.#wanted.value))));
  readonly #label = this.prop<string | undefined>(undefined);
  #persist = "";
  #preferences: Preferences | undefined;
  #loadedFrom: Preferences | undefined;
  /** A stored collapsed state waiting for `collapsible`, so a pane is never hidden without a control to restore it. */
  #storedCollapsed: boolean | undefined;
  readonly #startView = this.prop<View>(nothing);
  readonly #endView = this.prop<View>(nothing);
  readonly #id = uid("aster-split");
  readonly #orientation = this.prop<"horizontal" | "vertical">("horizontal");
  readonly #collapsible = this.prop(false);
  readonly #collapsed = this.prop(false);
  readonly #responsive = this.prop(true);
  readonly #narrow = this.prop<SplitNarrow>(Object.freeze({ mode: "stack" }));
  readonly #fitsNarrow = this.prop(false);
  readonly #active = this.prop<"start" | "end">("start");
  #reportedNarrowed = false;
  #focusPane = false;
  readonly #pane = this.prop<"start" | "end">("start");
  readonly #actual = this.prop<number | undefined>(undefined);
  readonly #chrome = this.prop<SplitChrome>(Object.freeze({}));
  readonly #labels = this.prop<SplitLabels>(Object.freeze({}));
  #resize: ResizeObserver | undefined;
  #observed: Element | undefined;
  #stopDrag: (() => void) | undefined;

  get size(): number { return this.width; }
  set size(v: number) { this.width = v; }
  get orientation() { return this.#orientation.value; }
  set orientation(v: "horizontal" | "vertical") { if (!["horizontal", "vertical"].includes(v)) throw new TypeError("Unknown split orientation"); this.#orientation.value = v; }
  get collapsible() { return this.#collapsible.value; }
  set collapsible(v: boolean) {
    this.#collapsible.value = v;
    if (v && this.#storedCollapsed !== undefined) { this.collapsed = this.#storedCollapsed; this.#storedCollapsed = undefined; }
  }
  /** Which pane `size`, `min`, `max`, `persist` and collapsing apply to. */
  get pane() { return this.#pane.value; }
  set pane(v: "start" | "end") {
    if (v !== "start" && v !== "end") throw new TypeError("Split pane must be start or end");
    if (v !== this.#pane.peek()) this.#actual.value = undefined;
    this.#pane.value = v;
  }
  /** Presentational chrome. Default `{}`; see SplitChrome. */
  get chrome(): SplitChrome { return this.#chrome.value; }
  set chrome(v: SplitChrome | undefined) {
    const next = v ?? {};
    for (const key of Object.keys(next)) if (key !== "collapse") throw new TypeError(`Unknown split chrome '${key}'`);
    if (next.collapse !== undefined && !COLLAPSE.has(next.collapse)) throw new TypeError("Split chrome.collapse must be toolbar, bar or false");
    this.#chrome.value = Object.freeze({ ...next });
  }
  /** Text for the collapse control. Default `{}`; see SplitLabels. */
  get labels(): SplitLabels { return this.#labels.value; }
  set labels(v: SplitLabels | undefined) {
    const next = v ?? {};
    for (const [key, text] of Object.entries(next)) {
      if (key !== "collapse" && key !== "restore") throw new TypeError(`Unknown split label '${key}'`);
      if (text !== undefined && typeof text !== "string") throw new TypeError(`Split label '${key}' must be a string`);
    }
    this.#labels.value = Object.freeze({ ...next });
  }
  get collapsed() { return this.#collapsed.value; }
  set collapsed(v: boolean) {
    if (v && !this.narrowed) {
      const sized = this.#pane.peek(), other = sized === "start" ? "end" : "start";
      const layout = ":scope > .aster-split-layout";
      const bar = this.querySelector<HTMLElement>(`${layout} > [role=separator]`);
      const restore = this.querySelector<HTMLElement>(`:scope > .aster-split-tools button, ${layout} > .aster-split-edge`);
      const active = document.activeElement;
      if (this.querySelector(`${layout} > [data-pane=${sized}]`)?.contains(active) || (restore && active === bar)) {
        const remaining = this.querySelector<HTMLElement>(`${layout} > [data-pane=${other}]`);
        [restore ?? bar, remaining].find(target => target?.getClientRects().length)?.focus();
      }
    }
    if (v !== this.#collapsed.peek()) this.#actual.value = undefined;
    this.#collapsed.value = v;
  }
  get responsive() { return this.#responsive.value; }
  set responsive(v: boolean) { this.#responsive.value = v; }
  get narrow(): SplitNarrow | SplitNarrow["mode"] { return this.#narrow.value; }
  set narrow(value: SplitNarrow | SplitNarrow["mode"]) {
    const next = typeof value === "string" ? { mode: value } : value;
    if (!next || Object.keys(next).some(key => key !== "mode") || (next.mode !== "stack" && next.mode !== "single")) {
      throw new TypeError("Split narrow.mode must be stack or single");
    }
    this.#narrow.value = Object.freeze({ mode: next.mode });
  }
  get active() { return this.#active.value; }
  set active(value: "start" | "end") {
    if (value !== "start" && value !== "end") throw new TypeError("Split active pane must be start or end");
    this.#active.value = value;
  }
  get narrowed() {
    return this.#responsive.value && this.#orientation.value === "horizontal" && this.#narrow.value.mode === "single" && this.#fitsNarrow.value;
  }

  override connectedCallback(): void {
    if (this.#persist && this.preferences !== this.#loadedFrom) this.#load();
    super.connectedCallback();
  }
  override disconnectedCallback(): void {
    this.#resize?.disconnect(); this.#resize = undefined; this.#observed = undefined;
    this.#stopDrag?.();
    super.disconnectedCallback();
  }
  protected override updated(): void {
    const narrowed = this.narrowed;
    if (this.#focusPane) {
      this.#focusPane = false;
      this.querySelector<HTMLElement>(`:scope > .aster-split-layout > [data-pane=${this.#active.peek()}]`)?.focus({ preventScroll: true });
    }
    if (narrowed !== this.#reportedNarrowed) {
      this.#reportedNarrowed = narrowed;
      this.emit("narrowed-change", narrowed, { cancelable: false });
    }
    const pane = this.querySelector<HTMLElement>(`:scope > .aster-split-layout > [data-pane=${this.#pane.peek()}]`);
    if (!pane || pane === this.#observed) return;
    this.#resize ??= new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === this) {
          const layout = this.querySelector(":scope > .aster-split-layout");
          this.#fitsNarrow.value = !!layout && getComputedStyle(layout).getPropertyValue("--split-narrow").trim() === "1";
        } else if (entry.target === this.#observed) {
          const box = entry.target.getBoundingClientRect();
          this.#actual.value = Math.round(this.#orientation.peek() === "horizontal" ? box.width : box.height);
        }
      }
    });
    this.#resize.disconnect();
    this.#resize.observe(this);
    this.#resize.observe(pane);
    this.#observed = pane;
  }

  get start(): View {
    return this.#startView.value;
  }
  set start(v: View) {
    this.#startView.value = v;
  }
  get end(): View {
    return this.#endView.value;
  }
  set end(v: View) {
    this.#endView.value = v;
  }
  get width(): number {
    return this.#start.value;
  }
  set width(v: number) {
    if (!Number.isFinite(v) || v < 0) throw new TypeError("Split size must be a finite nonnegative number");
    this.#wanted.value = v;
  }
  get min(): number {
    return this.#min.value;
  }
  set min(v: number) {
    if (!Number.isFinite(v) || v < 0) throw new TypeError("Split minimum must be nonnegative");
    this.#min.value = v;
  }
  get max(): number {
    return this.#max.value;
  }
  set max(v: number) {
    if (!Number.isFinite(v) || v < 0) throw new TypeError("Split maximum must be nonnegative");
    this.#max.value = v;
  }
  /** The separator's accessible name. */
  get label(): string {
    return this.#label.value ?? SPLIT_TEXT.text(this, "resize");
  }
  set label(v: string) {
    this.#label.value = v;
  }
  /** Where `persist` keeps the split. Default: the nearest provided preferences, else this browser's storage. */
  get preferences(): Preferences {
    return this.#preferences ?? preferencesOf(this);
  }
  set preferences(v: Preferences | undefined) {
    this.#preferences = v;
    this.#load();
  }
  get persist(): string {
    return this.#persist;
  }
  set persist(v: string) {
    this.#persist = v;
    this.#load();
  }

  /** Applies what the preferences hold under `persist`; again on connect, when the nearest provided preferences may differ. */
  #load(): void {
    this.#storedCollapsed = undefined;
    if (!this.#persist) return;
    const preferences = this.preferences;
    this.#loadedFrom = preferences;
    const raw = preferences.get<unknown>(`aster-split:${this.#persist}`);
    // A bare number is a width stored before the collapsed state was kept.
    const saved: { width?: unknown; collapsed?: unknown } = typeof raw === "number" ? { width: raw } : raw && typeof raw === "object" ? raw : {};
    if (typeof saved.width === "number" && Number.isFinite(saved.width) && saved.width > 0) this.#wanted.value = saved.width;
    if (typeof saved.collapsed === "boolean") {
      if (this.#collapsible.peek()) this.collapsed = saved.collapsed;
      else this.#storedCollapsed = saved.collapsed;
    }
  }

  protected render(): View {
    const width = this.#start.value, vertical = this.#orientation.value === "vertical", single = this.narrowed;
    const active = this.#active.value, collapsed = !single && this.#collapsed.value;
    const sized = this.#pane.value, other = sized === "start" ? "end" : "start", controls = `${this.#id}-${sized}`;
    if (single) {
      const inactive = active === "start" ? "end" : "start";
      const focused = this.ownerDocument.activeElement;
      const controls = ":scope > .aster-split-tools, :scope > .aster-split-layout > :is(.aster-split-bar, .aster-split-edge)";
      this.#focusPane = !!this.querySelector(`:scope > .aster-split-layout > [data-pane=${inactive}]`)?.contains(focused)
        || Array.from(this.querySelectorAll(controls)).some(control => control.contains(focused));
    }
    this.style.setProperty(`--split-${sized}`, `${width}px`);
    this.style.removeProperty(`--split-${other}`);
    const pane = (name: "start" | "end", view: View) => {
      const hidden = single ? name !== active : collapsed && name === sized;
      return html`<div class="aster-split-pane" tabindex="0" data-pane=${name} ?data-sized=${name === sized}
        id=${name === sized ? controls : nothing} ?inert=${hidden} aria-hidden=${hidden ? "true" : nothing}>${view}</div>`;
    };
    const control = !single && this.#collapsible.value ? this.#chrome.value.collapse ?? "toolbar" : false;
    const name = collapsed ? this.#labels.value.restore ?? SPLIT_TEXT.text(this, "restore") : this.#labels.value.collapse ?? SPLIT_TEXT.text(this, "collapse");
    const toggle = () => { this.collapsed = !collapsed; this.#save(); };
    return html`${control === "toolbar" ? html`<div class="aster-split-tools"><button type="button" aria-expanded=${!collapsed} aria-controls=${controls} @click=${toggle}>${name}</button></div>` : nothing}
      <div class="aster-split-layout" data-orientation=${this.#orientation.value} data-sized=${sized} ?data-responsive=${this.#responsive.value} ?data-collapsed=${collapsed} data-single-pane=${single ? active : nothing}
        ${styles({ [`--split-${sized}`]: `${width}px` })}>
      ${pane("start", this.#startView.value)}
      <div class="aster-split-bar" role="separator" tabindex="0" ?hidden=${single || collapsed && control !== false} aria-orientation=${vertical ? "horizontal" : "vertical"}
        aria-label=${this.label} aria-controls=${controls}
        aria-valuenow=${collapsed ? 0 : Math.min(this.#max.value, this.#actual.value ?? width)} aria-valuemin=${this.#collapsible.value || collapsed ? 0 : Math.min(this.#min.value, this.#actual.value ?? width)} aria-valuemax=${this.#max.value}
        aria-valuetext=${collapsed ? SPLIT_TEXT.text(this, "collapsed") : SPLIT_TEXT.text(this, "pixels", { count: this.#actual.value ?? width })}
        @pointerdown=${(e: PointerEvent) => this.#drag(e)}
        @keydown=${(e: KeyboardEvent) => this.#key(e)}></div>
      ${control === "bar" ? html`<button type="button" class="aster-split-edge" aria-expanded=${!collapsed} aria-controls=${controls}
        aria-label=${name} title=${name} @click=${toggle}><svg viewBox="0 0 10 10" aria-hidden="true" data-mirror><path d="M6 2 3 5l3 3"/></svg></button>` : nothing}
      ${pane("end", this.#endView.value)}</div>`;
  }

  #drag(e: PointerEvent): void {
    if (e.button !== 0 || this.#collapsed.peek()) return;
    this.#stopDrag?.();
    const bar = e.currentTarget as HTMLElement;
    bar.focus(); e.preventDefault(); bar.setPointerCapture(e.pointerId);
    const vertical = this.#orientation.peek() === "vertical";
    const from = vertical ? e.clientY : e.clientX, width = this.#start.peek();
    const dir = (vertical ? 1 : inlineSign(this)) * (this.#pane.peek() === "end" ? -1 : 1);
    const move = (m: PointerEvent) => (this.#wanted.value = this.#clamp(width + ((vertical ? m.clientY : m.clientX) - from) * dir));
    const cleanup = () => {
      bar.removeEventListener("pointermove", move); bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", cancel); bar.removeEventListener("lostpointercapture", cancel);
      document.removeEventListener("keydown", escape, true);
      this.#stopDrag = undefined;
      if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
    };
    const cancel = () => { this.#wanted.value = width; cleanup(); };
    const up = () => { cleanup(); this.#save(); };
    const escape = (key: KeyboardEvent) => { if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); cancel(); } };
    this.#stopDrag = cancel;
    bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", cancel); bar.addEventListener("lostpointercapture", cancel);
    document.addEventListener("keydown", escape, true);
  }

  #key(e: KeyboardEvent): void {
    const width = this.#start.peek();
    if (e.key === "Enter" && this.#collapsible.peek()) { e.preventDefault(); this.collapsed = !this.collapsed; this.#save(); return; }
    if (this.#collapsed.peek()) return;
    const vertical = this.#orientation.peek() === "vertical";
    // Arrows move the bar; growing the end pane moves it backward.
    const grow = this.#pane.peek() === "end" ? -STEP : STEP;
    const forward = vertical ? grow : grow * inlineSign(this);
    let next: number;
    switch (e.key) {
      case "ArrowLeft":
        if (vertical) return;
        next = width - forward;
        break;
      case "ArrowRight":
        if (vertical) return;
        next = width + forward;
        break;
      case "ArrowUp":
        if (!vertical) return;
        next = width - grow; break;
      case "ArrowDown":
        if (!vertical) return;
        next = width + grow; break;
      case "Home":
        next = this.#min.peek();
        break;
      case "End":
        next = this.#max.peek();
        break;
      default:
        return;
    }
    e.preventDefault();
    this.#wanted.value = this.#clamp(next);
    this.#save();
  }

  #clamp(v: number): number {
    return Math.round(Math.min(this.#max.peek(), Math.max(this.#min.peek(), v)));
  }

  #save(): void {
    if (!this.#persist) return;
    this.preferences.set(`aster-split:${this.#persist}`, { width: this.#start.peek(), collapsed: this.#collapsed.peek() });
  }
}

define("aster-split", Split);
