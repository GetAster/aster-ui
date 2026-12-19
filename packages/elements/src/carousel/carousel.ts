import { html, nothing } from "lit-html";
import { inlineSpan, isRtl, scrollToStart } from "../base/direction.ts";
import { AsterElement, define, each, uid, type View } from "../base/element.ts";
import { motionAt } from "../motion.ts";
import { defineMessages } from "../messages/messages.ts";

const CAROUSEL_TEXT = defineMessages("aster.carousel", {
  slide: "{index} of {count}: {label}",
  previous: "Previous",
  next: "Next",
});

export interface Slide {
  readonly id?: string;
  /** Names the slide, after its position ("2 of 5: Brand refresh"). */
  readonly label: string;
  readonly view: View;
}

/**
 * A row of cards that snaps one at a time, the next one peeking in (the APG
 * carousel pattern, without rotation): Previous and Next, and "n of m" said
 * as it changes. Scrolling, swiping and the buttons all move it; the current
 * slide is whichever is most in view. When every slide fits, there are no
 * buttons.
 */
export class Carousel extends AsterElement {
  readonly #slides = this.prop<readonly Slide[]>([]);
  readonly #label = this.prop("");
  readonly #index = this.prop(0);
  /** The slides don't all fit: only then are there places to move to. */
  readonly #overflows = this.prop(false);
  #resize: ResizeObserver | undefined;
  #resizeFrame = 0;
  readonly #id = uid("aster-carousel");
  #observer: IntersectionObserver | undefined;
  /** Rebuilt when descriptors change or the element reconnects. */
  #observed: readonly Slide[] | undefined;
  #restoreId: string | undefined;
  #restoreFocus: HTMLElement | undefined;

  get slides(): readonly Slide[] {
    return this.#slides.value;
  }
  set slides(v: readonly Slide[]) {
    const ids = v.filter(s => s.id !== undefined).map(s => s.id);
    if (new Set(ids).size !== ids.length || ids.some(id => !id)) throw new TypeError("Carousel slide IDs must be unique and nonempty");
    const current = this.#slides.peek()[this.#index.peek()]?.id;
    const active = document.activeElement;
    this.#restoreFocus = active instanceof HTMLElement && active.closest("aster-carousel") === this ? active : undefined;
    this.#restoreId = current && v.some(s => s.id === current) ? current : undefined;
    this.#slides.value = [...v];
  }
  get label(): string {
    return this.#label.value;
  }
  set label(v: string) {
    this.#label.value = v;
  }
  /** The slide most in view. */
  get index(): number {
    return this.#index.value;
  }

  /** Brings a slide into view, smoothly unless motion is off here. */
  show(index: number): void {
    const slides = this.#slideEls();
    const target = slides[Math.max(0, Math.min(slides.length - 1, index))];
    const rail = this.querySelector<HTMLElement>(".aster-carousel-rail");
    if (!target || !rail) return;
    const behavior = motionAt(rail) === "off" ? "instant" : "smooth";
    scrollToStart(rail, this.#offsetOf(target, slides[0]), behavior as ScrollBehavior);
  }

  /** How far `slide` starts from the first slide along the reading direction. */
  #offsetOf(slide: HTMLElement, first: HTMLElement | undefined): number {
    return first ? inlineSpan(slide.getBoundingClientRect(), first.getBoundingClientRect(), isRtl(this)).start : 0;
  }

