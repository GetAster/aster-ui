import "@getaster/elements";
import { FileRefusedError, FileUploads } from "@getaster/elements-preview";
import { effect } from "@preact/signals-core";

const $ = id => document.getElementById(id);
if (new URLSearchParams(location.search).get("embedded") === "1") document.body.classList.add("embedded");

// How the simulated service answers the next uploads.
let ending = "stored";
Object.assign($("ending"), { label: "The next uploads", labelled: true, value: ending, options: [
  { value: "stored", label: "Succeed" },
  { value: "dropped", label: "Lose the connection, then succeed on Retry" },
  { value: "refused", label: "Are refused by the service" },
] });
$("ending").addEventListener("change", () => { ending = $("ending").value; });

// Stands in for the application's storage. `attempt` stays the same on a retry, so a file is never stored twice.
const stored = new Map(), tried = new Set();
async function store(file, { attempt, signal, progress }) {
  const outcome = ending;
  for (let sent = 0; sent <= 10; sent++) {
    signal.throwIfAborted();
    progress(sent / 10);
    if (sent === 5 && outcome === "refused") throw new FileRefusedError(`${file.name} is password protected. Add a copy without a password.`);
    if (sent === 5 && outcome === "dropped" && !tried.has(attempt)) { tried.add(attempt); throw new Error("connection lost"); }
    await new Promise(resolve => setTimeout(resolve, 80));
  }
  signal.throwIfAborted();
  stored.set(attempt, file.name);
  return { id: attempt, name: file.name };
}
const discard = attachment => { stored.delete(attachment.id); };

const MB = 1024 ** 2;
const files = new FileUploads({ upload: store, discard, accept: ["image/*", ".pdf", ".txt", ".log"], maxSize: 10 * MB, maxFiles: 5 });
const bundle = new FileUploads({ upload: store, discard, accept: [".zip"], maxSize: 100 * MB, maxFiles: 1 });
globalThis.requestDemo = { stored, files, bundle };

Object.assign($("summary"), { label: "What do you need help with?", labelled: true, required: true });
Object.assign($("files"), { label: "Screenshots and logs", hint: "Images, PDF, text or log files.", uploads: files });
Object.assign($("bundle"), { label: "Diagnostic bundle", hint: "The ZIP file from Settings → Diagnostics.", uploads: bundle });
Object.assign($("send"), { label: "Send request", tone: "primary", type: "submit" });

const status = $("status");
// The button stays reachable and says what it is waiting for.
effect(() => { $("send").reason = files.uploading.value || bundle.uploading.value ? "Wait for the files to finish uploading." : ""; });

$("request").addEventListener("submit", event => {
  event.preventDefault();
  if (files.uploading.value || bundle.uploading.value) return;
  const summary = $("summary").value.trim();
  if (!summary) { status.textContent = "Say what you need help with."; $("summary").focus(); return; }
  const unsettled = [["files", files], ["bundle", bundle]].find(([, uploads]) => !uploads.settled.value);
  if (unsettled) { status.textContent = "Retry or remove the files that weren’t added."; $(unsettled[0]).focus(); return; }
  const names = [...files.attachments.value, ...bundle.attachments.value].map(a => a.name);
  status.textContent = `Request sent: ${summary}. ${names.length ? `Files: ${names.join(", ")}.` : "No files."}`;
  // The files belong to the request now, so they are not offered to `discard`.
  files.clear(); bundle.clear();
  $("summary").value = "";
  status.focus();
});
