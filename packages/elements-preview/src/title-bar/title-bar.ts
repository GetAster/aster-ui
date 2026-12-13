import { AsterElement, claimInset, compositeTypes as t, define, defineMessages, type InsetClaim, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";

const TITLE_BAR_TEXT = defineMessages("aster.titleBar", { titleBar: "Title bar" });

/** What the title bar shows. */
export interface TitleBarChrome {
  /** The centred title. Default `true`; a hidden title still names the bar. */
  title?: boolean;
}

interface WindowControlsOverlay extends EventTarget {
  readonly visible: boolean;
}

const view = t.custom("View", (value): value is View =>
  value === nothing || (typeof value === "object" && value !== null && "_$litType$" in value), { asterType: "View" });
const titleBarChrome = t.object({ title: t.optional(t.boolean) });

/**
 * The title bar of a frameless window or installed app: a leading View, a
 * centred title and trailing actions. Its own background and title are drag
 * regions; the controls in the two slots are not.
 *
 * A bar that is fixed or sticky at the top publishes its bottom edge as
 * `--aster-measured-title-bar`, which `--aster-inset-top` includes. Native
 * window buttons belong to the host.
 */
export class TitleBar extends AsterElement {
  static readonly tag = "aster-title-bar";
  static readonly contract = Object.freeze({
    title: t.optional(t.string),
    content: t.optional(view),
    actions: t.optional(view),
    chrome: t.optional(titleBarChrome),
  });

  readonly #title = this.prop("");
  readonly #content = this.prop<View>(nothing);
  readonly #actions = this.prop<View>(nothing);
  readonly #chrome = this.prop<TitleBarChrome>({});
  #claim: InsetClaim | undefined;

  /** The title, centred between the two slots. */
  override get title(): string { return this.#title.value; }
  override set title(v: string) { this.#title.value = v; }
  /** The leading View, such as a menu or a back button. */
  get content(): View { return this.#content.value; }
  set content(v: View) { this.#content.value = v; }
  /** The trailing View, such as toolbar actions. */
  get actions(): View { return this.#actions.value; }
  set actions(v: View) { this.#actions.value = v; }
  /** Presentational chrome. Default `{}`; omitted fields keep their defaults. */
  get chrome(): TitleBarChrome { return this.#chrome.value; }
  set chrome(v: TitleBarChrome | undefined) { this.#chrome.value = Object.freeze({ ...(v ?? {}) }); }
  /** Sugar for `chrome.title`. Default `true`. */
  get showTitle(): boolean { return this.#chrome.value.title !== false; }
  set showTitle(v: boolean) { this.#chrome.value = Object.freeze({ ...this.#chrome.peek(), title: v }); }

  override connectedCallback(): void {
    super.connectedCallback();
    const overlay = (navigator as Navigator & { windowControlsOverlay?: WindowControlsOverlay }).windowControlsOverlay;
    const update = () => {
      this.toggleAttribute("data-overlay", overlay?.visible === true);
      this.#measure();
    };
    // A moved edge changes no size, so the observer alone would miss it.
    const observer = new ResizeObserver(() => this.#measure());
    observer.observe(this, { box: "border-box" });
    overlay?.addEventListener("geometrychange", update);
    this.listen(window, "resize", update);
    this.onDisconnect(() => {
      observer.disconnect();
      overlay?.removeEventListener("geometrychange", update);
      this.#claim?.release();
      this.#claim = undefined;
    });
    update();
  }

  /** Publishes the block-end edge while the bar is pinned to the top, and releases it otherwise. */
  #measure(): void {
    const style = getComputedStyle(this);
    const pinned = (style.position === "fixed" || style.position === "sticky") && style.top !== "auto" && style.display !== "none";
    if (!pinned) {
      this.#claim?.release();
      this.#claim = undefined;
      return;
    }
    this.#claim ??= claimInset("--aster-measured-title-bar");
    this.#claim.set(this.getBoundingClientRect().bottom);
  }

  protected override updated(): void {
    this.setAttribute("role", "group");
    this.setAttribute("aria-label", this.#title.peek().trim() || TITLE_BAR_TEXT.text(this, "titleBar"));
    this.#measure();
  }

  protected render(): View {
    const title = this.#title.value;
    const shown = this.#chrome.value.title !== false && title.trim() !== "";
    return html`<div class="aster-title-bar-fill" data-tauri-drag-region aria-hidden="true"></div>
      <div class="aster-title-bar-content">${this.#content.value}</div>
      ${shown ? html`<span class="aster-title-bar-title" data-tauri-drag-region aria-hidden="true">${title}</span>` : nothing}
      <div class="aster-title-bar-actions">${this.#actions.value}</div>`;
  }
}

define(TitleBar.tag, TitleBar);
