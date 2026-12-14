import { signal, type ReadonlySignal } from "@preact/signals-core";
import type { PageScope } from "@getaster/data";
import { html, nothing } from "lit-html";
import { AsterElement, define, provideScope, uid, type View } from "../base/element.ts";
import { inlineStep } from "../base/direction.ts";
import { layoutControl, windowBar, type LayoutAction } from "../window/chrome.ts";
import { openWhen } from "../overlay/anchor.ts";
// Registers aster-menu, which the template renders; the class is only used as a type.
import "../menu/menu.ts";
import type { Menu, MenuItem } from "../menu/menu.ts";
import type { DashboardConfig, DashboardWidget } from "./layout.ts";
import { defineMessages } from "../messages/messages.ts";

const WIDGET_TEXT = defineMessages("aster.dashboardWidget", {
  move: "Move {title}",
  moveHelp: "Drag onto another widget, use the arrow keys, or choose a position below.",
  resize: "Resize {title}",
  resizeHelp: "Use left and right to change width, up and down to change height, or choose a size adjustment below.",
  actions: "Actions for {title}",
  maximize: "Maximize {title}",
  restore: "Restore {title}",
  remove: "Remove {title}",
  unavailable: "Widget content unavailable.",
  loading: "Loading widget…",
  retry: "Retry widget",
  unknownType: "This widget type is unavailable. Its saved configuration is retained.",
  restoreFirst: "Restore this widget before changing its layout.",
  moveEarlier: "Move earlier",
  moveLater: "Move later",
  narrower: "Narrower",
  wider: "Wider",
  shorter: "Shorter",
  taller: "Taller",
  alreadyFirst: "Already first.",
  alreadyLast: "Already last.",
  alreadyNarrowest: "Already narrowest.",
  alreadyWidest: "Already widest.",
  alreadyShortest: "Already shortest.",
  alreadyTallest: "Already tallest.",
  layoutFor: "Layout for {title}",
});

export interface DashboardMount {
  readonly id: string;
  readonly scope: PageScope;
  readonly config: ReadonlySignal<DashboardConfig>;
  readonly signal: AbortSignal;
}

export interface DashboardSession {
  render(): View;
  dispose(): void;
  beforeRemove?(): boolean | Promise<boolean>;
}

export interface DashboardWidgetType {
  create(context: DashboardMount): DashboardSession | Promise<DashboardSession>;
}

interface Actions {
  move(by: number): void;
  resize(width: number, height: number): void;
  maximize(): void;
  remove(): void;
  retry(): void;
  drag(event: PointerEvent, moved: () => void): void;
  edges(): { first: boolean; last: boolean };
}

/** The dashboard owns sessions; native DOM moves only reconnect the view. */
export class DashboardPortlet extends AsterElement {
  readonly #widget = this.prop<DashboardWidget | undefined>(undefined);
  readonly #maximized = this.prop(false);
  readonly #busy = this.prop(false);
  readonly #status = this.prop<"unavailable" | "loading" | "ready" | "error">("unavailable");
  readonly #config = signal<DashboardConfig>({});
  readonly #id = uid("aster-widget");
  #scope!: PageScope;
  #actions!: Actions;
  #session: DashboardSession | undefined;
  #abort: AbortController | undefined;
  #generation = 0;
  #started = false;
  #dragged = false;

  initialize(widget: DashboardWidget, scope: PageScope, actions: Actions): void {
    this.#scope = scope;
    this.#actions = actions;
    provideScope(this, scope);
    this.setAttribute("role", "listitem");
    this.update(widget, false, false);
  }

