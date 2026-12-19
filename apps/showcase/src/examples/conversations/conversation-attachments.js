import { ConversationSession } from "@getaster/elements-preview";

// Files a support agent opens while answering. The resolver stands in for the
// application's file API; for the long log it serves just the part asked for.
const screenshot = await new Promise(resolve => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1400, height: 820 });
  const g = canvas.getContext("2d");
  g.fillStyle = "#f4f1ea"; g.fillRect(0, 0, 1400, 820);
  g.fillStyle = "#fff"; g.fillRect(350, 250, 700, 300);
  g.strokeStyle = "#b3261e"; g.lineWidth = 4; g.strokeRect(350, 250, 700, 300);
  g.fillStyle = "#b3261e"; g.font = "600 40px system-ui"; g.fillText("Session failed to start", 420, 350);
  g.fillStyle = "#333"; g.font = "28px system-ui"; g.fillText("Error 0x80070005: volume mount refused", 420, 420);
  canvas.toBlob(resolve, "image/png");
});
const lines = [];
for (let i = 0, size = 0; size < 20 * 1024 * 1024; i++) {
  const line = `2026-12-17T08:${String(Math.floor(i / 6000) % 60).padStart(2, "0")}:${String(Math.floor(i / 100) % 60).padStart(2, "0")}Z agent-02 provisioning step ${i}: ok`;
  lines.push(line); size += line.length + 1;
}
lines.push("2026-12-17T09:14:02Z agent-02 ERROR mount /home/kasm-user: permission denied", "2026-12-17T09:14:02Z agent-02 FATAL session failed to start");
const log = new Blob([lines.join("\n")], { type: "text/plain" });
const status = new Blob([JSON.stringify({ session: "s-4821", status: "failed", agent: { name: "agent-02", zone: "eu-west", load: 0.82 }, volumes: [{ path: "/home/kasm-user", mounted: false }, { path: "/tmp", mounted: true }] })], { type: "application/json" });
const truncated = new Blob(['{"session":"s-4821","status":"fai'], { type: "application/json" });
const pdf = (() => {
  const body = "BT /F1 24 Tf 72 720 Td (Seat licence renewal: 25 seats) Tj ET";
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n"; const offsets = [];
  objects.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([out], { type: "application/pdf" });
})();
// Real Office files, previewed through Aster Office when it is configured below.
const office = Object.fromEntries(await Promise.all([
  ["demo:sheet", "saturday-arrivals.xlsx"], ["demo:deck", "north-dock-briefing.pptx"], ["demo:doc", "survey-crew-briefing.docx"],
].map(async ([reference, name]) => [reference, await (await fetch(`./${name}`)).blob()])));
const disguised = new Blob(["<html><body><script>alert('not an image')</script></body></html>"], { type: "image/png" });
const archive = new Blob([new Uint8Array([0x1f, 0x8b, 8, 0])], { type: "application/gzip" });
const files = {
  // The two large captures download the screenshot here; a real service would return the original.
  "demo:capture": screenshot, "demo:raw": screenshot,
  "demo:screenshot": screenshot, "demo:log": log, "demo:status": status, "demo:truncated": truncated,
  "demo:pdf": pdf, "demo:disguised": disguised, "demo:archive": archive, ...office,
};
const OFFICE = "application/vnd.openxmlformats-officedocument";
const attachment = (reference, name, type, size = files[reference]?.size) => ({ reference, name, type, ...(size !== undefined ? { size } : {}) });

