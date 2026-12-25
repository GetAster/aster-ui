import { html, nothing } from "lit-html";
import { AsterElement, define, uid, type View } from "../base/element.ts";
import { watchKeyboard } from "../base/keyboard.ts";
import { TOAST_HOST_CLASS, dialogClosed, dialogOpened, toastHostChanged } from "../base/toast-host.ts";
import { lockPageScroll, releasePageScroll } from "../base/scroll-lock.ts";
import { animate, durationOf, motionAt } from "../motion.ts";
import { dialogCloseShown, dialogHeaderShown, sheetEdge, sheetHorizontal, sheetSign, type SheetEdge } from "./config.ts";
import { defineMessages } from "../messages/messages.ts";
import { setDensity, type Density } from "../styles/density.ts";
import { UnsavedQuestion, checkUnsavedPolicy, unsavedDrafts, type UnsavedPolicy } from "../base/unsaved.ts";

const DIALOG_TEXT = defineMessages("aster.dialog", {
  close: "Close",
  closeSheet: "Close sheet",
});

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";
/**
 * While the dialog's size changes (a keyboard, rotation or browser toolbars), a focused element in its body stays
 * in view, by scrolling the body only. A scroll alone changes no size, so this never works against the person.
 */
function keepFocusInView(dialog: HTMLDialogElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => {};
  let body: HTMLElement | null = null;
  const observer = new ResizeObserver(() => {
    const current = dialog.querySelector<HTMLElement>(".aster-dialog-body");
    if (current !== body) {
      if (body) observer.unobserve(body);
      body = current;
      if (body) observer.observe(body);
    }
    const focused = document.activeElement;
    if (!body || !(focused instanceof HTMLElement) || !body.contains(focused)) return;
    const box = body.getBoundingClientRect(), field = focused.getBoundingClientRect();
    if (field.bottom > box.bottom) body.scrollTop += field.bottom - box.bottom;
    else if (field.top < box.top) body.scrollTop -= box.top - field.top;
  });
  observer.observe(dialog);
  return () => observer.disconnect();
}

const SCROLLEND = typeof window !== "undefined" && "onscrollend" in window;
/** Quiet time after the last scroll event that counts as settled where `scrollend` is absent. */
const SETTLE_MS = 150;
/** How long a sheet takes to slide out when something other than a drag closes it. */
const SHEET_EXIT_MS = 260;
/** Accelerates away, as a released native sheet does. */
const SHEET_EXIT_EASING = "cubic-bezier(.4, 0, 1, 1)";
/** The longest a sheet takes to scroll to its closed position once it is leaving. */
const SHEET_CLOSE_MS = 250;
/** Below this speed (px/ms) a released sheet is settling, not leaving. */
const SHEET_LEAVE_SPEED = 0.05;

/**
 * A dialog over a native `<dialog>`: modal by default, so the rest of the
 * page is inert and focus stays inside; non-modal with `modal = false`, where
 * the page stays usable. One dialog morphs between views (`showView`)
 * rather than stacking dialogs. Escape and a backdrop press dismiss it unless
 * the host turns those off. With `presentation = "sheet"` the same dialog
 * rises from an `edge` (the bottom by default) inside a snapping scroll container;
 * dragging it back toward that edge, to the closed position, dismisses it once
 * scrolling has settled.
 *
 * Every way of closing goes through `close()`: Escape, a backdrop press, the
 * Close control, the sheet's handle and a swipe. `beforeClose` may refuse;
 * without it, the dialog asks in its action area before closing over unsaved
 * edits in its own forms, unless `unsaved` is `"allow"`.
 */
export class Dialog extends AsterElement {
  readonly #content = this.prop<View>(nothing);
  readonly #bodyLayout = this.prop<"padded" | "edge-to-edge">("padded");
  readonly #label = this.prop<string | undefined>(undefined);
  readonly #title = this.prop("");
  readonly #header = this.prop<boolean | undefined>(undefined);
  readonly #footer = this.prop<View>(nothing);
  readonly #showClose = this.prop<boolean | undefined>(undefined);
  readonly #modal = this.prop(true);
  readonly #dismissOnEscape = this.prop(true);
  readonly #dismissOnBackdrop = this.prop(true);
  readonly #initialFocus = this.prop<"first" | "dialog" | "none" | (() => HTMLElement | null) | undefined>(undefined);
  readonly #presentation = this.prop<"dialog" | "sheet">("dialog");
  readonly #edge = this.prop<SheetEdge>("bottom");
  readonly #unsaved = this.prop<UnsavedPolicy>("ask");
  readonly #id = uid("aster-dialog");
  readonly #question = new UnsavedQuestion(this, `${this.#id}-unsaved`, () => this.#dismiss());
  #beforeClose: (() => boolean | Promise<boolean>) | undefined;
  #closeTask: Promise<boolean> | undefined;
  /** Counts closings, so a guard's late answer can't act on a later opening. */
  #closings = 0;
  #opener: HTMLElement | null = null;
  #stopKeyboard: (() => void) | undefined;
  /** The person touched, wheeled or pressed the scroller since it last rested at open. */
  /** Where the current press began, for telling a backdrop click from a drag out of the panel. */
  #pressStart: EventTarget | null | undefined;
  #touched = false;
  #settleTimer = 0;
  /** The slide-out in progress, or kept at its end state until the next show. */
  #leaving: Animation[] = [];
  #closing = false;
  #measureFrame = 0;
  /** The frame that starts the opening scroll. */
  #riseFrame = 0;
  #focusFrame = 0;
  /** Waits for the body's first field while focus rests on a fallback such as Close. */
  #focusWatch: MutationObserver | undefined;
  /** The frame of the scroll to the closed position in progress. */
  #slideFrame = 0;
  /** A finger or pointer is down on the scroller. */
  #pressing = false;
  /** The sheet has come to rest open since it rose; until then its rise owns the scroll position. */
  #risen = false;
  #returnTimer = 0;
  #tapTimer = 0;
  /** The last scroll sample, for the speed of a released sheet. */
  #lastScroll: { t: number; top: number } | undefined;
  /** Re-measures the covered edge while an open sheet's panel changes size. */
  #resize: ResizeObserver | undefined;
  /** The presentation the last commit rendered, to notice a switch while open. */
  #rendered: "dialog" | "sheet" = "dialog";
  #renderedEdge: SheetEdge = "bottom";

