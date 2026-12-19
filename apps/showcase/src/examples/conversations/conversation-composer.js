import { ConversationSession } from "@getaster/elements-preview";

const empty = { entries: [], hasOlder: false, hasNewer: false };
const entry = (id, author, text, format) => ({ id, order: id, cursor: id, author, time: "10:30", text, format });
const entries = [
  entry("01", "Mina Chen", "The invoice export returns an error after I sign in."),
  entry("02", "Sam Rivera", "**Thanks, Mina.**\n\nCan you tell me the error code and which browser you’re using?", "markdown"),
];
const stored = new Map();
const reader = document.querySelector("aster-conversation-reader");
reader.composer = {
  richText: true,
  focus: true,
  attachments: { referenceSchemes: ["demo"], resolve: (reference) => stored.get(reference) },
  formats: ["bold", "italic", "strikethrough", "heading", "bulletList", "orderedList", "blockquote", "inlineCode", "codeBlock"],
};
const session = new ConversationSession({
  scope: "invoice-export",
  title: "Invoice export",
  draftFormat: "markdown",
  // Files upload as they are added; this one pretends to store them, a little at a time.
  files: {
    accept: ["image/*", ".pdf", ".txt", ".csv", ".log"],
    maxSize: 10 * 1024 * 1024,
    maxFiles: 5,
    upload: (file, { signal, progress }) => new Promise((resolve, reject) => {
      let done = 0;
      const timer = setInterval(() => {
        done = Math.min(1, done + 0.2);
        progress(done);
        if (done < 1) return;
        clearInterval(timer);
        const reference = `demo:${crypto.randomUUID()}`;
        stored.set(reference, file);
        resolve({ reference, name: file.name, size: file.size, type: file.type });
      }, 150);
      signal.addEventListener("abort", () => { clearInterval(timer); reject(signal.reason); }, { once: true });
    }),
  },
  adapter: {
    async open() { return { ...empty, entries: [...entries] }; },
    async older() { return empty; },
    async newer() { return empty; },
    async send({ text, format, attachments }) {
      const next = { ...entry(String(entries.length + 1).padStart(2, "0"), "Sam Rivera", text, format), ...(attachments ? { attachments } : {}) };
      entries.push(next);
      return next;
    },
  },
});
reader.session = session;
void session.open();
