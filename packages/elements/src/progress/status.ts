import { ProgressState, progressPolicy, type ProgressPolicy } from "@getaster/data";
import { html, nothing } from "lit-html";
import { AsterElement, define, type View } from "../base/element.ts";
import { progressPolicyOf } from "./policy.ts";
import { defineMessages } from "../messages/messages.ts";

const PROGRESS_TEXT = defineMessages("aster.progress", {
  working: "Working…",
  updated: "Updated",
  failed: "Could not complete.",
});

/** A reserved live-status line; request state and action availability are never delayed. */
export class ProgressStatus extends AsterElement {
  readonly #busy = this.prop(false);
  readonly #error = this.prop<string | undefined>(undefined);
  readonly #policy = this.prop<ProgressPolicy>({});
  readonly #pending = this.prop<string | undefined>(undefined);
  readonly #complete = this.prop<string | undefined>(undefined);
  readonly #reserve = this.prop(true);
  #state: ProgressState | undefined;
  get busy(): boolean { return this.#busy.value; }
  set busy(value: boolean) { this.#busy.value = value; }
  get error(): string | undefined { return this.#error.value; }
  set error(value: string | undefined) { this.#error.value = value; }
  get progressPolicy(): ProgressPolicy { return this.#policy.value; }
  set progressPolicy(value: ProgressPolicy) { progressPolicy(value); this.#policy.value = Object.freeze({ ...value }); }
  get pendingText(): string { return this.#pending.value ?? PROGRESS_TEXT.text(this, "working"); }
  set pendingText(value: string) { this.#pending.value = value; }
  get completeText(): string { return this.#complete.value ?? PROGRESS_TEXT.text(this, "updated"); }
  set completeText(value: string) { this.#complete.value = value; }
  get reserveSpace(): boolean { return this.#reserve.value; }
  set reserveSpace(value: boolean) { this.#reserve.value = value; }

  override connectedCallback(): void {
    this.#state = new ProgressState(() => ({ busy: this.#busy.value, error: this.#error.value }),
      () => ({ ...progressPolicyOf(this), ...this.#policy.value }));
    this.onDisconnect(() => { this.#state?.dispose(); this.#state = undefined; });
    super.connectedCallback();
  }
  protected render(): View {
    const phase = this.#state?.phase.value ?? "idle";
    const text = phase === "working" ? this.pendingText
      : phase === "complete" ? this.completeText
      : phase === "error" ? this.#error.value || PROGRESS_TEXT.text(this, "failed") : "";
    return html`<span class="aster-progress-status" role="status" aria-atomic="true"
      ?data-reserve=${this.#reserve.value} data-phase=${phase}>${text ?? nothing}</span>`;
  }
}
define("aster-progress-status", ProgressStatus);