  /** The dialog's contents; usually a template reading the current view. */
  /** This container's own density; `undefined` inherits. Reflects to `data-density`. */
  get density(): Density | undefined {
    return (this.getAttribute("data-density") as Density | null) ?? undefined;
  }
  set density(v: Density | undefined) {
    setDensity(this, v);
  }

  get content(): View {
    return this.#content.value;
  }
  set content(v: View) {
    this.#content.value = v;
  }

  /** How content meets the panel edges. Default `"padded"`. */
  get bodyLayout(): "padded" | "edge-to-edge" {
    return this.#bodyLayout.value;
  }
  set bodyLayout(v: "padded" | "edge-to-edge") {
    if (v !== "padded" && v !== "edge-to-edge") throw new TypeError('bodyLayout must be "padded" or "edge-to-edge"');
    this.#bodyLayout.value = v;
  }

  /** How the dialog is presented: centred (`"dialog"`, default) or from the bottom edge (`"sheet"`). */
  get presentation(): "dialog" | "sheet" {
    return this.#presentation.value;
  }
  set presentation(v: "dialog" | "sheet") {
    if (v !== "dialog" && v !== "sheet") throw new TypeError('presentation must be "dialog" or "sheet"');
    this.#presentation.value = v;
  }

  /**
   * The edge a sheet comes from: `"bottom"` (default), `"top"`, `"left"` or `"right"`. Left and right are the
   * physical edges, whatever the reading direction. Only a sheet reads it.
   */
  get edge(): SheetEdge {
    return this.#edge.value;
  }
  set edge(v: SheetEdge) {
    this.#edge.value = sheetEdge(v);
  }

  /** The id of the element that names the dialog. It wins over `title`. */
  get labelledBy(): string | undefined {
    return this.#label.value;
  }
  set labelledBy(v: string | undefined) {
    this.#label.value = v;
  }

  /** The dialog's title, as text. Setting it shows a header unless `header` is false. Default `""`. */
  override get title(): string {
    return this.#title.value;
  }
  override set title(v: string) {
    if (typeof v !== "string") throw new TypeError("title must be a string");
    this.#title.value = v;
  }

  /** Whether the header bar is drawn. Default: shown when `title` is set. */
  get header(): boolean | undefined {
    return this.#header.value;
  }
  set header(v: boolean | undefined) {
    if (v !== undefined && typeof v !== "boolean") throw new TypeError("header must be a boolean");
    this.#header.value = v;
  }

  /** The footer contents, shown below the content when set. */
  get footer(): View {
    return this.#footer.value;
  }
  set footer(v: View) {
    this.#footer.value = v;
  }

  /** Whether the header carries a Close control. Default `false`. */
  get showCloseButton(): boolean | undefined {
    return this.#showClose.value;
  }
  set showCloseButton(v: boolean | undefined) {
    if (v !== undefined && typeof v !== "boolean") throw new TypeError("showCloseButton must be a boolean");
    this.#showClose.value = v;
  }

  /** Whether the dialog is modal. Default `true`; non-modal leaves the page usable. */
  get modal(): boolean {
    return this.#modal.value;
  }
  set modal(v: boolean) {
    if (typeof v !== "boolean") throw new TypeError("modal must be a boolean");
    this.#modal.value = v;
  }

  /** Whether Escape closes the dialog. Default `true`. */
  get dismissOnEscape(): boolean {
    return this.#dismissOnEscape.value;
  }
  set dismissOnEscape(v: boolean) {
    this.#dismissOnEscape.value = v !== false;
  }

  /** Whether a press on the backdrop closes a modal dialog. Default `true`. */
  get dismissOnBackdrop(): boolean {
    return this.#dismissOnBackdrop.value;
  }
  set dismissOnBackdrop(v: boolean) {
    this.#dismissOnBackdrop.value = v !== false;
  }

