import { html, nothing } from "lit-html";
import { signal } from "@preact/signals-core";
import { defineMessages } from "../messages/messages.ts";
import type { View } from "./element.ts";

export const UNSAVED_TEXT = defineMessages("aster.unsaved", {
  unsavedChanges: "Unsaved changes",
  unsavedNote: "This form has unsaved changes.",
  savingNote: "Your changes are being saved.",
  keepEditing: "Keep editing",
  discardChanges: "Discard changes",
});

/** Whether a dialog or window may close over unsaved form edits without asking. */
export type UnsavedPolicy = "ask" | "allow";

export function checkUnsavedPolicy(v: unknown): UnsavedPolicy {
  if (v !== "ask" && v !== "allow") throw new TypeError('unsaved must be "ask" or "allow"');
  return v;
}

interface Flag { readonly value: boolean; peek(): boolean }
interface Draft { readonly dirty: Flag; readonly busy?: Flag; revert(): void }

/**
 * The edit models behind the Aster forms that belong to `host`: a form inside
 * a dialog or window nested in `host` belongs to that one.
 */
function ownDrafts(host: Element): Draft[] {
  const drafts: Draft[] = [];
  for (const form of host.querySelectorAll("aster-form")) {
    if (form.closest("aster-dialog, aster-window") !== host) continue;
    const model = (form as Element & { model?: Draft }).model;
    if (model && !drafts.includes(model)) drafts.push(model);
  }
  return drafts;
}

/** The host's drafts with changes; one being saved still counts until the save lands. */
export function unsavedDrafts(host: Element): Draft[] {
  return ownDrafts(host).filter(draft => draft.dirty.peek());
}

/**
 * The question a dialog or window asks in its own action area before closing
 * over unsaved edits. Keep editing is the default and puts focus back where it
 * was; Discard changes reverts the drafts, then `discarded` closes the host.
 */
export class UnsavedQuestion {
  readonly asking = signal(false);
  /** Where Keep editing puts focus, best first: a hidden field can't take it. */
  #back: HTMLElement[] = [];
  /** Where the person was last working in one of the host's forms, which a Close control or backdrop press doesn't change. */
  #editing: HTMLElement | null = null;
  #frame = 0;

  constructor(readonly host: HTMLElement, readonly id: string, readonly discarded: () => void) {}

  /** Shows the question, or brings focus back to it when it is already showing. */
  ask(): void {
    if (!this.asking.peek()) {
      const active = document.activeElement;
      this.#back = [this.#editing, active].filter((el): el is HTMLElement => el instanceof HTMLElement && this.host.contains(el));
      this.asking.value = true;
    }
    cancelAnimationFrame(this.#frame);
    this.#frame = requestAnimationFrame(() => this.host.querySelector<HTMLElement>(`#${this.id}-keep`)?.focus({ preventScroll: true }));
  }

  /** Back to the form, its values and focus as they were. */
  keep(): void {
    if (!this.asking.peek()) return;
    this.asking.value = false;
    cancelAnimationFrame(this.#frame);
    const back = this.#back;
    this.#back = [];
    // Last, the panel itself (`tabindex="-1"`), so focus never drops to the page.
    const panel = this.host.querySelector<HTMLElement>(`[tabindex="-1"]`);
    for (const el of panel ? [...back, panel] : back) {
      el.focus({ preventScroll: true });
      if (el.matches(":focus")) return;
    }
  }

  discard(): void {
    // A save in flight decides what is kept; discarding under it would race the reply.
    if (ownDrafts(this.host).some(draft => draft.busy?.peek())) return;
    for (const draft of unsavedDrafts(this.host)) draft.revert();
    this.closed();
    this.discarded();
  }

  /** Forgets the question without moving focus: the person went back into the form. */
  reset(): void {
    this.asking.value = false;
    this.#back = [];
    cancelAnimationFrame(this.#frame);
  }

  /** The host closed: the next opening starts afresh. */
  closed(): void {
    this.reset();
    this.#editing = null;
  }

  /**
   * Follows focus inside the host. Moving into the form while asked is
   * keeping on editing.
   */
  focused(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement)) return;
    const form = target.closest("aster-form");
    if (!form || form.closest("aster-dialog, aster-window") !== this.host) return;
    this.#editing = target;
    if (this.asking.peek()) this.reset();
  }

  view(className: string): View {
    if (!this.asking.value) return nothing;
    const drafts = ownDrafts(this.host);
    const saving = drafts.some(draft => draft.busy?.value);
    // Saved or reverted while asked: nothing is left to lose, so the question goes and focus goes back.
    if (!saving && !drafts.some(draft => draft.dirty.value)) {
      queueMicrotask(() => this.keep());
      return nothing;
    }
    return html`<div class=${`aster-unsaved ${className}`} id=${this.id} role="alertdialog"
      aria-labelledby=${`${this.id}-title`} aria-describedby=${`${this.id}-note`}>
      <p class="aster-unsaved-text"><strong id=${`${this.id}-title`}>${UNSAVED_TEXT.text(this.host, "unsavedChanges")}</strong>
        <span id=${`${this.id}-note`}>${UNSAVED_TEXT.text(this.host, saving ? "savingNote" : "unsavedNote")}</span></p>
      <div class="aster-unsaved-actions">
        <button type="button" class="aster-button" ?disabled=${saving} @click=${() => this.discard()}>${UNSAVED_TEXT.text(this.host, "discardChanges")}</button>
        <button type="button" class="aster-button" data-variant="primary" id=${`${this.id}-keep`} @click=${() => this.keep()}>${UNSAVED_TEXT.text(this.host, "keepEditing")}</button>
      </div>
    </div>`;
  }
}
