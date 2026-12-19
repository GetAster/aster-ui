import { ConversationSession } from "@getaster/elements-preview";

// A support ticket that waits on the customer. The agent's question is early in a long
// conversation; while the customer writes, a strip above the editor names it and shows it on request.
const entry = (n, author, text) => ({ id: `m${String(n).padStart(2, "0")}`, order: String(n).padStart(4, "0"), cursor: String(n), author, time: "10:30", text });
const all = Array.from({ length: 40 }, (_, i) => i + 1).map(n => n === 3
  ? entry(n, "Sam Rivera", "Which browser and version are you using, and does the error appear before or after you sign in? A screenshot of the error would help.")
  : entry(n, n % 2 ? "Sam Rivera" : "Mina Chen", n % 2 ? `Update ${n}: still looking at the export service.` : `Mina ${n}: it happened again this morning.`));
const window_ = (at) => {
  const centre = typeof at === "object" ? all.findIndex(e => e.id === at.entryId) : all.length - 1;
  const from = Math.max(0, centre - 6), to = Math.min(all.length, from + 14);
  return { entries: all.slice(from, to), hasOlder: from > 0, hasNewer: to < all.length };
};
const pane = document.querySelector("aster-conversation-pane");
pane.session = new ConversationSession({
  scope: "ticket-4821",
  title: "Invoice export fails",
  adapter: {
    async open({ at }) { return window_(at); },
    async older({ before }) { const i = all.findIndex(e => e.cursor === before), from = Math.max(0, i - 10); return { entries: all.slice(from, i), hasOlder: from > 0, hasNewer: false }; },
    async newer() { return { entries: [], hasOlder: false, hasNewer: false }; },
    async send({ text }) {
      const sent = entry(all.length + 1, "Mina Chen", text);
      all.push(sent);
      // The ticket still waits only until the customer has answered; that is the application's to say.
      pane.awaiting = undefined;
      return sent;
    },
  },
});
// The question is not loaded yet, so the strip carries its excerpt. Once it is loaded the pane reads it from the entry.
pane.awaiting = { entryId: "m03", excerpt: "Which browser and version are you using, and does the error appear before or after you sign in?" };
void pane.session.open();