  /**
   * Where focus goes on open: the first focusable element (default), the
   * dialog itself, nowhere, or a function returning the element to focus. A
   * function that returns null is called once more on the next frame, when
   * contents set just before `show()` have been drawn.
   */
  get initialFocus(): "first" | "dialog" | "none" | (() => HTMLElement | null) | undefined {
    return this.#initialFocus.value;
  }
  set initialFocus(v: "first" | "dialog" | "none" | (() => HTMLElement | null) | undefined) {
    if (v !== undefined && v !== "first" && v !== "dialog" && v !== "none" && typeof v !== "function") {
      throw new TypeError('initialFocus must be "first", "dialog", "none" or a function');
    }
    this.#initialFocus.value = v;
  }

  /**
   * Decides whether a close goes ahead; may be async. While it runs, further
   * attempts share its answer. A refusal leaves the dialog open, and a sheet
   * returns to its open position. Setting it replaces the unsaved-edits question.
   */
  get beforeClose(): (() => boolean | Promise<boolean>) | undefined {
    return this.#beforeClose;
  }
  set beforeClose(v: (() => boolean | Promise<boolean>) | undefined) {
    if (v !== undefined && typeof v !== "function") throw new TypeError("beforeClose must be a function");
    this.#beforeClose = v;
  }

  /**
   * Whether closing over unsaved edits in this dialog's own forms asks first
   * (`"ask"`, default) or goes ahead (`"allow"`, for an app that keeps drafts).
   */
  get unsaved(): UnsavedPolicy {
    return this.#unsaved.value;
  }
  set unsaved(v: UnsavedPolicy) {
    this.#unsaved.value = checkUnsavedPolicy(v);
  }

  get open(): boolean {
    return this.#dialog()?.open ?? false;
  }

