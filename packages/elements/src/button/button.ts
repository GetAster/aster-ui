import "../tooltip/tooltip.ts";
import { html, nothing } from "lit-html";
import { AsterElement, define, read, type Bindable, type View } from "../base/element.ts";

/** A button's visual weight: neutral, accented, destructive, or quiet (no frame until hovered). */
export type ButtonTone = "secondary" | "primary" | "danger" | "quiet";
/** What a button opens, as `aria-haspopup`. */
export type ButtonPopup = "menu" | "dialog" | "listbox";
/** A button's size on the density scale. */
export type ButtonSize = "sm" | "md" | "lg";
/** Where a button's label sits against its icon: beside it, or under it as a tab-bar item. */
export type ButtonLayout = "inline" | "stacked";

/**
 * A button with every state: rest, hover, pressed, focus, busy and
 * disabled. Busy and confirmation swap the label in place; every label is
 * stacked in one grid cell, so the width never changes. While busy, clicks
 * are ignored and a submit doesn't fire.
 *
 * `disabled` is the native state: the button leaves the tab order and can't
 * be pressed. Prefer `reason` for an advisory refusal: the button stays
 * focusable, explains why in a tooltip, and its click is swallowed.
 *
 * With an icon, `labelled = false` draws the icon alone: the label is then
 * the hover text and the default accessible name. `accessibleLabel` can
 * supply a more specific name at rest.
 */
export class Button extends AsterElement {
  readonly #label = this.prop("");
  readonly #accessibleLabel = this.prop<string | undefined>(undefined);
  readonly #labelled = this.prop(true);
  readonly #busyLabel = this.prop<string | undefined>(undefined);
  readonly #confirmLabel = this.prop<string | undefined>(undefined);
  readonly #busy = this.prop<Bindable<boolean>>(false);
  readonly #popup = this.prop<ButtonPopup | undefined>(undefined);
  readonly #disclosure = this.prop(false);
  readonly #expanded = this.prop<Bindable<boolean> | undefined>(undefined);
  readonly #pressed = this.prop<Bindable<boolean> | undefined>(undefined);
  readonly #confirming = this.prop(false);
  readonly #tone = this.prop<ButtonTone>("secondary");
  readonly #size = this.prop<ButtonSize>("md");
  readonly #layout = this.prop<ButtonLayout>("inline");
  readonly #disabled = this.prop(false);
  readonly #type = this.prop<"button" | "submit">("button");
  readonly #icon = this.prop<View>(nothing);
  readonly #reason = this.prop<string | undefined>(undefined);
  #confirmTimer: ReturnType<typeof setTimeout> | undefined;

  get label(): string {
    return this.#label.value;
  }
  set label(v: string) {
    this.#label.value = v;
  }
  /** Overrides the accessible name while the rest label is showing. */
  get accessibleLabel(): string | undefined {
    return this.#accessibleLabel.value;
  }
  set accessibleLabel(v: string | undefined) {
    if (v !== undefined && typeof v !== "string") throw new TypeError("accessibleLabel must be text");
    this.#accessibleLabel.value = v;
  }
  /** Show the label beside the icon. An icon-only button uses the label as hover text and its default accessible name. Default `true`; a button without an icon always shows its label. */
  get labelled(): boolean {
    return this.#labelled.value;
  }
  set labelled(v: boolean) {
    this.#labelled.value = v;
  }
  /** Shown while busy, such as "Inviting…". */
  get busyLabel(): string | undefined {
    return this.#busyLabel.value;
  }
  set busyLabel(v: string | undefined) {
    this.#busyLabel.value = v;
  }
  /** Shown briefly by `confirm()`, such as "Copied". */
  get confirmLabel(): string | undefined {
    return this.#confirmLabel.value;
  }
  set confirmLabel(v: string | undefined) {
    this.#confirmLabel.value = v;
  }
  get busy(): Bindable<boolean> {
    return this.#busy.value;
  }
  set busy(v: Bindable<boolean>) {
    this.#busy.value = v;
  }
  /** What the button opens, rendered as `aria-haspopup`. Default `undefined`: no attribute. */
  get popup(): ButtonPopup | undefined {
    return this.#popup.value;
  }
  set popup(v: ButtonPopup | undefined) {
    if (v !== undefined && v !== "menu" && v !== "dialog" && v !== "listbox") throw new TypeError('popup must be "menu", "dialog", "listbox" or undefined');
    this.#popup.value = v;
  }
  /** Draws a trailing chevron that shows the button opens a menu or list. It applies to `popup` `"menu"` or `"listbox"` in an inline layout and changes neither the accessible name nor the state attributes. Default `false`. */
  get disclosure(): boolean {
    return this.#disclosure.value;
  }
  set disclosure(v: boolean) {
    this.#disclosure.value = v;
  }
  /** Whether what the button opens is showing, rendered as `aria-expanded`. Bind a signal such as `menu.opened`. Default `undefined`: no attribute. */
  get expanded(): Bindable<boolean> | undefined {
    return this.#expanded.value;
  }
  set expanded(v: Bindable<boolean> | undefined) {
    this.#expanded.value = v;
  }
  /** Makes it a toggle button: whether it's on, rendered as `aria-pressed` and drawn pressed in. The page flips it on `click`. Default `undefined`: an ordinary button. */
  get pressed(): Bindable<boolean> | undefined {
    return this.#pressed.value;
  }
  set pressed(v: Bindable<boolean> | undefined) {
    this.#pressed.value = v;
  }
  /** Sugar for `tone`: `"primary"` or `"secondary"`. A `"danger"` or `"quiet"` tone reads back as secondary. */
  get variant(): "secondary" | "primary" {
    return this.#tone.value === "primary" ? "primary" : "secondary";
  }
  set variant(v: "secondary" | "primary") {
    if (v !== "secondary" && v !== "primary") throw new TypeError('variant must be "secondary" or "primary"');
    this.#tone.value = v;
  }
  /** The button's visual weight. Default `"secondary"`. */
  get tone(): ButtonTone {
    return this.#tone.value;
  }
  set tone(v: ButtonTone) {
    if (v !== "secondary" && v !== "primary" && v !== "danger" && v !== "quiet") throw new TypeError('tone must be "secondary", "primary", "danger" or "quiet"');
    this.#tone.value = v;
  }
  /** The button's size. Default `"md"`. */
  get size(): ButtonSize {
    return this.#size.value;
  }
  set size(v: ButtonSize) {
    if (v !== "sm" && v !== "md" && v !== "lg") throw new TypeError('size must be "sm", "md" or "lg"');
    this.#size.value = v;
  }
  /** Where the label sits against the icon: `"inline"` beside it, or `"stacked"` under it, small, as a tab-bar item. Default `"inline"`. Without an icon, or with `labelled = false`, the layout has no effect. */
  get layout(): ButtonLayout {
    return this.#layout.value;
  }
  set layout(v: ButtonLayout) {
    if (v !== "inline" && v !== "stacked") throw new TypeError('layout must be "inline" or "stacked"');
    this.#layout.value = v;
  }
  /** The native disabled state: out of the tab order, and no click or submit. Default `false`. */
  get disabled(): boolean {
    return this.#disabled.value;
  }
  set disabled(v: boolean) {
    this.#disabled.value = v;
  }
  get type(): "button" | "submit" {
    return this.#type.value;
  }
  set type(v: "button" | "submit") {
    this.#type.value = v;
  }
  get icon(): View {
    return this.#icon.value;
  }
  set icon(v: View) {
    this.#icon.value = v;
  }
  /** Why the button can't act now. Setting it disables the button without removing it from the tab order. */
  get reason(): string | undefined {
    return this.#reason.value;
  }
  set reason(v: string | undefined) {
    this.#reason.value = v;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.listen(this, "click", (e) => this.#guard(e), { capture: true });
  }

