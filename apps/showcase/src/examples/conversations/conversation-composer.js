import { ConversationSession } from "@getaster/elements-preview";

const empty = { entries: [], hasOlder: false, hasNewer: false };
const entry = (id, author, text, format) => ({ id, order: id, cursor: id, author, time: "10:30", text, format });
const entries = [
  entry("01", "Mina Chen", "The invoice export returns an error after I sign in."),
  entry("02", "Sam Rivera", "**Thanks, Mina.**\n\nCan you tell me the error code and which browser you’re using?", "markdown"),
];
const stored = new Map();
const failed = new WeakSet();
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
    // Progress is what the store has taken of the file: bytes stored over its size. The store takes the file in ten
    // slices with a short wait between them, standing in for the network; a real upload reports its own bytes, such as
    // an XMLHttpRequest's upload `progress` event (only when `lengthComputable`; otherwise do not call `progress`).
    upload: async (file, { signal, progress }) => {
      const slice = Math.max(1, Math.ceil(file.size / 10)), parts = [];
      for (let at = 0; at < file.size; at += slice) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        signal.throwIfAborted();
        parts.push(await file.slice(at, at + slice).arrayBuffer());
        progress(Math.min(at + slice, file.size) / file.size);
        // A file with "fail" in its name fails halfway the first time, so Retry can be tried.
        if (/fail/i.test(file.name) && !failed.has(file) && at + slice >= file.size / 2) { failed.add(file); throw new Error("storage unavailable"); }
      }
      const reference = `demo:${crypto.randomUUID()}`;
      stored.set(reference, new Blob(parts, { type: file.type }));
      return { reference, name: file.name, size: file.size, type: file.type };
    },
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
