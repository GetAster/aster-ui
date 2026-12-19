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
  onUnsent: (replies) => console.info(`${replies.length} reply not sent`, replies),
  adapter: {
    replies: "entry",
    async open() { return { ...empty, entries: [...thread.entries] }; },
    async older() { return empty; },
    async newer() { return empty; },
    follow(_request, sink) { sinks.set(scope, sink); },
    async send({ text, replyTo }) {
      if (thread.failNext) { thread.failNext = false; throw new Error("The service didn’t accept the reply."); }
      const original = thread.entries.find(e => e.id === replyTo);
      const next = entry(String(thread.entries.length + 1).padStart(2, "0"), "Sam Rivera", text,
        original ? { replyTo: { entryId: original.id, author: original.author, excerpt: original.text } } : {});
      thread.entries.push(next);
      return next;
    },
  },
})]));

const pane = document.querySelector("aster-conversation-pane");
pane.toaster = document.querySelector("aster-toaster");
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

// For trying withdrawal (deleting the entry a held reply answers stops it) and a send the service refuses.
globalThis.demo = {
  sessions,
  remove: (scope, id) => sinks.get(scope)?.apply({ removed: [id] }),
  failNext: (scope) => { threads[scope].failNext = true; },
};
