import { html, nothing } from "lit-html";
import { AsterElement, define, uid, type View } from "../base/element.ts";
import { styles } from "../base/styles.ts";
import { anchorPlace } from "../overlay/anchor.ts";

/** Where the tooltip sits against its trigger; it flips at the viewport edge. */
export type TooltipPlacement = "top" | "bottom" | "start" | "end";

const PLACEMENTS: readonly TooltipPlacement[] = ["top", "bottom", "start", "end"];
/** How long a press lasts before it shows the tooltip on touch, in milliseconds. */
const LONG_PRESS = 500;
/** How long the pointer may take to cross from the trigger to the tooltip, in milliseconds. */
const GRACE = 120;

/** One tooltip is open at a time; moving to a neighbour soon after skips the delay. */
let current: Tooltip | undefined;
let lastHidden = -Infinity;

/** The hint lives inside its trigger's host, so presses on it must not reach the host's own handlers. */
const stop = (e: Event) => e.stopPropagation();

function nonNegative(v: number, what: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new TypeError(`${what} must be a non-negative number`);
  return v;
}

const FOCUSABLE = "a[href], button, input, select, textarea, summary, [tabindex], [contenteditable='true']";

/**
 * The element that takes focus for a trigger: the trigger itself, or, for a
 * wrapping element such as `aster-button`, the first focusable control inside it.
 */
function focusTarget(trigger: HTMLElement): HTMLElement | undefined {
  if (trigger.matches(FOCUSABLE)) return trigger;
  return available(trigger);
}

/** The first control inside `el` that can take focus now; a disabled one can't. */
function available(el: HTMLElement): HTMLElement | undefined {
  return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].find(c => !c.matches(":disabled")) ?? undefined;
}

/** An open dialog or popover around `node`, if any. */
function overlayOf(node: Node | null): Element | null {
  return node instanceof Element ? node.closest("dialog[open], :popover-open") : null;
}

/**
 * A short, non-interactive hint for one trigger: the first element inside it.
 * It shows on hover after a delay, at once on keyboard focus, and on a long
 * press on touch (a tap still activates the trigger). It stays while the
 * pointer is over it, follows its trigger when the page scrolls, and Escape,
 * blur or a tap elsewhere hides it.
 * The text is the trigger's accessible description (`aria-describedby`),
 * so it is never only reachable by hovering.
 */
export class Tooltip extends AsterElement {
  readonly #text = this.prop("");
  readonly #content = this.prop<(() => View) | undefined>(undefined);
  readonly #placement = this.prop<TooltipPlacement>("top");
  readonly #delayMs = this.prop(400);
  readonly #groupDelayMs = this.prop(300);
  readonly #focusable = this.prop(false);
  readonly #disabled = this.prop(false);
  readonly #open = this.prop(false);
  readonly #id = uid("aster-tooltip");
  #trigger: HTMLElement | undefined;
  #detach: (() => void) | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;
  /** The element given `aria-describedby` (and `tabindex`, when this tooltip added one). */
  #described: HTMLElement | undefined;
  #addedTabIndex = false;
  /** The trigger's own inline anchor name, kept alongside this tooltip's. */
  #baseAnchor = "";
  #unwatch: (() => void) | undefined;
  /** Notices a trigger added, replaced or rendered after this tooltip was, and a control inside it turning disabled or back. */
  readonly #children = new MutationObserver(() => this.#attach());

