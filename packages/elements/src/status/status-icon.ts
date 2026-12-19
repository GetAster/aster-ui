import type { Messages } from "@getaster/data";
import { html, nothing } from "lit-html";
import { AsterElement, define, type View } from "../base/element.ts";
import { messagesOf } from "../messages/messages.ts";
import "../tooltip/tooltip.ts";
import { STATUS_GLYPHS, type StatusKind } from "./glyphs.ts";
import { STATUS_TEXT, STATUS_TONES, validateStatusIconLabels, validateStatusKind, type StatusIconLabels, type StatusIconSize } from "./config.ts";

export { STATUS_KINDS, type StatusKind } from "./glyphs.ts";
export { validateStatusIconLabels, type StatusIconLabels, type StatusIconSize } from "./config.ts";

export interface StatusGlyphOptions {
  readonly status: StatusKind;
  /** The accessible name. Default: the status word. */
  readonly label?: string | undefined;
  /** `false` is for an icon beside text that already says the status: the glyph is hidden from assistive technology, or, with a `reason`, named by the reason alone so neither is announced twice. */
  readonly labelled?: boolean | undefined;
  /** Why: the accessible description. An icon with a reason takes focus. */
  readonly reason?: string | undefined;
  readonly size?: StatusIconSize | undefined;
  /** The page messages, for the status word when no `label` is given. */
  readonly messages?: Messages | undefined;
}

/** The glyph's markup, shared by the element and grid cells. */
export function statusGlyph(o: StatusGlyphOptions): View {
  const reason = o.reason?.trim() ? o.reason : undefined;
  const exposed = o.labelled !== false || reason !== undefined;
  // Beside its own word, a focusable icon still needs a name: the reason, which the tooltip then does not repeat as a description.
  const name = o.labelled === false && reason !== undefined ? reason : o.label || STATUS_TEXT.in(o.messages, o.status);
  // The tooltip is always there, so the glyph is not rebuilt when a reason comes or goes.
  return html`<aster-tooltip .text=${reason ?? ""} .focusable=${true}><span class="aster-status-icon" data-status=${o.status} data-tone=${STATUS_TONES[o.status]} data-size=${o.size ?? "inline"}
    role=${exposed ? "img" : nothing} aria-label=${exposed ? name : nothing} aria-hidden=${exposed ? nothing : "true"}>${STATUS_GLYPHS[o.status]}</span></aster-tooltip>`;
}

/**
 * A status flag: one of six glyphs whose shape, not only its colour, says the
 * status, with the status word as its accessible name. A `reason` becomes the
 * accessible description and makes the icon focusable.
 */
export class StatusIcon extends AsterElement {
  readonly #status = this.prop<StatusKind>("unknown");
  readonly #label = this.prop("");
  readonly #labels = this.prop<StatusIconLabels>({});
  readonly #labelled = this.prop(true);
  readonly #reason = this.prop("");
  readonly #size = this.prop<StatusIconSize>("inline");

  /** `ok`, `warning`, `error`, `info`, `pending` or `unknown`. Default `unknown`. */
  get status(): StatusKind { return this.#status.value; }
  set status(v: StatusKind) { this.#status.value = validateStatusKind(v); }
  /** The accessible name. Default: the status word from `labels`. */
  get label(): string { return this.#label.value; }
  set label(v: string) { this.#label.value = v ?? ""; }
  /** The status words, for localisation. Defaults: OK, Warning, Error, Information, Pending, Unknown. */
  get labels(): StatusIconLabels { return this.#labels.value; }
  set labels(v: StatusIconLabels) { this.#labels.value = validateStatusIconLabels(v); }
  /** `false` when adjacent text already says the status; the glyph is then hidden from assistive technology. Default `true`. */
  get labelled(): boolean { return this.#labelled.value; }
  set labelled(v: boolean) { this.#labelled.value = v !== false; }
  /** Why the status applies. It is the accessible description, and the icon takes focus. */
  get reason(): string { return this.#reason.value; }
  set reason(v: string) { this.#reason.value = v ?? ""; }
  /** `inline` (1em, default) or `control` (16px). */
  get size(): StatusIconSize { return this.#size.value; }
  set size(v: StatusIconSize) {
    if (v !== "inline" && v !== "control") throw new TypeError('size must be "inline" or "control"');
    this.#size.value = v;
  }

  protected render(): View {
    const status = this.#status.value;
    return statusGlyph({
      status, label: this.#label.value || this.#labels.value[status], labelled: this.#labelled.value,
      reason: this.#reason.value, size: this.#size.value, messages: messagesOf(this),
    });
  }
}

define("aster-status-icon", StatusIcon);
