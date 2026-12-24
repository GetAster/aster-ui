import type { Toaster } from "@getaster/elements";
import { effect } from "@preact/signals-core";
import { html, nothing } from "lit-html";
import type { View } from "@getaster/elements";
import type { ConversationHeldReply, ConversationSession, ConversationUnsentReply } from "./session.ts";
import { CONVERSATION_TEXT, textDir } from "./composer.ts";

const secondsLeft = (reply: ConversationHeldReply, now: number) => Math.max(1, Math.ceil(((reply.sendsAt ?? now) - now) / 1000));

/**
 * The held replies under the editor, each with Undo, and Send now on the
 * earliest; then the replies that came back while the draft held something
 * else, each with Edit and Discard.
 */
export function heldView(el: Element, session: ConversationSession, now: number, hooks: {
  readonly undone: (back: boolean) => void;
  readonly confirming: string | undefined;
  readonly confirm: (id: string | undefined) => void;
  readonly edited: () => void;
}): View {
  const held = session.held.value, unsent = session.unsent.value;
  if (!held.length && !unsent.length) return nothing;
  const t = (key: Parameters<typeof CONVERSATION_TEXT.text>[1], params?: Readonly<Record<string, string | number>>) => CONVERSATION_TEXT.text(el, key, params);
  const earliest = held.find(r => !r.stopped)?.id;
  const draftEmpty = !session.draft.value.trim() && !(session.files?.files.value.length) && !session.replyTarget.value;
  const guarded = session.sendGuard.value ? session.sendBlocked.value : undefined;
  const undo = (reply: ConversationHeldReply) => {
    const back = draftEmpty;
    if (session.undoSend(reply.id)) hooks.undone(back);
  };
  const line = (reply: ConversationHeldReply) => html`<li class="ac-held" data-id=${reply.id} ?data-stopped=${!!reply.stopped}>
    <span class="ac-held-text">${reply.stopped ? t("heldStopped")
      : reply.replyTo && !reply.replyTo.unavailable ? t("sendingInReply", { author: reply.replyTo.author, seconds: secondsLeft(reply, now) })
      : t("sendingIn", { seconds: secondsLeft(reply, now) })}</span>
    <span class="ac-held-actions">
      <button type="button" class="ac-held-undo" aria-label=${t("undoSendOf")} @click=${() => undo(reply)}>${t("undoSend")}</button>
      ${reply.id === earliest ? html`<button type="button" class="ac-held-now" aria-disabled=${guarded ? "true" : "false"} title=${guarded ?? nothing} @click=${() => session.sendNow(reply.id)}>${t("sendNow")}</button>` : nothing}
    </span></li>`;
  const card = (reply: ConversationUnsentReply) => {
    const first = reply.text.split("\n").find(l => l.trim()) ?? "";
    const confirming = hooks.confirming === reply.id;
    return html`<li class="ac-unsent" data-id=${reply.id}>
      <span class="ac-unsent-title">${reply.replyTo && !reply.replyTo.unavailable ? t("unsentCard", { author: reply.replyTo.author }) : t("unsentCardPlain")}${reply.replyTo?.note ? html` <span class="ac-badge">${t("internalNote")}</span>` : nothing}</span>
      ${first ? html`<span class="ac-unsent-excerpt" dir=${textDir(first)}>${first}</span>` : nothing}
      <span class="ac-held-actions">${confirming
        ? html`<span class="ac-unsent-confirm">${t("discardConfirm")}</span>
          <button type="button" @click=${() => { session.discardUnsent(reply.id); hooks.confirm(undefined); }}>${t("discardUnsent")}</button>
          <button type="button" @click=${() => hooks.confirm(undefined)}>${t("keepUnsent")}</button>`
        : html`<button type="button" aria-disabled=${draftEmpty ? "false" : "true"} title=${draftEmpty ? nothing : t("editUnsentReason")}
            @click=${() => { if (session.editUnsent(reply.id)) hooks.edited(); }}>${t("editUnsent")}</button>
          <button type="button" @click=${() => hooks.confirm(reply.id)}>${t("discardUnsent")}</button>`}</span></li>`;
  };
  return html`<ul class="ac-held-list" aria-label=${t("toastSending")}>${held.map(line)}${unsent.map(card)}</ul>`;
}

interface Follow { stop(): void; toaster: Toaster | undefined }
const followed = new WeakMap<ConversationSession, Follow>();
const holding = new Set<ConversationSession>();
let unloadGuard: ((event: BeforeUnloadEvent) => void) | undefined;

/**
 * Follows one session's held replies for as long as the session lives,
 * whichever pane shows it: a countdown toast with Undo per reply on the
 * host's toaster, and the browser's leave confirmation while any reply waits.
 */
export function followHeld(session: ConversationSession, toaster: Toaster | undefined, el: Element): void {
  const existing = followed.get(session);
  if (existing && existing.toaster === toaster) return;
  existing?.stop();
  const shown = new Map<string, string>();
  /** "Reply not sent." notices this follower showed; a new send from the session supersedes them. */
  const notices = new Set<string>();
  const stop = effect(() => {
    const held = session.held.value;
    if (held.length) holding.add(session); else holding.delete(session);
    guardUnload();
    if (!toaster) return;
    const live = new Set(held.filter(r => !r.stopped).map(r => r.id));
    for (const [id, toast] of shown) if (!live.has(id)) { toaster.dismiss(toast); shown.delete(id); }
    for (const reply of held) {
      if (reply.stopped || shown.has(reply.id)) continue;
      for (const notice of notices) toaster.dismiss(notice);
      notices.clear();
      // It stays until the reply goes or is undone: the send time is real, and pausing the toaster must not outlast it.
      shown.set(reply.id, toaster.show(CONVERSATION_TEXT.text(el, "toastSending"), {
        id: `ac-held:${reply.id}`, duration: null, ...(reply.sendsAt !== undefined ? { deadline: reply.sendsAt } : {}),
        action: { label: CONVERSATION_TEXT.text(el, "undoSend"), run: () => {
          if (session.undoSend(reply.id)) notices.add(toaster.show(CONVERSATION_TEXT.text(el, "toastUndone"), { id: `ac-undone:${reply.id}` }));
        } },
      }));
    }
  });
  const follow: Follow = {
    toaster,
    stop: () => { stop(); for (const toast of shown.values()) toaster?.dismiss(toast); shown.clear(); holding.delete(session); guardUnload(); followed.delete(session); },
  };
  followed.set(session, follow);
  session.lifetime.defer(() => follow.stop());
}

function guardUnload(): void {
  if (typeof window === "undefined") return;
  if (holding.size && !unloadGuard) {
    unloadGuard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", unloadGuard);
  } else if (!holding.size && unloadGuard) {
    window.removeEventListener("beforeunload", unloadGuard);
    unloadGuard = undefined;
  }
}