  /** Opens the dialog. `focus` is still accepted and wins over `initialFocus`. */
  show(opener: HTMLElement | null = document.activeElement as HTMLElement | null, focus?: () => HTMLElement | null): void {
    const dialog = this.#dialog();
    if (!dialog || dialog.open) return;
    this.#stopLeaving();
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.#opener = opener;
    if (this.#modal.value) lockPageScroll(this.ownerDocument, () => dialog.showModal());
    else dialog.show();
    this.#stopKeyboard?.();
    const stopKeyboard = watchKeyboard(dialog), stopFocus = keepFocusInView(dialog);
    this.#stopKeyboard = () => { stopKeyboard(); stopFocus(); };
    if (this.#presentation.peek() === "sheet") this.#rise();
    dialogOpened(dialog);
    const opened = document.activeElement;
    this.emit("open", undefined, { cancelable: false });
    const explicit = focus?.();
    // Focus an `open` listener placed stands, unless `show()` was given a target.
    if (!explicit && document.activeElement !== opened && dialog.contains(document.activeElement)) return;
    this.#focusInitial(explicit, previous);
  }

  /**
   * Closes the dialog, unless `beforeClose` refuses or the dialog asks about
   * unsaved edits first; true when it closes. Without either, it closes at
   * once, before this returns.
   */
  close(): Promise<boolean> {
    const dialog = this.#dialog();
    if (!dialog?.open) return Promise.resolve(true);
    if (this.#closing) return Promise.resolve(false);
    if (this.#closeTask) return this.#closeTask;
    if (this.#question.asking.peek()) {
      this.#question.ask();
      return Promise.resolve(false);
    }
    const guard = this.#beforeClose;
    if (guard) {
      const closings = this.#closings;
      const task: Promise<boolean> = Promise.resolve().then(() => guard()).then(allowed => {
        if (closings !== this.#closings) return false;
        if (allowed && this.open) this.#dismiss();
        else this.#backToOpen();
        return !!allowed;
      }, (error: unknown) => {
        if (closings !== this.#closings) return false;
        this.#backToOpen();
        this.emit("closeerror", error);
        return false;
      }).finally(() => { if (this.#closeTask === task) this.#closeTask = undefined; });
      this.#closeTask = task;
      return task;
    }
    if (this.#mustAsk()) {
      this.#backToOpen();
      this.#question.ask();
      // The question makes the panel taller, which moves a sheet's open position: settle there once it is drawn.
      requestAnimationFrame(() => this.#backToOpen());
      return Promise.resolve(false);
    }
    this.#dismiss();
    return Promise.resolve(true);
  }

  /** Something must decide before this dialog may close. */
  #guarded(): boolean {
    return !!this.#beforeClose || this.#mustAsk();
  }

  #mustAsk(): boolean {
    return this.#unsaved.peek() === "ask" && unsavedDrafts(this).length > 0;
  }

  /** A sheet a refused close left part way down settles back at open. */
  #backToOpen(): void {
    const scroller = this.#scroller();
    if (!scroller || !this.open) return;
    this.#touched = false;
    const max = this.#range(scroller);
    if (this.#pos(scroller) < max - 1) this.#scrollToPos(scroller, max, motionAt(scroller) === "off" ? "instant" : "smooth");
  }

  /** The sheet's axis is horizontal for the left and right edges. */
  #horizontal(): boolean {
    return sheetHorizontal(this.#edge.peek());
  }

  /** How far the scroller has travelled from closed (0) toward open; the closed stop is at the edge itself. */
  #pos(scroller: HTMLElement): number {
    return sheetSign(this.#edge.peek()) * (this.#horizontal() ? scroller.scrollLeft : scroller.scrollTop);
  }

  /** The travel from closed to open. */
  #range(scroller: HTMLElement): number {
    return this.#horizontal() ? scroller.scrollWidth - scroller.clientWidth : scroller.scrollHeight - scroller.clientHeight;
  }

  #scrollToPos(scroller: HTMLElement, pos: number, behavior: ScrollBehavior): void {
    const at = sheetSign(this.#edge.peek()) * pos;
    scroller.scrollTo(this.#horizontal() ? { left: at, behavior } : { top: at, behavior });
  }

  /**
   * Closes without asking. A sheet still in view leaves first and `close`
   * fires once it has gone: a dismissible sheet scrolls to its closed
   * position, the same path a drag takes; one without a closed position
   * slides out. A sheet already out of view, or under reduced motion, closes
   * at once.
   */
  #dismiss(): void {
    const dialog = this.#dialog();
    if (!dialog?.open || this.#closing) return;
    const panel = this.#presentation.peek() === "sheet" ? this.#panel() : null;
    const edge = this.#edge.peek();
    const box = panel?.getBoundingClientRect();
    // How much of the panel is in view, measured from the edge it leaves through.
    const distance = !box ? 0
      : edge === "bottom" ? dialog.clientHeight - box.top
      : edge === "top" ? box.bottom
      : edge === "right" ? dialog.clientWidth - box.left
      : box.right;
    if (!panel || distance < 1 || motionAt(panel) === "off") {
      dialog.close();
      return;
    }
    if (this.#scroller()?.querySelector(":scope > .aster-sheet-closed")) {
      this.#slideClosed(0);
      return;
    }
    this.#closing = true;
    // Snapping follows the moving panel and would scroll it back into view.
    this.#scroller()?.setAttribute("data-leaving", "");
    const timing: KeyframeAnimationOptions = { duration: SHEET_EXIT_MS, easing: SHEET_EXIT_EASING, fill: "forwards" };
    const shift = (edge === "left" || edge === "top" ? -1 : 1) * distance;
    const away = [{ transform: "none" }, { transform: this.#horizontal() ? `translateX(${shift}px)` : `translateY(${shift}px)` }];
    const toasts = dialog.querySelector<HTMLElement>(`:scope > .${TOAST_HOST_CLASS}`);
    const backdrop = dialog.querySelector<HTMLElement>(":scope > .aster-sheet-backdrop");
    this.#leaving = [
      animate(panel, away, { ...timing, id: "sheet-leave", owner: this }),
      toasts && edge === "bottom" ? animate(toasts, away, { ...timing, id: "sheet-leave", owner: this }) : undefined,
      backdrop ? animate(backdrop, [{ opacity: getComputedStyle(backdrop).opacity }, { opacity: 0 }], { ...timing, id: "sheet-leave", owner: this }) : undefined,
    ].filter((animation): animation is Animation => !!animation);
    const leaving = this.#leaving[0];
    if (!leaving) {
      this.#closing = false;
      this.#scroller()?.removeAttribute("data-leaving");
      dialog.close();
      return;
    }
    leaving.finished.then(() => {
      this.#closing = false;
      if (dialog.open) dialog.close();
    }, () => {
      this.#closing = false;
    });
  }

  /**
   * Scrolls a dismissible sheet to its closed position, then closes the
   * dialog: the path a drag takes, at a pace the script controls. From rest
   * (Escape, a backdrop press, the handle, `close()`) it eases in and out over
   * 250 ms; a released sheet already moving down keeps its speed and arrives
   * within 250 ms instead of creeping through the end of its fling. Snapping
   * and further scrolling are off meanwhile.
   */
  #slideClosed(speed: number): void {
    const scroller = this.#scroller();
    const dialog = this.#dialog();
    if (!scroller || !dialog) return;
    const from = this.#pos(scroller);
    if (from <= 1) {
      dialog.close();
      return;
    }
    this.#closing = true;
    scroller.setAttribute("data-leaving", "");
    const duration = speed > 0 ? Math.min(SHEET_CLOSE_MS, (2 * from) / speed) : SHEET_CLOSE_MS;
    // Moving: position falls from `from` at `speed`, with the constant acceleration that reaches 0 at `duration`.
    const accel = speed > 0 ? (2 * (from - speed * duration)) / (duration * duration) : 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(duration, now - start);
      const top = speed > 0
        ? from - speed * t - (accel * t * t) / 2
        : from * (1 - easeInOut(t / duration));
      const at = sheetSign(this.#edge.peek()) * Math.max(0, top);
      if (this.#horizontal()) scroller.scrollLeft = at;
      else scroller.scrollTop = at;
      this.#measure();
      if (t < duration && top > 0) this.#slideFrame = requestAnimationFrame(step);
      else {
        this.#slideFrame = 0;
        this.#closing = false;
        if (dialog.open) dialog.close();
      }
    };
    this.#slideFrame = requestAnimationFrame(step);
  }

  /** Ends a slide-out, leaving the panel where it was. */
  #stopLeaving(): void {
    cancelAnimationFrame(this.#slideFrame);
    this.#slideFrame = 0;
    this.#closing = false;
    this.#scroller()?.removeAttribute("data-leaving");
    for (const animation of this.#leaving.splice(0)) animation.cancel();
  }

  /**
   * Changes view in place. The change is committed at once; the panel then
   * grows from its old bounds and the new content inks in, painting only.
   */
  showView(change: () => void): void {
    const panel = this.#dialog()?.querySelector<HTMLElement>(":scope > :is(.aster-dialog-frame, .aster-sheet-scroller) > .aster-dialog-panel");
    const before = panel?.getBoundingClientRect();
    change();
    if (!panel || !before || motionAt(panel) === "off") return;
    // The change's signals commit in a microtask queued before this one.
    queueMicrotask(() => {
      if (!panel.isConnected) return;
      const after = panel.getBoundingClientRect();
      if (after.width === 0 || after.height === 0) return;
      const style = getComputedStyle(panel);
      const duration = durationOf(style, "--aster-t-morph");
      const ink = durationOf(style, "--aster-t-ink");
      const easing = style.getPropertyValue("--aster-ease").trim() || "ease";
      const radius = style.borderTopLeftRadius || "0px";
      const inset = [before.top - after.top, after.right - before.right, after.bottom - before.bottom, before.left - after.left]
        .map((edge) => `${Math.max(0, edge)}px`).join(" ");
      if (inset !== "0px 0px 0px 0px") {
        animate(panel, [{ clipPath: `inset(${inset} round ${radius})` }, { clipPath: `inset(0px round ${radius})` }], { duration, easing, id: "dialog-view", owner: this });
      }
      const body = panel.querySelector<HTMLElement>(":scope > .aster-dialog-body");
      if (body) animate(body, [{ opacity: 0 }, { opacity: 1 }], { duration: ink, delay: duration / 3, easing: "ease", fill: "backwards", id: "dialog-view", owner: this });
    });
  }

  protected render(): View {
    const title = this.#title.value;
    const content = this.#content.value;
    const header = dialogHeaderShown(title, this.#header.value);
    const close = dialogCloseShown(header, this.#showClose.value);
    const titleId = `${this.#id}-title`;
    const labelledBy = this.#label.value ?? (header && title ? titleId : undefined);
    const sheet = this.#presentation.value === "sheet";
    const dismissible = this.#dismissible();
    const panel = html`<div class="aster-dialog-panel">
        ${sheet && dismissible ? html`<button type="button" class="aster-sheet-handle" aria-label=${DIALOG_TEXT.text(this, "closeSheet")}
          @click=${() => void this.close()}></button>` : nothing}
        ${header ? html`<div class="aster-dialog-head">
          ${title ? html`<h2 class="aster-dialog-title" id=${titleId}>${title}</h2>` : nothing}
          ${close ? html`<button type="button" class="aster-dialog-close" aria-label=${DIALOG_TEXT.text(this, "close")}
            @click=${() => void this.close()}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>` : nothing}
        </div>` : nothing}
        ${content === nothing ? nothing : html`<div class="aster-dialog-body" data-layout=${this.#bodyLayout.value}>${content}</div>`}
        ${this.#question.asking.value ? this.#question.view("aster-dialog-footer")
          : this.#footer.value === nothing ? nothing : html`<div class="aster-dialog-footer">${this.#footer.value}</div>`}
      </div>`;
    return html`<dialog class="aster-dialog" aria-labelledby=${labelledBy ?? nothing}
      aria-label=${labelledBy ? nothing : title || nothing} tabindex="-1"
      data-presentation=${this.#presentation.value} data-edge=${sheet ? this.#edge.value : nothing} data-modal=${this.#modal.value}
      @close=${(e: Event) => e.target === e.currentTarget && this.#closed()}
      @cancel=${(e: Event) => {
        e.preventDefault();
        this.#escape();
      }}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        this.#escape();
      }}
      @focusin=${(e: FocusEvent) => this.#question.focused(e.target)}
      @pointerdown=${(e: PointerEvent) => { this.#pressStart = e.target; }}
      @click=${(e: MouseEvent) => this.#backdropClick(e) && this.#dismissOnBackdrop.value && void this.close()}>
      ${sheet ? html`<div class="aster-sheet-backdrop" aria-hidden="true"></div>` : nothing}
      <div class=${sheet ? "aster-sheet-scroller" : "aster-dialog-frame"} data-dismissible=${dismissible} data-edge=${sheet ? this.#edge.value : nothing}
        @scroll=${() => this.#onScroll()} @scrollend=${() => { clearTimeout(this.#settleTimer); this.#settled(); }}
        @pointerdown=${() => this.#press(true)} @pointerup=${() => this.#press(false)} @pointercancel=${() => this.#press(false, true)}
        @touchstart=${() => this.#press(true)} @touchend=${() => this.#press(false)} @touchcancel=${() => this.#press(false, true)}
        @wheel=${(e: WheelEvent) => this.#wheel(e)}>
        ${sheet && dismissible ? html`<div class="aster-sheet-closed" aria-hidden="true"></div>` : nothing}
        ${panel}
      </div>
      ${sheet ? html`<div class=${TOAST_HOST_CLASS}></div>` : nothing}
    </dialog>`;
  }

  /**
   * The panel stays mounted in one frame whose class switches between the
   * sheet's scroller and a layout-free wrapper, so a switch while open keeps
   * the content, its edits and focus. A dialog that becomes a sheet rises to
   * its open detent.
   */
  protected override updated(): void {
    const presentation = this.#presentation.peek();
    const edge = this.#edge.peek();
    if (presentation === this.#rendered && (presentation !== "sheet" || edge === this.#renderedEdge)) return;
    this.#rendered = presentation;
    this.#renderedEdge = edge;
    if (!this.open) return;
    if (presentation === "sheet") this.#rise();
    else this.#unwatchSize();
    toastHostChanged();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#stopFocusWatch();
    const dialog = this.#dialog();
    this.#unwatchSize();
    if (dialog) dialogClosed(dialog);
    releasePageScroll(this.ownerDocument);
    this.#closings++;
    this.#closeTask = undefined;
    this.#question.closed();
  }

  /** A second Escape while asked about unsaved edits goes back to editing. */
  #escape(): void {
    if (this.#question.asking.peek()) this.#question.keep();
    else if (this.#dismissOnEscape.peek()) void this.close();
  }

  /** A sheet can be dismissed when Escape or a backdrop press can dismiss its dialog. */
  #dismissible(): boolean {
    return this.#dismissOnEscape.value || (this.#modal.value && this.#dismissOnBackdrop.value);
  }

  /**
   * A press on this dialog's own `<dialog>` is a backdrop press, and so is one
   * on its own sheet scroller and closed-position spacer, which cover the
   * backdrop. Presses inside a nested dialog never count.
   */
  /**
   * A click lands on the nearest element both ends share, so a drag from the
   * panel released over the backdrop is a click on the `<dialog>`. Only a press
   * that also began on the backdrop counts; a click with no press is a backdrop
   * click by its target alone.
   */
  #backdropClick(e: MouseEvent): boolean {
    const start = this.#pressStart;
    this.#pressStart = undefined;
    return this.#backdropHit(e.target) && (start === undefined || this.#backdropHit(start));
  }

  #backdropHit(target: EventTarget | null): boolean {
    const dialog = this.#dialog();
    if (!dialog || !target) return false;
    if (target === dialog) return true;
    const scroller = this.#scroller();
    return !!scroller && (target === scroller || target === scroller.querySelector(":scope > .aster-sheet-closed"));
  }

  /** Starts from the closed position, then scrolls to the one detent: the panel's height. */
  #rise(): void {
    const scroller = this.#scroller();
    if (!scroller) return;
    this.#touched = false;
    this.#risen = false;
    this.#scrollToPos(scroller, 0, "instant");
    this.#measure();
    this.#watchSize();
    if (motionAt(scroller) === "off") {
      this.#scrollToPos(scroller, this.#range(scroller), "instant");
      return;
    }
    // After the dialog's first painted frame: WebKit drops a smooth scroll started on a scroller that has not
    // been painted in the top layer yet.
    cancelAnimationFrame(this.#riseFrame);
    this.#riseFrame = requestAnimationFrame(() => {
      this.#riseFrame = requestAnimationFrame(() => {
        if (this.open && !this.#closing) this.#scrollToPos(scroller, this.#range(scroller), "smooth");
      });
    });
  }

  #press(down: boolean, cancelled = false): void {
    this.#touched = true;
    this.#pressing = down;
    this.#lastScroll = undefined;
    clearTimeout(this.#tapTimer);
    // A press released at open that no scroll follows was a tap: it did not move the sheet. A fling's first scroll
    // can arrive after the release, so this waits; a cancelled press is the browser taking it over for panning.
    if (!down && !cancelled && this.#atOpen()) {
      this.#tapTimer = window.setTimeout(() => {
        if (!this.#pressing && this.#atOpen()) this.#touched = false;
      }, SETTLE_MS);
    }
  }

  #atOpen(): boolean {
    const scroller = this.#scroller();
    return !scroller || this.#pos(scroller) >= this.#range(scroller) - 1;
  }

  /** A wheel or trackpad turn toward the closed edge, or one while the sheet is off open, counts as moving the sheet. */
  #wheel(e: WheelEvent): void {
    const toward = -sheetSign(this.#edge.peek()) * (this.#horizontal() ? e.deltaX : e.deltaY);
    if (toward > 0 || !this.#atOpen()) this.#touched = true;
  }

  #onScroll(): void {
    if (!this.#atOpen()) clearTimeout(this.#tapTimer);
    if (this.#slideFrame) return;
    this.#leaveIfReleased();
    cancelAnimationFrame(this.#measureFrame);
    this.#measureFrame = requestAnimationFrame(() => this.#measure());
    clearTimeout(this.#settleTimer);
    // WebKit can omit scrollend when a focus cuts a smooth scroll short, so a longer quiet spell, not mid-press,
    // also counts as settled there.
    this.#settleTimer = SCROLLEND
      ? window.setTimeout(() => { if (!this.#pressing) this.#settled(); }, SETTLE_MS * 3)
      : window.setTimeout(() => this.#settled(), SETTLE_MS);
  }

  /**
   * A sheet the person has let go of below half its travel, moving down, is
   * on its way to the closed position: snapping has already chosen it. The
   * sheet takes over from there at the same speed.
   */
  #leaveIfReleased(): void {
    const scroller = this.#scroller();
    if (!scroller) return;
    const now = performance.now();
    const top = this.#pos(scroller);
    const max = this.#range(scroller);
    const last = this.#lastScroll;
    this.#lastScroll = { t: now, top };
    if (this.#pressing || !this.#touched || this.#closing || !last || now <= last.t || !this.#dismissible()) return;
    if (!scroller.querySelector(":scope > .aster-sheet-closed") || this.#guarded()) return;
    const speed = (last.top - top) / (now - last.t);
    if (speed > SHEET_LEAVE_SPEED && top < max / 2) this.#slideClosed(speed);
  }

  /**
   * Dismissal is decided only here, once scrolling has stopped at the closed
   * position after the person moved the sheet (touch, pointer or wheel), or at
   * the end of a close's scroll. A close the person catches and pushes back to
   * open is abandoned. A scroll nobody made, such as a scroll into view of an
   * element inside, never dismisses.
   */
  #settled(): void {
    const scroller = this.#scroller();
    const dialog = this.#dialog();
    if (!scroller || !dialog?.open || this.#slideFrame) return;
    const max = this.#range(scroller);
    const pos = this.#pos(scroller);
    if (pos >= max - 1) {
      this.#closing = false;
      this.#risen = true;
      // A gesture that ended at open is over; the next one marks the sheet touched again.
      if (!this.#pressing) this.#touched = false;
    } else if (this.#closing) {
      if (pos <= 1) {
        this.#closing = false;
        dialog.close();
      }
    } else if (this.#touched) {
      if (pos <= 1 && this.#dismissible()) void this.close();
    } else {
      // Nobody moved it, wherever it stopped: a focus that cut the rise short, a scroll into view, find in page or
      // assistive technology. It goes back to open.
      // After a quiet spell: Chromium drops a smooth scroll requested while a focus's scroll into view is ending.
      clearTimeout(this.#returnTimer);
      this.#returnTimer = window.setTimeout(() => {
        if (this.open && !this.#closing && !this.#touched && !this.#atOpen())
          this.#scrollToPos(scroller, this.#range(scroller), motionAt(scroller) === "off" ? "instant" : "smooth");
      }, SETTLE_MS);
    }
  }

  /**
   * Publishes how much of the viewport the sheet covers, for the toasts above
   * it, and the fraction of the sheet in view, for its backdrop.
   */
  #measure(): void {
    const dialog = this.#dialog();
    const panel = this.#panel();
    if (!dialog || !panel) return;
    const edge = this.#edge.peek();
    const horizontal = this.#horizontal();
    const viewport = horizontal ? dialog.clientWidth : dialog.clientHeight;
    const box = panel.getBoundingClientRect();
    // The panel carries one viewport of its own background beyond its content.
    const height = Math.max(1, (horizontal ? box.width : box.height) - viewport);
    const inView = edge === "bottom" ? viewport - box.top : edge === "top" ? box.bottom : edge === "right" ? viewport - box.left : box.right;
    const visible = Math.min(height, Math.max(0, inView));
    // Toasts clear only a sheet that rises from the bottom.
    dialog.style.setProperty("--aster-sheet-visible", `${edge === "bottom" ? Math.round(visible) : 0}px`);
    dialog.style.setProperty("--shown", String(Math.round((visible / height) * 1000) / 1000));
  }

  /** Content that grows or shrinks moves the sheet's top edge without any scroll. */
  #watchSize(): void {
    const panel = this.#panel();
    if (!panel || typeof ResizeObserver === "undefined") return;
    this.#unwatchSize();
    this.#resize = new ResizeObserver(() => { this.#keepOpen(); this.#measure(); });
    this.#resize.observe(panel);
    this.#resize.observe(document.documentElement);
    window.visualViewport?.addEventListener("resize", this.#viewportChanged);
  }

  #unwatchSize(): void {
    this.#resize?.disconnect();
    this.#resize = undefined;
    window.visualViewport?.removeEventListener("resize", this.#viewportChanged);
  }

  readonly #viewportChanged = (): void => { this.#keepOpen(); };

  /**
   * A sheet at rest open stays open when the viewport changes under it, as when
   * the keyboard closes and the page grows back: snapping alone doesn't
   * restore it everywhere. A sheet the person is moving, or that is rising or
   * leaving, is left alone.
   */
  #keepOpen(): void {
    const scroller = this.#scroller();
    if (!scroller || !this.#risen || this.#pressing || this.#touched || this.#closing || this.#slideFrame || !this.open) return;
    const max = this.#range(scroller);
    if (this.#pos(scroller) < max - 1) this.#scrollToPos(scroller, max, "instant");
  }

  #panel(): HTMLElement | null {
    return this.#scroller()?.querySelector<HTMLElement>(":scope > .aster-dialog-panel") ?? null;
  }

  #scroller(): HTMLElement | null {
    return this.#dialog()?.querySelector(":scope > .aster-sheet-scroller") ?? null;
  }

  /**
   * An explicit function wins, then the policy. Content such as a form renders a task after
   * `show()`, so when "first" could only find a fallback (the Close button or the dialog), it looks
   * once more on the next frame, unless focus has moved or the dialog has closed meanwhile.
   */
  #focusInitial(explicit: HTMLElement | null | undefined, previous: HTMLElement | null): void {
    const dialog = this.#dialog();
    if (!dialog) return;
    this.#stopFocusWatch();
    const target = explicit ?? this.#policyTarget(dialog, previous);
    target?.focus();
    const policy = this.#policy();
    if (!explicit && !target && typeof policy === "function") {
      // Contents set just before `show()` are drawn after it, so a function that found nothing is asked once more.
      const held = document.activeElement;
      this.#focusFrame = requestAnimationFrame(() => { if (dialog.open && document.activeElement === held && this.#policy() === policy) policy()?.focus(); });
      return;
    }
    if (explicit || this.#policy() !== "first" || !target || this.#inBody(dialog, target)) return;
    // The content may arrive later, as a form whose model is still loading. Its first field takes
    // focus when it appears, unless the person has moved focus by then.
    const check = () => {
      if (!dialog.open || document.activeElement !== target) return this.#stopFocusWatch();
      const ready = this.#policyTarget(dialog, previous);
      if (ready && ready !== target && this.#inBody(dialog, ready)) { ready.focus(); this.#stopFocusWatch(); }
    };
    this.#focusFrame = requestAnimationFrame(check);
    this.#focusWatch = new MutationObserver(check);
    this.#focusWatch.observe(dialog, { childList: true, subtree: true });
  }

  #stopFocusWatch(): void {
    cancelAnimationFrame(this.#focusFrame);
    this.#focusWatch?.disconnect();
    this.#focusWatch = undefined;
  }

  #inBody(dialog: HTMLDialogElement, element: HTMLElement): boolean {
    return element.hasAttribute("autofocus") || !!dialog.querySelector(".aster-dialog-body")?.contains(element);
  }

  #policy(): "first" | "dialog" | "none" | (() => HTMLElement | null) {
    return this.#initialFocus.peek() ?? "first";
  }

  #policyTarget(dialog: HTMLDialogElement, previous: HTMLElement | null): HTMLElement | undefined {
    const mode = this.#policy();
    if (typeof mode === "function") return mode() ?? undefined;
    switch (mode) {
      case "none":
        // A modal dialog must contain focus; otherwise restore what was focused before show().
        return this.#modal.peek() ? dialog : (previous?.isConnected && !dialog.contains(previous) ? previous : undefined);
      case "dialog":
        return dialog;
      case "first": {
        // The body's controls come before the heading's Close button; a sheet's handle is never the target.
        const first = (root: Element | null | undefined) => [...root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []].find(el => isFocusable(el) && !el.classList.contains("aster-sheet-handle"));
        const autofocus = [...dialog.querySelectorAll<HTMLElement>("[autofocus]")].find(el => isRendered(el) && !isDisabled(el));
        return autofocus ?? first(dialog.querySelector(".aster-dialog-body")) ?? first(dialog) ?? dialog;
      }
    }
  }

  #closed(): void {
    this.#stopKeyboard?.();
    this.#stopKeyboard = undefined;
    const opener = this.#opener;
    this.#opener = null;
    // A slide-out stays at its end state until the next show, so the panel doesn't flash back while the dialog fades.
    cancelAnimationFrame(this.#slideFrame);
    this.#slideFrame = 0;
    cancelAnimationFrame(this.#riseFrame);
    this.#stopFocusWatch();
    this.#closing = false;
    this.#pressing = false;
    this.#lastScroll = undefined;
    this.#closings++;
    this.#closeTask = undefined;
    this.#question.closed();
    clearTimeout(this.#settleTimer);
    clearTimeout(this.#returnTimer);
    clearTimeout(this.#tapTimer);
    cancelAnimationFrame(this.#measureFrame);
    this.#unwatchSize();
    const dialog = this.#dialog();
    if (dialog) dialogClosed(dialog);
    releasePageScroll(this.ownerDocument);
    if (opener?.isConnected) opener.focus();
    this.emit("close");
  }

  #dialog(): HTMLDialogElement | null {
    return this.querySelector(":scope > dialog");
  }
}

function isFocusable(element: HTMLElement): boolean {
  return element.tabIndex >= 0 && !isDisabled(element) && element.getAttribute("aria-disabled") !== "true" && isRendered(element);
}

/** A control inside a disabled fieldset is disabled without the attribute; a custom element may carry the attribute alone. */
function isDisabled(element: HTMLElement): boolean {
  return element.hasAttribute("disabled") || element.matches(":disabled");
}

/** Drawn and visible, so focusing it has an effect. */
function isRendered(element: HTMLElement): boolean {
  return !(element instanceof HTMLInputElement && element.type === "hidden")
    && (typeof element.checkVisibility === "function" ? element.checkVisibility({ visibilityProperty: true }) : element.getClientRects().length > 0);
}

define("aster-dialog", Dialog);

/** Cubic ease in and out, for a sheet leaving from rest. */
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}
