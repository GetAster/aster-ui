import { ConversationSession } from "@getaster/elements-preview";
import { Command } from "@getaster/data";

// Replies and internal notes as two sessions over one history. Each session has a fixed kind, captured when its
// adapter is built, so its draft, files, held replies and send key never mix with the other's.
const empty = { entries: [], hasOlder: false, hasNewer: false };
const history = [
  { id: "01", order: "01", cursor: "01", author: "Mina Chen", time: "10:30", text: "The invoice export returns an error after I sign in." },
  { id: "02", order: "02", cursor: "02", author: "Sam Rivera", time: "10:32", kind: "note", text: "Internal: logs show a 403 from the export service." },
];
const sinks = new Set();
const stored = new Map();

function audience(scope, kind, title) {
  return new ConversationSession({
    scope, title, undoSend: true,
    files: {
      maxFiles: 3,
      upload: async (file) => {
        const reference = `demo:${crypto.randomUUID()}`;
        stored.set(reference, file);
        return { reference, name: file.name, size: file.size, type: file.type };
      },
    },
    adapter: {
      async open() { return { ...empty, entries: [...history] }; },
      async older() { return empty; },
      async newer() { return empty; },
      follow(_request, sink) { sinks.add(sink); },
      // `kind` was fixed above; nothing here reads which audience is on screen.
      async send({ text, attachments }) {
        const next = { id: String(history.length + 1).padStart(2, "0"), author: "Sam Rivera", time: "10:35", text, kind, ...(attachments ? { attachments } : {}) };
        const stamped = { ...next, order: next.id, cursor: next.id };
        history.push(stamped);
        // Both sessions show the one history; applying an entry a session already holds changes nothing.
        queueMicrotask(() => { for (const sink of sinks) sink.apply({ upserted: [stamped] }); });
        return stamped;
      },
    },
  });
}

const sessions = { reply: audience("ticket-reply", "message", "Reply to customer"), note: audience("ticket-note", "note", "Internal note") };
const pane = document.querySelector("aster-conversation-pane");
const toaster = document.querySelector("aster-toaster");
toaster.chrome = { position: { block: "start" } };   // keep the composer clear during the Undo countdown
pane.toaster = toaster;
const nav = document.querySelector("nav");
const composers = {
  reply: { draftLabel: "Reply to the customer", sendLabel: "Send reply" },
  note: { draftLabel: "Internal note, not shown to the customer", sendLabel: "Add internal note", tone: "caution" },
};
// The commands only move between sessions; each draft stays where it was typed.
const switches = {
  reply: new Command({ label: "Write a note", run: () => show("note") }),
  note: new Command({ label: "Write a reply", run: () => show("reply") }),
};
function show(scope) {
  pane.composer = { ...composers[scope], secondaryAction: switches[scope] };
  pane.session = sessions[scope];
  for (const button of nav.querySelectorAll("button")) button.setAttribute("aria-current", String(button.dataset.scope === scope));
}
for (const [scope, label] of [["reply", "Reply"], ["note", "Internal note"]]) {
  const button = Object.assign(document.createElement("button"), { type: "button", textContent: label });
  button.dataset.scope = scope;
  button.addEventListener("click", () => show(scope));
  nav.append(button);
  void sessions[scope].open();
}
show("reply");
globalThis.demo = { sessions, history };
