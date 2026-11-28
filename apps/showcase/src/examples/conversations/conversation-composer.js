import { ConversationSession } from "@getaster/elements-preview";

const empty = { entries: [], hasOlder: false, hasNewer: false };
const entry = (id, author, text, format) => ({ id, order: id, cursor: id, author, time: "10:30", text, format });
const entries = [
  entry("01", "Mina Chen", "The invoice export returns an error after I sign in."),
  entry("02", "Sam Rivera", "**Thanks, Mina.**\n\nCan you tell me the error code and which browser you’re using?", "markdown"),
];
const reader = document.querySelector("aster-conversation-reader");
reader.composer = {
  richText: true,
  focus: true,
  formats: ["bold", "italic", "strikethrough", "heading", "bulletList", "orderedList", "blockquote", "inlineCode", "codeBlock"],
};
const session = new ConversationSession({
  scope: "invoice-export",
  title: "Invoice export",
  draftFormat: "markdown",
  adapter: {
    async open() { return { ...empty, entries: [...entries] }; },
    async older() { return empty; },
    async newer() { return empty; },
    async send({ text, format }) {
      const next = entry(String(entries.length + 1).padStart(2, "0"), "Sam Rivera", text, format);
      entries.push(next);
      return next;
    },
  },
});
reader.session = session;
void session.open();
