import { NetworkError } from "@getaster/data";
import { ConversationSession } from "@getaster/elements-preview";

// Two conversations, each with its own session kept alive while the other is open,
// so a held reply keeps counting down, with Undo in the toast, after switching.
const empty = { entries: [], hasOlder: false, hasNewer: false };
const entry = (id, author, text, extra = {}) => ({ id, order: id, cursor: id, author, time: "10:30", text, ...extra });
const threads = {
  billing: { title: "Invoice export", entries: [
    entry("01", "Mina Chen", "The invoice export returns an error after I sign in."),
    entry("02", "Sam Rivera", "Internal: logs show a 403 from the export service.", { kind: "note" }),
  ] },
  access: { title: "Seat licence", entries: [
    entry("01", "Priya Shah", "We need five more seats before Monday."),
  ] },
};
const sinks = new Map();
const sessions = Object.fromEntries(Object.entries(threads).map(([scope, thread]) => [scope, new ConversationSession({
  scope, title: thread.title,
  undoSend: true,
  // Files are stored at once here; a held reply keeps its uploads for Undo.
  files: {
    maxFiles: 3,
    upload: async (file) => ({ reference: `demo:${crypto.randomUUID()}`, name: file.name, size: file.size, type: file.type }),
  },
  onUnsent: (replies) => console.info(`${replies.length} reply not sent`, replies),
  adapter: {
    replies: "entry",
    async open() { return { ...empty, entries: [...thread.entries] }; },
    async older() { return empty; },
    async newer() { return empty; },
    follow(_request, sink) { sinks.set(scope, sink); },
    // Only the billing conversation can look a send up; the other leaves a send of unknown outcome to the person.
    ...(scope === "billing" ? { async checkSend() { return thread.checkAnswer; } } : {}),
    async send({ text, replyTo }) {
      if (thread.failNext) {
        const kind = thread.failNext;
        thread.failNext = false;
        // A refusal says nothing was applied; a timeout leaves it unknown.
        throw kind === "unknown" ? new NetworkError("timeout", "The request timed out") : new NetworkError("unreachable", "The service didn’t accept the reply.", undefined, false);
      }
      const original = thread.entries.find(e => e.id === replyTo);
      const next = entry(String(thread.entries.length + 1).padStart(2, "0"), "Sam Rivera", text,
        original ? { replyTo: { entryId: original.id, author: original.author, excerpt: original.text } } : {});
      thread.entries.push(next);
      return next;
    },
  },
})]));

const pane = document.querySelector("aster-conversation-pane");
const toaster = document.querySelector("aster-toaster");
// The default bottom position would cover the composer, and its attach button and file chips, during the countdown.
toaster.chrome = { position: { block: "start" } };
pane.toaster = toaster;
const nav = document.querySelector("nav");
const show = (scope) => {
  pane.session = sessions[scope];
  for (const button of nav.querySelectorAll("button")) button.setAttribute("aria-current", String(button.dataset.scope === scope));
};
for (const [scope, thread] of Object.entries(threads)) {
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: thread.title });
  button.dataset.scope = scope;
  button.addEventListener("click", () => show(scope));
  nav.append(button);
  void sessions[scope].open();
}
show("billing");

// For trying withdrawal (deleting the entry a held reply answers stops it), a send the service refuses and one whose outcome is unknown.
globalThis.demo = {
  sessions,
  remove: (scope, id) => sinks.get(scope)?.apply({ removed: [id] }),
  failNext: (scope, kind = "refused") => { threads[scope].failNext = kind; },
  checkAnswer: (scope, answer) => { threads[scope].checkAnswer = answer; },
};
