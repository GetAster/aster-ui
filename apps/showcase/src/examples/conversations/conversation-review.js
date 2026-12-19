import "@getaster/elements";
import { ConversationSession } from "@getaster/elements-preview";

// The application's own check runs before every send. Here it stands in for a
// policy service: it asks for an edit when the reply holds a phone number or an
// email address, and otherwise does what the choice above says.
const outcome = document.querySelector("#outcome");
Object.assign(outcome, { label: "The review will", labelled: true, value: "check", options: [
  { value: "check", label: "Ask to remove a phone number or email, otherwise send" },
  { value: "send", label: "Approve and send" },
  { value: "cancel", label: "Cancel sending" },
] });

const PERSONAL = /(\+?\d[\d ]{6,}\d)|([^\s@]+@[^\s@]+\.[a-z]{2,})/i;
const wait = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
});

async function review({ text, signal }) {
  await wait(2000, signal);
  switch (outcome.value) {
    case "send": return { action: "send" };
    case "cancel": return { action: "cancel", message: "Sending was cancelled by the review. Your draft is kept." };
    default: {
      const found = PERSONAL.exec(text);
      if (!found) return { action: "send" };
      return { action: "edit", message: "Remove the phone number or email address before sending.", range: { start: found.index, end: found.index + found[0].length } };
    }
  }
}

const empty = { entries: [], hasOlder: false, hasNewer: false };
const entries = [
  { id: "01", order: "01", cursor: "01", author: "Mina Chen", time: "10:30", text: "Can someone call me about the failed export?" },
];
const session = new ConversationSession({
  scope: "review-demo", title: "Export support", review,
  adapter: {
    async open() { return { ...empty, entries: [...entries] }; },
    async older() { return empty; },
    async newer() { return empty; },
    async send({ text }) {
      const id = String(entries.length + 1).padStart(2, "0");
      const next = { id, order: id, cursor: id, author: "Sam Rivera", time: "10:31", text };
      entries.push(next);
      return next;
    },
  },
});
const pane = document.querySelector("aster-conversation-pane");
pane.session = session;
void session.open();