const entry = (id, author, text, attachments) => ({ id, order: id, cursor: id, author, time: "10:30", text, ...(attachments ? { attachments } : {}) });
const entries = [
  entry("01", "Mina Chen", "My session won't start. Screenshot, the agent log and its status are attached.", [
    attachment("demo:screenshot", "session-failed-to-start.png", "image/png"),
    attachment("demo:log", "agent-02-provisioning.log", "text/plain"),
    attachment("demo:status", "session-status.json", "application/json"),
  ]),
  entry("02", "Priya Shah", "Our renewal quote and the bundle support asked for.", [
    { ...attachment("demo:pdf", "seat-licence-renewal.pdf", "application/pdf"), details: ["1 page", "Signed"] },
    attachment("demo:archive", "support-bundle-20261202.tar.gz", "application/gzip"),
  ]),
  entry("03", "Sam Rivera", "Two that shouldn't open: one isn't what it claims, one is too big. And a status file cut short.", [
    attachment("demo:disguised", "not-really.png", "image/png"),
    attachment("demo:raw", "raw-capture.png", "image/png", 48 * 1024 * 1024),
    attachment("demo:truncated", "status-partial.json", "application/json"),
  ]),
  // The service keeps a reduced copy of a large image; the preview shows that, and Download still fetches the original.
  entry("04", "Mina Chen", "The full-resolution capture, in case it helps.", [
    { ...attachment("demo:capture", "full-resolution-capture.png", "image/png", 48 * 1024 * 1024),
      preview: { reference: "demo:screenshot", type: "image/png", size: screenshot.size } },
  ]),
  // Files with no text: a reply to it still names what it answers.
  entry("05", "Priya Shah", "", [attachment("demo:pdf", "seat-licence-signed.pdf", "application/pdf")]),
  entry("06", "Ana Ortiz", "The site briefing pack for Saturday: arrivals, the crew briefing and the slides.", [
    attachment("demo:sheet", "saturday-arrivals.xlsx", `${OFFICE}.spreadsheetml.sheet`),
    attachment("demo:doc", "survey-crew-briefing.docx", `${OFFICE}.wordprocessingml.document`),
    attachment("demo:deck", "north-dock-briefing.pptx", `${OFFICE}.presentationml.presentation`),
  ]),
];

const stored = new Map();
const pane = document.querySelector("aster-conversation-pane");
// Optional: Word, Excel and PowerPoint previews. Each engine loads the first time a file of its kind is previewed.
pane.attachmentPreview = {
  office: {
    document: () => import("@getaster/office/docx"),
    workbook: () => import("@getaster/office/xlsx"),
    presentation: () => import("@getaster/office/pptx"),
  },
};
pane.composer = {
  attachments: {
    referenceSchemes: ["demo"],
    // A range asks for part of the file; returning just that part keeps the 20 MB log off the wire.
    resolve(reference, { range }) {
      const blob = files[reference] ?? stored.get(reference);
      if (!blob || !range) return blob;
      return "suffix" in range ? blob.slice(Math.max(0, blob.size - range.suffix)) : blob.slice(range.start, range.end + 1);
    },
  },
};
pane.session = new ConversationSession({
  scope: "session-failed",
  title: "Session failed to start",
  files: {
    accept: ["image/*", ".pdf", ".txt", ".log", ".json", ".docx", ".xlsx", ".pptx"],
    upload: async (file) => {
      const reference = `demo:${crypto.randomUUID()}`;
      stored.set(reference, file);
      return { reference, name: file.name, size: file.size, type: file.type };
    },
  },
  adapter: {
    // Each entry offers Reply; the sent reply keeps a reference to it, with its own files.
    replies: "entry",
    async open() { return { entries: [...entries], hasOlder: false, hasNewer: false }; },
    async older() { return { entries: [], hasOlder: false, hasNewer: false }; },
    async newer() { return { entries: [], hasOlder: false, hasNewer: false }; },
    async send({ text, attachments, replyTo }) {
      const original = entries.find(e => e.id === replyTo);
      const excerpt = original && (original.text || original.attachments?.map(a => a.name).join(", "));
      const next = { ...entry(String(entries.length + 1).padStart(2, "0"), "Sam Rivera", text, attachments),
        ...(original ? { replyTo: { entryId: original.id, author: original.author, excerpt } } : {}) };
      entries.push(next);
      return next;
    },
  },
});
void pane.session.open();

// The application's own list of the same files. Its Preview button opens the pane's preview, with the pane's limits and
// resolver, only where `attachmentPreviewState` says it will work; Download stays the application's.
const all = entries.flatMap(e => e.attachments ?? []);
const reasons = { "too-large": "Too large to preview", type: "No preview for this type", unavailable: "Not available" };
const list = document.querySelector("#files");
for (const [index, file] of all.entries()) {
  const state = pane.attachmentPreviewState(file);
  const item = Object.assign(document.createElement("li"), { innerHTML: "<span></span>" });
  item.firstChild.textContent = file.name;
  if (state === true) {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: "Preview" });
    button.setAttribute("aria-label", `Preview ${file.name}`);
    button.addEventListener("click", () => pane.previewAttachment(all, { index, opener: button }));
    item.append(button);
  } else item.append(Object.assign(document.createElement("span"), { className: "why", textContent: reasons[state] }));
  list.append(item);
}