  /** The hint, as plain text. */
  get text(): string { return this.#text.value; }
  set text(v: string) { this.#text.value = v ?? ""; }
  /** The hint as non-interactive markup (JavaScript only). Outranks `text`. */
  get content(): (() => View) | undefined { return this.#content.value; }
  set content(v: (() => View) | undefined) {
    if (v !== undefined && typeof v !== "function") throw new TypeError("content must be a function returning a view");
    this.#content.value = v;
  }
  /** `top` (default), `bottom`, `start` or `end`. */
  get placement(): TooltipPlacement { return this.#placement.value; }
  set placement(v: TooltipPlacement) {
    if (!PLACEMENTS.includes(v)) throw new TypeError(`placement must be one of ${PLACEMENTS.join(", ")}`);
    this.#placement.value = v;
  }
  /** Milliseconds of hovering before it shows. Default 400. */
  get delayMs(): number { return this.#delayMs.value; }
  set delayMs(v: number) { this.#delayMs.value = nonNegative(v, "delayMs"); }
  /** Within this many milliseconds of another tooltip closing, the next shows at once. Default 300. */
  get groupDelayMs(): number { return this.#groupDelayMs.value; }
  set groupDelayMs(v: number) { this.#groupDelayMs.value = nonNegative(v, "groupDelayMs"); }
  /** Makes a trigger that cannot take focus focusable, so keyboard users reach the hint. Default `false`. */
  get focusable(): boolean { return this.#focusable.value; }
  set focusable(v: boolean) { this.#focusable.value = v === true; }
  /** Never shows, and describes nothing. Default `false`. */
  get disabled(): boolean { return this.#disabled.value; }
  set disabled(v: boolean) { this.#disabled.value = v === true; }

  /** Shows the tooltip now, if it has something to say. */
  show(): void {
    clearTimeout(this.#timer);
    if (!this.#active() || !this.#trigger) return;
    if (current && current !== this) current.hide();
    current = this;
    this.#watch();
    this.#open.value = true;
  }

  /** Hides the tooltip. */
  hide(): void {
    clearTimeout(this.#timer);
    if (current === this) current = undefined;
    if (this.#open.peek()) lastHidden = performance.now();
    this.#unwatch?.();
    this.#unwatch = undefined;
    this.#open.value = false;
  }

  /** While open: Escape and a press elsewhere close it. Scrolling moves it with its trigger (anchor positioning). */
  #watch(): void {
    if (this.#unwatch) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      this.hide();
      // The hint closes first, so a dialog around it stays open. Escape meant
      // for another dialog or popover still reaches it.
      const from = overlayOf(e.target as Node);
      if (from && !from.contains(this)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const outside = (e: PointerEvent) => { if (!this.contains(e.target as Node)) this.hide(); };
    document.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    this.#unwatch = () => {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
    };
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#children.observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled"] });
    this.#attach();
  }

  override disconnectedCallback(): void {
    this.#children.disconnect();
    this.hide();
    this.#release();
    super.disconnectedCallback();
  }

  protected override updated(): void {
    this.#attach();
    if (this.#open.peek() && !this.#active()) { this.hide(); return; }
    const popup = this.#popup();
    if (!popup?.isConnected) return;
    const open = this.#open.peek() && this.#active();
    const showing = popup.matches(":popover-open");
    if (open && !showing) popup.showPopover();
    else if (!open && showing) popup.hidePopover();
  }

  protected render(): View {
    const content = this.#content.value;
    const text = this.#text.value;
    // Read so a change re-renders, and `updated` rewires the trigger.
    this.#open.value;
    this.#focusable.value;
    // Without a hint there is no popup, so a wrapped control holds nothing extra.
    if (this.#disabled.value || (!content && text.trim() === "")) return nothing;
    // Described even when hidden, so the hint is read on focus without showing.
    return html`<div popover="manual" role="tooltip" id=${this.#id} class="aster-tooltip" data-placement=${this.#placement.value}
      ${styles(anchorPlace(this.#id))} @pointerenter=${() => clearTimeout(this.#timer)} @pointerleave=${() => this.#later(GRACE)}
      @click=${stop} @dblclick=${stop} @pointerdown=${stop} @pointerup=${stop} @mousedown=${stop} @contextmenu=${stop}>${content ? content() : text || nothing}</div>`;
  }

  #active(): boolean {
    return !this.#disabled.peek() && (this.#content.peek() !== undefined || this.#text.peek().trim() !== "");
  }

  #popup(): HTMLElement | null {
    return this.querySelector(`:scope > .aster-tooltip`);
  }

  #later(ms: number): void {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.hide(), ms);
  }

  #attach(): void {
    const trigger = [...this.children].find((el): el is HTMLElement => el instanceof HTMLElement && !el.classList.contains("aster-tooltip"));
    if (trigger !== this.#trigger) {
      // A hint left open on a replaced trigger would point at nothing.
      if (this.#trigger) this.hide();
      this.#release();
      if (trigger) this.#bind(trigger);
    }
    this.#describe();
  }

  #describe(): void {
    const trigger = this.#trigger;
    if (!trigger) return;
    const active = this.#active();
    // A tab stop this tooltip added doesn't count as the trigger's own.
    const own = this.#addedTabIndex ? available(trigger) : focusTarget(trigger);
    const needsStop = !own && this.#focusable.peek() && active;
    if (needsStop && !this.#addedTabIndex) {
      trigger.tabIndex = 0;
      this.#addedTabIndex = true;
    } else if (!needsStop && this.#addedTabIndex) {
      trigger.removeAttribute("tabindex");
      this.#addedTabIndex = false;
    }
    const target = own ?? trigger;
    if (target !== this.#described) this.#undescribe();
    this.#described = target;
    // A trigger already named by this text would hear it twice.
    describe(target, this.#id, active && target.getAttribute("aria-label") !== this.#text.peek());
    const anchor = `--${this.#id}`;
    const base = this.#baseAnchor;
    const name = active ? (base ? `${base}, ${anchor}` : anchor) : base;
    if (name) trigger.style.setProperty("anchor-name", name);
    else trigger.style.removeProperty("anchor-name");
  }

  #undescribe(): void {
    const target = this.#described;
    this.#described = undefined;
    if (target) describe(target, this.#id, false);
  }

  #bind(trigger: HTMLElement): void {
    this.#trigger = trigger;
    this.#baseAnchor = trigger.style.getPropertyValue("anchor-name");
    let press: ReturnType<typeof setTimeout> | undefined;
    /** A long press showed the hint; the click that ends it must not act. */
    let pressed = false;
    const enter = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      clearTimeout(this.#timer);
      if (this.#open.peek()) return;
      // A neighbour still open (in its leave grace) counts as just closed.
      const recent = (current !== undefined && current !== this) || performance.now() - lastHidden < this.#groupDelayMs.peek();
      this.#timer = setTimeout(() => this.show(), recent ? 0 : this.#delayMs.peek());
    };
    const leave = (e: PointerEvent) => { if (e.pointerType !== "touch") this.#later(GRACE); };
    const focus = (e: FocusEvent) => { if ((e.target as Element).matches(":focus-visible")) this.show(); };
    const blur = () => this.hide();
    const down = (e: PointerEvent) => {
      pressed = false;
      if (e.pointerType !== "touch") { this.hide(); return; }
      clearTimeout(press);
      press = setTimeout(() => { pressed = this.#active(); this.show(); }, LONG_PRESS);
    };
    const cancel = () => clearTimeout(press);
    const abandon = () => { clearTimeout(press); pressed = false; };
    const click = (e: MouseEvent) => {
      // Only the click that ends the press; a keyboard activation has no pointer detail.
      if (!pressed || e.detail === 0) return;
      pressed = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    trigger.addEventListener("pointerenter", enter);
    trigger.addEventListener("pointerleave", leave);
    trigger.addEventListener("focusin", focus);
    trigger.addEventListener("focusout", blur);
    trigger.addEventListener("pointerdown", down);
    for (const type of ["pointerup", "pointermove"] as const) trigger.addEventListener(type, cancel);
    trigger.addEventListener("pointercancel", abandon);
    trigger.addEventListener("click", click, true);
    this.#detach = () => {
      trigger.removeEventListener("click", click, true);
      clearTimeout(press);
      trigger.removeEventListener("pointerenter", enter);
      trigger.removeEventListener("pointerleave", leave);
      trigger.removeEventListener("focusin", focus);
      trigger.removeEventListener("focusout", blur);
      trigger.removeEventListener("pointerdown", down);
      for (const type of ["pointerup", "pointermove"] as const) trigger.removeEventListener(type, cancel);
      trigger.removeEventListener("pointercancel", abandon);
    };
  }

  #release(): void {
    this.#detach?.();
    this.#detach = undefined;
    const trigger = this.#trigger;
    this.#trigger = undefined;
    this.#undescribe();
    if (!trigger) return;
    if (this.#baseAnchor) trigger.style.setProperty("anchor-name", this.#baseAnchor);
    else trigger.style.removeProperty("anchor-name");
    this.#baseAnchor = "";
    if (this.#addedTabIndex) trigger.removeAttribute("tabindex");
    this.#addedTabIndex = false;
  }
}

/** Adds or removes `id` from an element's `aria-describedby`, keeping any others. */
function describe(el: HTMLElement, id: string, on: boolean): void {
  const ids = (el.getAttribute("aria-describedby") ?? "").split(/\s+/).filter(other => other && other !== id);
  if (on) ids.push(id);
  if (ids.length) el.setAttribute("aria-describedby", ids.join(" "));
  else el.removeAttribute("aria-describedby");
}

define("aster-tooltip", Tooltip);