  /** Shows the confirm label in place for a moment. */
  confirm(ms = 1600): void {
    clearTimeout(this.#confirmTimer);
    this.#confirming.value = true;
    this.#confirmTimer = setTimeout(() => (this.#confirming.value = false), ms);
  }

  override focus(options?: FocusOptions): void {
    this.querySelector("button")?.focus(options);
  }

  protected render(): View {
    const busy = read(this.#busy.value);
    const confirming = this.#confirming.value;
    const labels = [this.#label.value, this.#busyLabel.value, this.#confirmLabel.value];
    const showing = busy && labels[1] ? 1 : confirming && labels[2] ? 2 : 0;
    const reason = this.#reason.value;
    const disabled = this.#disabled.value;
    const icon = this.#icon.value;
    const iconOnly = !this.#labelled.value && icon !== nothing;
    const expanded = this.#expanded.value === undefined ? undefined : read(this.#expanded.value);
    const popup = this.#popup.value;
    const disclosure = this.#disclosure.value && (popup === "menu" || popup === "listbox") && this.#layout.value === "inline";
    const pressed = this.#pressed.value === undefined ? undefined : read(this.#pressed.value);
    const iconLabel = iconOnly ? labels[showing] : undefined;
    const name = (showing === 0 ? this.#accessibleLabel.value?.trim() : undefined) || iconLabel;
    // The reason is the button's tooltip and description; the native title only repeats an icon button's name.
    return html`<aster-tooltip .text=${reason ?? ""}><button class="aster-button" type=${this.#type.value} data-tone=${this.#tone.value}
      data-variant=${this.#tone.value === "primary" ? "primary" : "secondary"} data-size=${this.#size.value}
      data-layout=${!iconOnly && icon !== nothing ? this.#layout.value : "inline"} ?data-icon-only=${iconOnly} ?data-disclosure=${disclosure} ?disabled=${disabled}
      aria-busy=${busy ? "true" : "false"} aria-disabled=${reason && !disabled ? "true" : nothing}
      aria-haspopup=${popup ?? nothing} aria-expanded=${expanded === undefined ? nothing : expanded ? "true" : "false"}
      aria-pressed=${pressed === undefined ? nothing : pressed ? "true" : "false"}
      aria-label=${name || nothing} title=${reason ? nothing : iconLabel || nothing}>
      ${icon}
      ${iconOnly ? nothing : html`<span class="aster-label-swap">
        ${labels.map((l, i) => (l === undefined ? nothing : html`<span ?data-off=${i !== showing}>${l}</span>`))}
      </span>`}
      ${disclosure ? html`<svg class="aster-button-chevron" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.8 5 6.8l3-3"/></svg>` : nothing}
    </button></aster-tooltip>`;
  }

  #guard(e: MouseEvent): void {
    if (this.#disabled.peek() || read(this.#busy.peek()) || this.#reason.peek()) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
}

define("aster-button", Button);