  override disconnectedCallback(): void {
    this.#observer?.disconnect();
    this.#resize?.disconnect();
    cancelAnimationFrame(this.#resizeFrame);
    this.#resizeFrame = 0;
    this.#observed = undefined;
    super.disconnectedCallback();
  }

  protected render(): View {
    const slides = this.#slides.value;
    const index = Math.min(this.#index.value, Math.max(0, slides.length - 1));
    const arrow = (back: boolean) => html`<svg viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d=${back ? "m10 3-5 5 5 5" : "m6 3 5 5-5 5"}/></svg>`;
    return html`<section class="aster-carousel" aria-roledescription="carousel" aria-label=${this.#label.value}>
      <div class="aster-carousel-rail" id=${`${this.#id}-rail`}>
        ${each(slides.map((slide, index) => ({ slide, index })), x => x.slide.id === undefined ? `index:${x.index}` : `id:${x.slide.id}`, ({ slide: s, index: i }) => html`<div class="aster-carousel-slide" role="group" aria-roledescription="slide"
            aria-label=${CAROUSEL_TEXT.text(this, "slide", { index: i + 1, count: slides.length, label: s.label })} data-index=${i}>${s.view}</div>`)}
      </div>
      ${slides.length > 1 && this.#overflows.value
        ? html`<div class="aster-carousel-nav">
            <span aria-live="polite" aria-atomic="true">${index + 1} of ${slides.length}</span>
            <button type="button" aria-controls=${`${this.#id}-rail`} aria-label=${CAROUSEL_TEXT.text(this, "previous")} title=${CAROUSEL_TEXT.text(this, "previous")} ?disabled=${index === 0} @click=${() => this.show(index - 1)}>${arrow(true)}</button>
            <button type="button" aria-controls=${`${this.#id}-rail`} aria-label=${CAROUSEL_TEXT.text(this, "next")} title=${CAROUSEL_TEXT.text(this, "next")} ?disabled=${index === slides.length - 1} @click=${() => this.show(index + 1)}>${arrow(false)}</button>
          </div>`
        : nothing}
    </section>`;
  }

  protected override updated(): void {
    if (this.#observed !== this.#slides.peek()) {
      this.#observe();
      if (this.#restoreId) {
        const index = this.#slides.peek().findIndex(s => s.id === this.#restoreId);
        this.#restoreId = undefined;
        if (index >= 0) {
          this.#index.value = index;
          const rail = this.querySelector<HTMLElement>(".aster-carousel-rail"), slide = this.#slideEls()[index], first = this.#slideEls()[0];
          if (rail && slide && first) scrollToStart(rail, this.#offsetOf(slide, first));
        }
      }
    }
    const focused = this.#restoreFocus;
    this.#restoreFocus = undefined;
    if (focused?.isConnected && (document.activeElement === document.body || document.activeElement === focused)) focused.focus({ preventScroll: true });
  }

  /** The slide most in view becomes current. */
  #observe(): void {
    const rail = this.querySelector<HTMLElement>(".aster-carousel-rail");
    if (!rail) return;
    this.#observer?.disconnect();
    this.#observed = this.#slides.peek();
    this.#index.value = Math.min(this.#index.peek(), Math.max(0, this.#slides.peek().length - 1));
    const ratios = new Map<number, number>();
    this.#observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(Number((e.target as HTMLElement).dataset.index), e.intersectionRatio);
        let best = this.#index.peek();
        let most = -1;
        for (const [i, r] of ratios) if (r > most + 0.01 || (Math.abs(r - most) <= 0.01 && i < best)) [best, most] = [i, r];
        if (most > 0) this.#index.value = best;
      },
      { root: rail, threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const el of this.#slideEls()) this.#observer.observe(el);
    this.#resize?.disconnect();
    this.#resize = new ResizeObserver(() => {
      // Adding navigation changes the rail's layout; commit outside observer delivery.
      if (this.#resizeFrame) return;
      this.#resizeFrame = requestAnimationFrame(() => {
        this.#resizeFrame = 0;
        this.#overflows.value = rail.scrollWidth > rail.clientWidth + 1;
      });
    });
    this.#resize.observe(rail);
    for (const el of this.#slideEls()) this.#resize.observe(el);
  }

  #slideEls(): HTMLElement[] {
    return [...this.querySelectorAll<HTMLElement>(".aster-carousel-slide")].filter(el => el.closest("aster-carousel") === this);
  }
}

define("aster-carousel", Carousel);