  update(widget: DashboardWidget, maximized: boolean, busy: boolean): void {
    this.#widget.value = widget;
    this.#maximized.value = maximized;
    this.#busy.value = busy;
    if (JSON.stringify(widget.config ?? {}) !== JSON.stringify(this.#config.peek())) this.#config.value = widget.config ?? {};
    this.dataset.widget = widget.id;
    this.dataset.width = String(widget.width);
    this.dataset.height = String(widget.height);
  }

  async mount(type: DashboardWidgetType | undefined): Promise<void> {
    if (!type || this.#started) return;
    this.#started = true;
    const generation = ++this.#generation;
    const abort = new AbortController();
    this.#abort = abort;
    this.#status.value = "loading";
    try {
      const session = await type.create({ id: this.#widget.peek()!.id, config: this.#config, scope: this.#scope, signal: abort.signal });
      if (generation !== this.#generation || abort.signal.aborted) { session.dispose(); return; }
      this.#session = session;
      this.#status.value = "ready";
    } catch (error) {
      if (generation === this.#generation) this.#fail(error);
    }
  }

  async allowRemove(): Promise<boolean> { return await this.#session?.beforeRemove?.() ?? true; }

  dispose(): void {
    this.#generation++;
    this.#abort?.abort(); this.#abort = undefined;
    const session = this.#session; this.#session = undefined;
    this.#started = false;
    try { session?.dispose(); } catch (error) { this.#report(error); }
    this.#status.value = "unavailable";
  }

  focusActions(): void { this.querySelector<HTMLButtonElement>(".aster-widget-actions")?.focus(); }

  protected render(): View {
    const widget = this.#widget.value;
    if (!widget) return nothing;
    const max = this.#maximized.value;
    const busy = this.#busy.value;
    const moveLabel = WIDGET_TEXT.text(this, "move", { title: widget.title });
    const resizeLabel = WIDGET_TEXT.text(this, "resize", { title: widget.title });
    const actionsLabel = WIDGET_TEXT.text(this, "actions", { title: widget.title });
    const maximizeLabel = WIDGET_TEXT.text(this, max ? "restore" : "maximize", { title: widget.title });
    const removeLabel = WIDGET_TEXT.text(this, "remove", { title: widget.title });
    const { move, resize } = this.#layoutActions(widget);
    return html`<section class="aster-portlet" data-maximized=${String(max)} role=${max ? "dialog" : "region"}
      aria-modal=${max ? "false" : nothing} aria-labelledby=${this.#id} popover=${max ? "manual" : nothing}
      ${openWhen(max)} @keydown=${(event: KeyboardEvent) => {
        if (max && event.key === "Escape" && !event.defaultPrevented) {
          event.preventDefault(); event.stopPropagation(); this.#actions.maximize();
        }
      }}>
      ${windowBar(this.#id, widget.title, html`
        ${layoutControl({
          id: `${this.#id}-move`, label: moveLabel, help: WIDGET_TEXT.text(this, "moveHelp"), disabled: busy || max,
          icon: html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v12M2 8h12M8 2 6 4m2-2 2 2M2 8l2-2m-2 2 2 2M14 8l-2-2m2 2-2 2M8 14l-2-2m2 2 2-2"/></svg>`,
          actions: move, closeAfterAction: true, key: event => this.#key(event, false),
          drag: event => { this.#dragged = false; this.#actions.drag(event, () => { this.#dragged = true; }); },
          click: event => { if (event.detail > 0 && this.#dragged) event.preventDefault(); },
        })}
        ${layoutControl({
          id: `${this.#id}-resize`, label: resizeLabel, help: WIDGET_TEXT.text(this, "resizeHelp"), disabled: busy || max,
          icon: html`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13 13 3M7 3h6v6M3 7v6h6"/></svg>`,
          actions: resize, key: event => this.#key(event, true),
        })}
        <button type="button" class="aster-widget-actions" aria-label=${actionsLabel} title=${actionsLabel} aria-haspopup="menu" ?disabled=${busy}
          @click=${(event: MouseEvent) => this.#menu(event.currentTarget as HTMLElement)}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h.1M8 8h.1M13 8h.1" stroke-width="3"/></svg>
        </button>
        <button type="button" class="aster-widget-maximize" aria-label=${maximizeLabel} title=${maximizeLabel} ?disabled=${busy}
          @click=${() => this.#actions.maximize()}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3h10v10H3zM3 6h10"/></svg></button>
        <button type="button" aria-label=${removeLabel} title=${removeLabel} ?disabled=${busy} @click=${() => this.#actions.remove()}>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button>`)}
      <div class="aster-portlet-body" aria-busy=${String(this.#status.value === "loading")}>${this.#body()}</div>
      <aster-menu></aster-menu>
    </section>`;
  }

  #body(): View {
    switch (this.#status.value) {
      case "ready":
        try { return this.#session!.render(); }
        catch (error) {
          const generation = this.#generation;
          queueMicrotask(() => { if (generation === this.#generation && this.#status.peek() !== "error") this.#fail(error); });
          return html`<p role="status">${WIDGET_TEXT.text(this, "unavailable")}</p>`;
        }
      case "loading": return html`<p role="status">${WIDGET_TEXT.text(this, "loading")}</p>`;
      case "error": return html`<p role="status">${WIDGET_TEXT.text(this, "unavailable")} <button type="button" class="aster-button" @click=${() => this.#actions.retry()}>${WIDGET_TEXT.text(this, "retry")}</button></p>`;
      default: return html`<p role="status">${WIDGET_TEXT.text(this, "unknownType")}</p>`;
    }
  }

  #fail(error: unknown): void { this.#status.value = "error"; this.#report(error); }
  #report(error: unknown): void { this.emit("widgeterror", { id: this.#widget.peek()!.id, error }); }

  #key(event: KeyboardEvent, resize: boolean): void {
    if (this.#busy.peek() || this.#maximized.peek()) return;
    // Widgets flow along the reading direction, so an arrow that points toward the
    // inline end moves a widget later or makes it wider; in RTL that is Left.
    const flow = inlineStep(event.key, this);
    const changes: Record<string, [number, number]> = { ArrowLeft: [flow, 0], ArrowRight: [flow, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const by = changes[event.key];
    if (!by) return;
    event.preventDefault();
    if (resize) this.#actions.resize(by[0], by[1]);
    else this.#actions.move(by[0] || by[1]);
  }

  #layoutActions(widget: DashboardWidget): { move: LayoutAction[]; resize: LayoutAction[] } {
    const edges = this.#actions.edges();
    const disabled = this.#maximized.peek() ? WIDGET_TEXT.text(this, "restoreFirst") : undefined;
    const action = (label: string, reason: string | undefined, run: () => void): LayoutAction => ({ label, ...(reason ? { disabled: reason } : {}), run });
    const resize = [
      action(WIDGET_TEXT.text(this, "narrower"), disabled ?? (widget.width === 1 ? WIDGET_TEXT.text(this, "alreadyNarrowest") : undefined), () => this.#actions.resize(-1, 0)),
      action(WIDGET_TEXT.text(this, "wider"), disabled ?? (widget.width === 3 ? WIDGET_TEXT.text(this, "alreadyWidest") : undefined), () => this.#actions.resize(1, 0)),
      action(WIDGET_TEXT.text(this, "shorter"), disabled ?? (widget.height === 1 ? WIDGET_TEXT.text(this, "alreadyShortest") : undefined), () => this.#actions.resize(0, -1)),
      action(WIDGET_TEXT.text(this, "taller"), disabled ?? (widget.height === 3 ? WIDGET_TEXT.text(this, "alreadyTallest") : undefined), () => this.#actions.resize(0, 1)),
    ];
    const move = [
      action(WIDGET_TEXT.text(this, "moveEarlier"), disabled ?? (edges.first ? WIDGET_TEXT.text(this, "alreadyFirst") : undefined), () => this.#actions.move(-1)),
      action(WIDGET_TEXT.text(this, "moveLater"), disabled ?? (edges.last ? WIDGET_TEXT.text(this, "alreadyLast") : undefined), () => this.#actions.move(1)),
    ];
    return { move, resize };
  }

  #menu(anchor: HTMLElement): void {
    const widget = this.#widget.peek()!;
    const { move, resize } = this.#layoutActions(widget);
    const items: MenuItem[] = [...move, { kind: "separator" }, ...resize];
    const label = WIDGET_TEXT.text(this, "layoutFor", { title: widget.title });
    this.querySelector<Menu>("aster-menu")!.openFrom(anchor, items, label);
  }
}

define("aster-dashboard-widget", DashboardPortlet);
