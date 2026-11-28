import { noChange } from "lit-html";
import { directive, Directive, PartType, type ElementPart, type PartInfo } from "lit-html/directive.js";

/** CSS property (or custom property) to value. `null`, `undefined`, `false` and `""` leave it unset. */
export type StyleEntries = Readonly<Record<string, string | number | false | null | undefined>>;

/**
 * Sets inline style properties through the CSSOM (`style.setProperty`), from
 * the first render. A `style` attribute is parsed text, which a strict
 * `style-src-attr` policy blocks; CSSOM writes are not. lit's `styleMap` emits
 * attribute text on its first update, so it can't stand in.
 *
 * Usage: `<div ${styles({ "anchor-name": `--${id}` })}>`.
 *
 * The directive owns only the properties it was given on this element: others
 * the host set are left alone, a property it stops being given is removed, and
 * one the host overwrote since is not removed.
 */
class StylesDirective extends Directive {
  #element: HTMLElement | undefined;
  /** Property to the value this directive last wrote. */
  #owned = new Map<string, string>();

  constructor(info: PartInfo) {
    super(info);
    if (info.type !== PartType.ELEMENT) throw new Error("styles() is used as an element part: <div ${styles({...})}>");
  }

  render(_entries: StyleEntries): unknown {
    return noChange;
  }

  override update(part: ElementPart, [entries]: [StyleEntries]): unknown {
    const element = part.element as HTMLElement;
    // A part only ever belongs to one element; a new one means a fresh start.
    if (element !== this.#element) {
      this.#element = element;
      this.#owned.clear();
    }
    const style = element.style;
    const wanted = new Map<string, string>();
    for (const [name, value] of Object.entries(entries)) {
      if (value === null || value === undefined || value === false || value === "") continue;
      wanted.set(name, String(value));
    }
    for (const [name, written] of this.#owned) {
      if (wanted.has(name)) continue;
      if (style.getPropertyValue(name) === written) style.removeProperty(name);
      this.#owned.delete(name);
    }
    for (const [name, value] of wanted) {
      style.setProperty(name, value);
      // The engine may normalise the text; compare against what it kept.
      this.#owned.set(name, style.getPropertyValue(name));
    }
    return noChange;
  }
}

export const styles = directive(StylesDirective);
