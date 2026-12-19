import { AsterElement, compositeTypes as t, define, defineMessages, each, motionContract, uid, type MotionOptions, type MotionSetting, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";

const HIERARCHY_TEXT = defineMessages("aster.hierarchy", { contextPath: "Context path", back: "← Back to {title}" });

export interface HierarchyLevel {
  readonly id: string;
  readonly title: string;
  readonly summary?: string;
  readonly actions?: View;
  readonly content: View;
}

function levelsValid(value: unknown): value is readonly HierarchyLevel[] {
  if (!Array.isArray(value)) return false;
  const view = (v: unknown) => v === nothing || !!v && typeof v === "object" && "_$litType$" in v;
  return new Set(value.map(l => l?.id)).size === value.length && value.every(l => l && typeof l.id === "string" && l.id.length > 0 && typeof l.title === "string" && l.title.trim().length > 0
    && (l.summary === undefined || typeof l.summary === "string") && (l.actions === undefined || view(l.actions)) && view(l.content));
}

/** How a newly opened level enters. */
export type HierarchyEntry = "none" | "slide";

/** Controlled navigation; hosts retain or dispose their own keyed sessions. */
export class ContextualHierarchy extends AsterElement {
  static readonly tag = "aster-contextual-hierarchy";
  static readonly contract = Object.freeze({
    levels: t.optional(t.custom("context levels with unique IDs and templates", levelsValid, { type: "array", items: { type: "object", required: ["id", "title", "content"], properties: { id: { type: "string" }, title: { type: "string" }, summary: { type: "string" }, content: { asterType: "View" }, actions: { asterType: "View" } } } })),
    navigationVisible: t.optional(t.boolean),
    entry: t.optional(t.custom("none or slide", (v): v is HierarchyEntry => v === "none" || v === "slide", { enum: ["none", "slide"] })),
    motion: t.optional(t.custom("inherit, off or on, or { enabled, effects }; none or slide set entry", (v): v is MotionSetting | MotionOptions | HierarchyEntry => v === "none" || v === "slide" || motionContract.validate(v), { anyOf: [{ enum: ["none", "slide"] }, motionContract.schema] })),
  });
  readonly #levels = this.prop<readonly HierarchyLevel[]>([]);
  readonly #navigationVisible = this.prop(true);
  readonly #entry = this.prop<HierarchyEntry>("none");
  readonly #direction = this.prop<"forward" | "back">("forward");
  readonly #id = uid("aster-hierarchy");
  readonly #positions = new Map<string, { top: number; focus: HTMLElement | null }>();
  #opener: HTMLElement | null = null;
  #transition: { back: boolean; id: string } | undefined;

  /** Pointer activation does not focus buttons in every browser; pass the actual opener. */
  navigate(levels: readonly HierarchyLevel[], opener?: HTMLElement): void {
    this.#opener = opener ?? null;
    try { this.levels = levels; } finally { this.#opener = null; }
  }

  get levels() { return this.#levels.value; }
  get navigationVisible() { return this.#navigationVisible.value; }
  set navigationVisible(v: boolean) { this.#navigationVisible.value = v; }
  /** How a newly opened level enters; it plays only where motion is on. */
  get entry(): HierarchyEntry { return this.#entry.value; }
  set entry(v: HierarchyEntry) {
    if (v !== "none" && v !== "slide") throw new TypeError("Unknown hierarchy entry");
    this.#entry.value = v;
  }
  /** The shared motion setting. `"none"` and `"slide"` are accepted for compatibility and set {@link entry}. */
  override get motion(): MotionSetting | MotionOptions { return super.motion; }
  override set motion(v: MotionSetting | MotionOptions | HierarchyEntry) {
    if (v === "none" || v === "slide") this.entry = v;
    else super.motion = v;
  }
  set levels(v: readonly HierarchyLevel[]) {
    if (!levelsValid(v)) throw new TypeError("Hierarchy levels need unique IDs, titles and content templates");
    const old = this.#levels.peek(), previous = old.at(-1), next = v.at(-1);
    if (previous && previous.id !== next?.id) {
      const pane = this.#pane(previous.id);
      const active = this.#opener ?? document.activeElement;
      this.#positions.set(previous.id, { top: pane?.scrollTop ?? 0, focus: active instanceof HTMLElement && pane?.contains(active) ? active : null });
    }
    if (next && previous && previous.id !== next.id) {
      const back = old.some(l => l.id === next.id);
      this.#direction.value = back ? "back" : "forward";
      this.#transition = { back, id: next.id };
    }
    const ids = new Set(v.map(l => l.id));
    for (const id of this.#positions.keys()) if (!ids.has(id)) this.#positions.delete(id);
    this.#levels.value = [...v];
  }

  #pane(id: string): HTMLElement | undefined {
    return [...this.querySelectorAll<HTMLElement>("[data-hierarchy-level]")].find(el => el.dataset.hierarchyLevel === id && el.closest("aster-contextual-hierarchy") === this);
  }

  protected render(): View {
    const levels = this.#levels.value, current = levels.at(-1);
    return html`<div class="aster-hierarchy" data-entry=${this.#entry.value} data-direction=${this.#direction.value}>
      ${this.#navigationVisible.value && levels.length > 1 ? html`<nav aria-label=${HIERARCHY_TEXT.text(this, "contextPath")}><button type="button" @click=${() => this.emit("back", { id: levels.at(-2)!.id })}>${HIERARCHY_TEXT.text(this, "back", { title: levels.at(-2)!.title })}</button>
        <span>${levels.map(l => l.title).join(" / ")}</span></nav>` : nothing}
      ${each(levels, l => l.id, l => html`<section class="aster-hierarchy-level" data-hierarchy-level=${l.id} ?hidden=${l.id !== current?.id} ?inert=${l.id !== current?.id}
        aria-labelledby=${`${this.#id}-${encodeURIComponent(l.id)}`}>
        <header><div><h3 tabindex="-1" id=${`${this.#id}-${encodeURIComponent(l.id)}`}>${l.title}</h3>${l.summary ? html`<p>${l.summary}</p>` : nothing}</div>${l.actions ?? nothing}</header>
        ${l.content}
      </section>`)}
    </div>`;
  }

  protected override updated(): void {
    const transition = this.#transition;
    if (!transition) return;
    this.#transition = undefined;
    const pane = this.#pane(transition.id), position = this.#positions.get(transition.id);
    if (!pane) return;
    pane.scrollTop = transition.back ? position?.top ?? 0 : 0;
    const focus = transition.back && position?.focus?.isConnected && pane.contains(position.focus) ? position.focus : pane.querySelector<HTMLElement>("h3");
    focus?.focus({ preventScroll: true });
  }
}

define("aster-contextual-hierarchy", ContextualHierarchy);
