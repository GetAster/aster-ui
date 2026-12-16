import { metadata, data } from "./mail-mock.js";
import { Authentication, AuthenticationError, Command, DataContext, PageScope } from "@getaster/data";
import { Composite, absoluteTime, actionIcons, asterComponents, asterMessages, compositeElement, compositeTypes as t, defineCompositeRegistry, defineCompositeRenderer, defineElement, elementProperty, provideScope, sidebarItems } from "@getaster/elements";
import { richHtmlToMarkdown } from "@getaster/elements-preview/rich-text";
import { effect, signal, untracked } from "@preact/signals-core";
import { html, render } from "lit-html";
import { createMockService } from "@getaster/mock";
import { attachmentList, mailWorkspaceType, friendlyError, validRecipients } from "./mail-model.js";
import { installLanguage, language, languageOptions, regional, regionFor, text } from "./mail-language.js";
import { lampSwitch, themeSwitch } from "./showcase-appearance.js";

const $ = selector => document.querySelector(selector);
const params = new URLSearchParams(location.search);
const initialRTL = signal(params.get("dir") === "rtl" || params.get("locale") === "ar-EG");
const missingTranslations = new Set();
const catalog = installLanguage(asterMessages(), (key, locale) => {
  if (locale === "zh-Hans" || locale === "ja") missingTranslations.add(key);
});
const pageScope = new PageScope(undefined, { regional: regional.resolved, messages: catalog.messages });
const receivedText = (value, dateOnly = false) => value ? absoluteTime(value, undefined, { dateOnly, formats: pageScope.regional?.value }) : "";
const formats = ["bold", "italic", "strikethrough", "bulletList", "orderedList", "blockquote", "link", "image"];
const sampleFiles = new Map([
  ["north-dock-access.pdf", { kind: "pdf", size: 1748 }],
  ["survey-crew-briefing.docx", { kind: "document", size: 36715 }],
  ["saturday-arrivals.xlsx", { kind: "sheet", size: 7617 }],
  ["north-dock-briefing.pptx", { kind: "slides", size: 30529 }],
  ["north-dock-map.png", { kind: "image", size: 20297 }],
  ["arrival-checklist.csv", { kind: "csv", size: 176 }],
  ["crew-notes.txt", { kind: "text", size: 117 }],
]);
const loadWorkbook = () => import("@getaster/office/xlsx");
const loadPdfRenderer = () => import("./mail-pdf-renderer.js");
const loadPresentation = () => import("@getaster/office/pptx");
const loadDocument = () => import("@getaster/office/docx");
const storedFiles = new Map();
const draftPolicies = new WeakMap();
let nextFile = 1, failUpload = false;
const attachments = {
  referenceSchemes: ["attachment"],
  async upload(file, { signal, progress }) {
    if (file.size > 5 * 1024 * 1024) throw new Error("Choose a file smaller than 5 MB.");
    progress(30);
    await file.slice(0, 32).arrayBuffer();
    signal.throwIfAborted();
    if (failUpload) { failUpload = false; throw new Error("Upload interrupted. Try again."); }
    const reference = `attachment:mail-${nextFile++}`;
    storedFiles.set(reference, file);
    progress(100);
    return reference;
  },
  async resolve(reference, { signal }) {
    if (storedFiles.has(reference)) return storedFiles.get(reference);
    const name = reference.slice("attachment:".length);
    if (!sampleFiles.has(name)) throw new Error(text("This attachment is unavailable."));
    const response = await fetch(new URL(name, import.meta.url), { signal });
    if (!response.ok) throw new Error(text("This attachment is unavailable."));
    return response.blob();
  },
};
function draftPolicy(draft) {
  if (!draftPolicies.has(draft)) draftPolicies.set(draft, {
    ...attachments,
    async upload(file, context) {
      draft.inlineUploads.value++;
      try { return await attachments.upload(file, context); }
      finally { draft.inlineUploads.value--; }
    },
  });
  return draftPolicies.get(draft);
}
function plainMarkup(text) {
  const paragraph = document.createElement("p");
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    if (index) paragraph.append(document.createElement("br"));
    paragraph.append(line);
  }
  return paragraph.outerHTML;
}
const icon = path => html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d=${path}/></svg>`;
const toolbarIcons = {
  "New message": actionIcons.add,
  "Open selected": icon("M13 5h6v6m0-6-8 8m-1-7H5v13h13v-5"),
  "Mark read": icon("M3 7l9 6 9-6M3 7v13h18V7l-9-4z"),
  "Mark unread": icon("M3 6h18v13H3zm0 1 9 7 9-7"),
  "Toggle star": icon("m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"),
  Archive: icon("M3 5h18v4H3zm2 4v10h14V9m-9 4h4"),
  "Refresh mail": actionIcons.refresh,
};
const MailToolbar = defineElement({
  tag: "aster-mail-toolbar",
  properties: { label: elementProperty(t.string, () => "Mail actions"), commands: elementProperty(t.array(t.instance(Command)), () => []) },
  render: ({ label, commands }) => html`<div class="mail-toolbar" role="group" aria-label=${text(label)}>
    ${commands.map(action => html`<aster-button .label=${text(action.label)} .icon=${toolbarIcons[action.label]} .labelled=${action.label === "New message"}
      .variant=${action.label === "New message" ? "primary" : "secondary"} .busy=${action.busy.value} .reason=${action.reason.value}
      @click=${() => void action.execute().catch(() => {})}></aster-button>`)}
  </div>`,
});
const lab = $("#lab");
lab.heading = "Demo controls"; lab.open = false;
lab.body = html`<div class="mail-demo-controls"><span>${text("Local simulation · No real mail or sign-in requests")}</span><aster-button id="expire" .label=${"Expire session & refresh"}></aster-button><aster-button id="expire-only" .label=${"Expire session"}></aster-button><aster-button id="arrival" .label=${"Receive sample mail"}></aster-button>
  <aster-button id="fail-upload" .label=${"Interrupt next upload"} @click=${() => { failUpload = true; instance.model.notice.value = "The next attachment upload will be interrupted."; }}></aster-button>
  <aster-switch id="background" .label=${"Refresh every 30 seconds"}></aster-switch></div>`;
for (const [id, label] of [["retry", "Try again"], ["dismiss", "Dismiss"]]) $(`#${id}`).label = label;
const loginDialog = $("#login");
loginDialog.bodyLayout = "edge-to-edge";
let expired = false, loginCount = 0;
const feedback = signal();

// The application owns its login interaction; Authentication owns the waiting requests.
function recover({ signal }) {
  loginCount++;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true; signal.removeEventListener("abort", abort); loginDialog.removeEventListener("close", cancel);
      loginDialog.close();
      if (error) reject(error);
      else { expired = false; resolve(); }
    };
    const cancel = () => finish(new AuthenticationError("cancelled"));
    const abort = () => finish(signal.reason);
    const signedIn = () => finish();
    const show = method => {
      loginDialog.content = html`<div class="mail-auth"><aside class="mail-auth-brand"><img src="../docs-assets/aster-logo.svg" alt="Aster" width="112" height="40"><strong>${text("Return to your mail.")}</strong><p>${text("Your open messages and unsent drafts stay where you left them.")}</p></aside>
        <section class="mail-auth-form"><p class="mail-eyebrow">${text("Your Aster account")}</p><h2 id="login-title">${method ? text("Simulated sign-in") : text("Sign in to continue")}</h2>
        <p>${text("Your session expired. Sign in again to finish the waiting operation.")} <strong>alex@example.test</strong></p>
        ${method ? html`<p class="mail-auth-preview">${text("Use the button below to simulate a successful sign-in.")}</p>
          <aster-button data-complete-login .label=${text("Simulate successful sign-in")} @click=${signedIn}></aster-button><div class="mail-auth-links"><aster-button .label=${text("Other sign-in options")} @click=${() => show()}></aster-button></div>`
        : html`<div class="mail-auth-options"><aster-button .label=${text("Sign in with a passkey")} .icon=${icon("M14 9a5 5 0 1 0-4 5l8 8 3-3-2-2 2-2-3-3")} @click=${() => show("a passkey")}></aster-button>
          <aster-button .label=${text("Continue with email")} .icon=${icon("M3 5h18v14H3zM3 6l9 7 9-7")} @click=${() => show("email")}></aster-button>
          <aster-button .label=${text("Sign in with SSO")} .icon=${icon("M5 21V3h14v18M9 7h2m2 0h2M9 11h2m2 0h2M10 21v-6h4v6")} @click=${() => show("your organisation")}></aster-button></div><p class="mail-auth-preview">${text("Local simulation. These choices demonstrate where your own login flow connects.")}</p>`}
        <div class="mail-auth-links"><aster-button .label=${text("Cancel sign-in")} @click=${cancel}></aster-button><aster-button .label=${text("Simulate failure")} @click=${() => finish(new AuthenticationError("failed"))}></aster-button></div></section></div>`;
      if (loginDialog.open) queueMicrotask(() => loginDialog.querySelector("[data-complete-login],.mail-auth-options aster-button")?.focus());
    };
    loginDialog.labelledBy = "login-title"; show();
    loginDialog.addEventListener("close", cancel);
    signal.addEventListener("abort", abort, { once: true });
    queueMicrotask(() => { if (signal.aborted) abort(); else if (!settled) loginDialog.show(); });
  });
}

const auth = new Authentication({
  identity: () => "example-tenant/alex@example.test", recover,
  // This mock rejects every expired-session request before applying any operation.
  replay: ({ response }) => response.status === 401,
});
let instance;
const attachmentIcons = {
  document: "M7 3h7l4 4v14H6V3h1m7 0v5h4M9 12h6m-6 4h6",
  pdf: "M7 3h7l4 4v14H6V3h1m7 0v5h4M9 16l3-5 3 5m-5-2h4",
  sheet: "M7 3h7l4 4v14H6V3h1m7 0v5h4M9 11h6v7H9zm0 3h6m-3-3v7",
  slides: "M7 3h7l4 4v14H6V3h1m7 0v5h4M8 11h8v6H8zm2 3 2 2 2-3",
  image: "M7 3h7l4 4v14H6V3h1m7 0v5h4M8 17l3-4 2 2 2-3 2 5",
  csv: "M7 3h7l4 4v14H6V3h1m7 0v5h4M9 11h6v7H9zm0 3h6m-3-3v7",
  text: "M7 3h7l4 4v14H6V3h1m7 0v5h4M9 12h6m-6 4h6",
  file: "M7 3h7l4 4v14H6V3h1m7 0v5h4",
};
const previewIcon = icon("M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6ZM14.5 12a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z");
const downloadIcon = icon("M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4");
const previewTypes = new Map([
  ["application/pdf", "pdf"], ["text/plain", "text"], ["text/csv", "csv"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "sheet"],
  ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "slides"],
  ...["png", "jpeg", "gif", "webp", "avif"].map(format => ["image/" + format, "image"]),
]);
const previewExtensions = new Map([
  ["pdf", "pdf"], ["txt", "text"], ["csv", "csv"], ["xlsx", "sheet"],
  ["pptx", "slides"],
  ...["png", "jpg", "jpeg", "gif", "webp", "avif"].map(format => [format, "image"]),
]);
function previewDownload(file, blob) {
  return html`<aster-button .size=${"sm"} .icon=${downloadIcon} .labelled=${false}
      .label=${text("Download {name}", { name: file.name })} @click=${() => downloadAttachment(file, blob)}></aster-button>`;
}

function attachmentPreview(file, sample) {
  const type = storedFiles.get(file.ref)?.type;
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  const kind = sample?.kind === "document" ? "document"
    : (!type || type === "application/octet-stream" ? previewExtensions.get(extension) : previewTypes.get(type));
  if (!kind || kind === "sheet" && !loadWorkbook || kind === "slides" && !loadPresentation) return "";
  const label = text("Preview {name}", { name: file.name });
  return html`<aster-button .size=${"sm"} .label=${text("Preview")} .icon=${previewIcon} .labelled=${false} .accessibleLabel=${label}
    @click=${async event => {
      const opener = event.currentTarget;
      const { openAttachmentPreview } = await import("./mail-attachment-preview.js");
      if (!opener.isConnected) return;
      openAttachmentPreview({ file, kind, opener, loadWorkbook, loadPdfRenderer, loadPresentation, loadDocument,
        resolve: signal => attachments.resolve(file.ref, { signal }),
        downloadControl: blob => previewDownload(file, blob),
      });
    }}></aster-button>`;
}

async function downloadAttachment(file, resolved) {
  try {
    const blob = resolved ?? await attachments.resolve(file.ref, { signal: new AbortController().signal });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch {
    instance.model.notice.value = "This attachment is unavailable.";
  }
}

function attachmentRow(file) {
  const name = file.ref.slice("attachment:".length);
  const sample = file.ref === `attachment:${name}` && sampleFiles.get(name);
  const size = sample?.size ?? storedFiles.get(file.ref)?.size;
  const extension = /\.([a-z\d]{1,8})$/i.exec(file.name)?.[1]?.toUpperCase();
  const displaySize = size === undefined ? "" : new Intl.NumberFormat(language.value, {
    style: "unit", unit: size < 1000 ? "byte" : "kilobyte", maximumFractionDigits: 1,
  }).format(size < 1000 ? size : size / 1000);
  const label = text("Download {name}", { name: file.name });
  const kind = sample?.kind ?? "file";
  return html`<li class="mail-attachment" data-file-kind=${kind}>
    <span class="mail-attachment-icon">${icon(attachmentIcons[kind])}</span>
    <div class="mail-attachment-info"><bdi class="mail-attachment-name">${file.name}</bdi>
      ${extension || displaySize ? html`<span class="mail-attachment-meta">
        ${extension ? html`<bdi>${extension}</bdi>` : ""}
        ${extension && displaySize ? html`<span aria-hidden="true"> · </span>` : ""}
        ${displaySize ? html`<bdi>${displaySize}</bdi>` : ""}
      </span>` : ""}</div>
    <div class="mail-attachment-actions">${attachmentPreview(file, sample)}
      <aster-button class="mail-attachment-download" .size=${"sm"} .label=${text("Download")}
        .icon=${downloadIcon} .labelled=${false} .accessibleLabel=${label}
        @click=${() => downloadAttachment(file)}></aster-button>
    </div>
  </li>`;
}

function displayMessage(record) {
  const files = attachmentList(record);
  return html`<div dir="auto" lang=${record.locale || "en"}>
    ${record.rich ? html`<aster-rich-markdown .value=${record.rich} .attachments=${attachments}></aster-rich-markdown>` : html`<p class="mail-body">${record.body}</p>`}
  </div>${files.length ? html`<section class="mail-attachments" aria-label=${text("Attachments")}>
    <h3>${text("Attachments")}</h3>
    <ul class="mail-attachment-list">${files.map(attachmentRow)}</ul>
  </section>` : ""}`;
}
async function uploadFile(draft, file) {
  draft.pendingFile = file;
  draft.uploadError.value = "";
  draft.uploading.value = true;
  try {
    const ref = await attachments.upload(file, { signal: new AbortController().signal, progress: () => {} });
    draft.files.value = [...draft.files.peek(), { name: file.name, ref }];
    draft.dirty.value = true;
    draft.pendingFile = undefined;
  } catch (error) {
    draft.uploadError.value = error.message;
  } finally {
    draft.uploading.value = false;
  }
}
const MailPanel = defineElement({ tag: "aster-mail-panel", properties: { session: elementProperty(t.custom("mail session", value => !!value?.id), () => ({ id: "welcome" })) },
  render: ({ session }) => {
    switch (session.kind) {
      case "preview":
      case "message": {
        const record = session.kind === "preview" ? session.record.value : session.record;
        if (!record) return html`<section class="mail-welcome"><h2>${text("Select a message to read")}</h2><p>${text("Double-click or press Enter to keep a message open in a tab.")}</p></section>`;
        const history = session.entries?.value ?? [];
        const older = history.filter(message => message.id !== record.id && message.date <= record.date);
        const newer = history.filter(message => message.id !== record.id && message.date > record.date);
        const historyEntry = message => html`<aster-disclosure
          .label=${`${message.sender} · ${receivedText(message.date)}`}
          .body=${displayMessage(message)}></aster-disclosure>`;
        return html`<article class="mail-message">
          <header><div class="mail-avatar" aria-hidden="true">${record.sender.split(" ").map(part => part[0]).slice(0, 2).join("").toUpperCase()}</div>
            <div><h2 dir="auto" tabindex="-1">${record.subject}</h2><p class="mail-meta"><strong dir="auto">${record.sender}</strong>
              <time datetime=${record.date}>${receivedText(record.date)}</time><br>${text("To")}: <bdi>${record.recipient}</bdi>
              ${record.cc ? html`<br>${text("Cc")}: <bdi>${record.cc}</bdi>` : ""}</p></div></header>
          ${session.error?.value ? html`<p role="status">${text(session.error.value)} <aster-button .label=${text("Retry thread")} @click=${session.load}></aster-button></p>` : ""}
          ${older.length ? html`<aster-disclosure .label=${text("Show quoted history ({count})", { count: older.length })} .body=${html`<div class="mail-history">${older.map(historyEntry)}</div>`}></aster-disclosure>` : ""}
          ${displayMessage(record)}
          ${newer.map(historyEntry)}
          <div class="mail-reply-actions">
            <aster-button .label=${text("Reply")} @click=${() => instance.model.reply(record)}></aster-button>
            <aster-button .label=${text("Reply all")} @click=${() => instance.model.reply(record, "all")}></aster-button>
            <aster-button .label=${text("Forward")} @click=${() => instance.model.reply(record, "forward")}></aster-button>
          </div>
        </article>`;
      }
      case "draft": {
        const update = (field, value) => { session[field].value = value; session.dirty.value = true; };
        return html`<section class="mail-draft" aria-label=${text("Compose message")} aria-busy=${String(session.busy.value)}><h2>${text("New message")}</h2>
          ${session.error.value ? html`<section class="mail-draft-error"><div role="status" aria-atomic="true"><h3 tabindex="-1">${text("Message wasn’t sent")}</h3><p>${text(session.error.value)}</p></div><div class="mail-feedback-actions"><aster-button .label=${text("Try sending again")} .disabled=${!instance.commands.send.enabled.value} @click=${() => { void instance.commands.send.execute().catch(() => {}); }}></aster-button><aster-button .label=${text("Dismiss")} @click=${event => { const panel = event.currentTarget.closest(".mail-draft"); session.error.value = ""; queueMicrotask(() => panel.querySelector("textarea")?.focus()); }}></aster-button></div></section>` : ""}
          <aster-field .label=${text("To")} .labelled=${true} .keyboard=${"email"} .inputDirection=${"ltr"} .value=${session.to.value} .hostDisabled=${session.busy.value} .hint=${session.to.value && !validRecipients(session.to.value) ? text("Enter email addresses separated by commas.") : ""} @input=${e => update("to", e.currentTarget.value)}></aster-field>
          <aster-field .label=${text("Subject")} .labelled=${true} .inputDirection=${"auto"} .value=${session.subject.value} .hostDisabled=${session.busy.value} @input=${e => update("subject", e.currentTarget.value)}></aster-field>
          <aster-rich-text .formats=${formats} .attachments=${draftPolicy(session)}
            .settings=${{ label: text("Message"), direction: "auto", disabled: session.busy.value }}
            .value=${session.markup.value || plainMarkup(session.body.value)}
            @value-change=${event => {
              const value = event.detail.value;
              const document = new DOMParser().parseFromString(value, "text/html");
              update("markup", value);
              update("body", document.body.textContent);
              update("rich", richHtmlToMarkdown(value, { referenceSchemes: attachments.referenceSchemes }));
            }}></aster-rich-text>
          <div class="mail-draft-files">
            <aster-button .label=${text("Attach a file")} .disabled=${session.busy.value || session.uploading.value}
              .icon=${icon("M8 13l6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l8-8m-4 9 6-6")}
              @click=${event => event.currentTarget.nextElementSibling?.click()}></aster-button>
            <input type="file" data-mail-attachment hidden ?disabled=${session.busy.value || session.uploading.value}
              @change=${event => {
                const input = event.currentTarget, file = input.files[0];
                if (file) void uploadFile(session, file);
                input.value = "";
              }}>
            ${session.files.value.length ? html`<ul>${session.files.value.map(file => html`<li>
              <bdi>${file.name}</bdi><aster-button .label=${text("Remove {name}", { name: file.name })} .disabled=${session.busy.value}
                @click=${() => update("files", session.files.peek().filter(entry => entry.ref !== file.ref))}>${text("Remove")}</aster-button>
            </li>`)}</ul>` : ""}
            ${session.uploadError.value ? html`<p role="status">${text(session.uploadError.value)}
              <aster-button .label=${text("Retry upload")} @click=${() => void uploadFile(session, session.pendingFile)}></aster-button></p>` : ""}
            <aster-progress-status .busy=${session.uploading.value} .pendingText=${text("Uploading attachment…")} .completeText=${""}></aster-progress-status>
          </div>
          <aster-progress-status .busy=${session.busy.value} .error=${undefined} .pendingText=${text("Sending message…")} .completeText=${""}></aster-progress-status>

        </section>`;
      }
      default: return html`<section class="mail-welcome"><h2>Select a message to read.</h2><p>Open a message or start a new draft.</p></section>`;
    }
  },
});
void MailPanel;

try {
  const mock = await createMockService({ metadata, data, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const calls = [];
  const transport = auth.wrap(async request => {
    calls.push({ method: request.method, url: request.url, expired });
    if (expired) return { status: 401, headers: { "www-authenticate": 'Bearer realm="mail", error="invalid_token"' }, body: JSON.stringify({ error: { code: "SessionExpired", message: "Sign in to continue." } }) };
    return mock.transport(request);
  });
  const ctx = await DataContext.connect(transport);
  const folders = signal([
    { id: "Inbox", label: "Inbox", icon: "↓" }, { id: "Sent", label: "Sent", icon: "↗" },
    { id: "Drafts", label: "Drafts", icon: "▱" }, { id: "Archive", label: "Archive", icon: "▤" },
  ]);
  const savedDrafts = signal([
    { to: "maya.wilson@example.test", subject: "Re: Saturday access at North Dock", body: "Hi Maya, I’ve updated the crew’s arrival time. I’ll confirm the van registration this afternoon." },
    { to: "priya.shah@example.test", subject: "Radio allocation for Saturday", body: "Could we set aside one spare radio at the warehouse?" },
    { to: "layla.mansour@example.test", subject: "Workshop room access", body: "Can you check whether the room is open at 09:30 so I can try the projector?" },
    { to: "noa.levi@example.test", subject: "Survey equipment return", body: "The crew will bring the equipment back on Monday morning." },
    { to: "james.chen@example.test", subject: "June project notes", body: "I’ve collected the decisions from the North Dock survey. I’ll share the notes after our review." },
  ]);
  const originalDrafts = new WeakMap();
  async function refreshCounts() {
    const rows = await ctx.source.aggregate("Messages", { filter: { op: "or", args: [
      { op: "ne", field: "folder", value: "Inbox" }, { op: "eq", field: "unread", value: true },
    ] }, groupBy: ["folder"] });
    folders.value = folders.peek().map(item => item.id === "Drafts" ? item : { ...item, badge: String(rows.find(row => row.folder === item.id)?.count ?? 0) });
  }
  async function confirmDiscard(signal) {
    const dialog = $("#discard");
    dialog.bodyLayout = "edge-to-edge";
    if (dialog.open || signal.aborted) return false;
    return new Promise(resolve => {
      let discard = false;
      dialog.labelledBy = "discard-title";
      dialog.content = html`<div class="mail-confirm"><h2 id="discard-title">${text("Discard this draft?")}</h2><p>${text("Your unsent message will be removed.")}</p><div class="mail-confirm-actions"><aster-button .label=${text("Keep editing")} @click=${() => dialog.close()}></aster-button><aster-button .label=${text("Discard draft")} @click=${() => { discard = true; dialog.close(); }}></aster-button></div></div>`;
      const finish = () => {
        signal.removeEventListener("abort", abort); dialog.removeEventListener("close", finish);
        resolve(!signal.aborted && discard);
      };
      const abort = () => { dialog.close(); finish(); };
      dialog.addEventListener("close", finish, { once: true });
      signal.addEventListener("abort", abort, { once: true });
      queueMicrotask(() => { if (!signal.aborted) dialog.show(); else finish(); });
    });
  }
  const authoring = defineCompositeRegistry({ inputs: { ctx: t.instance(DataContext), folders: t.signal(sidebarItems), refreshCounts: t.custom("refresh function", value => typeof value === "function"), sessionRegistry: t.custom("session component registry", value => typeof value?.component === "function") },
    models: { "mail-workspace": mailWorkspaceType }, components: { Sidebar: asterComponents.Sidebar, Grid: asterComponents.Grid, Tabs: asterComponents.Tabs, MailToolbar: compositeElement(MailToolbar),
      MailPanel: { props: { session: t.custom("mail session", value => !!value?.id) },
        create: ({ props }) => {
          const element = document.createElement("aster-mail-panel"); element.session = props.session;
          return { element, canEvict: () => !props.session.dirty.peek() && !props.session.busy?.peek(), canClose: async signal => {
            const session = props.session;
            if (session.busy?.peek() || session.uploading?.peek() || session.inlineUploads?.peek()) return false;
            const accepted = !session.dirty.peek() || await confirmDiscard(signal);
            return accepted && !signal.aborted && !session.busy?.peek();
          } };
        } },
    },
    renderers: {
      "mail-date": defineCompositeRenderer(["fieldPresentation"], ({ value }) => html`<time datetime=${value} title=${receivedText(value)}>${receivedText(value, true)}</time>`),
      "mail-sender": defineCompositeRenderer(["fieldPresentation"], ({ entity: record }) => {
        const name = record.folder === "Sent" ? record.recipient : record.sender;
        return html`<span dir="auto" title=${name} class=${record.unread ? "mail-sender mail-unread" : "mail-sender"}>${record.unread ? html`<span class="mail-unread-dot" aria-hidden="true"></span><span class="aster-sr-only">${text("Unread")} </span>` : ""}${name}</span>`;
      }),
      "mail-subject": defineCompositeRenderer(["fieldPresentation"], ({ entity: record }) => {
        const snippet = record.snippet || record.body.split("\n").find(line => line.trim()) || "";
        return html`<div class="mail-subject">
          <span dir="auto" title=${record.subject} class=${record.unread ? "mail-unread" : ""}>${record.starred ? html`<span class="mail-star" title=${text("Starred")} aria-label=${text("Starred")}>★ </span>` : ""}${record.subject}</span>
          <small dir="auto" title=${snippet}>${snippet}</small>
        </div>`;
      }),
      "mail-panel": defineCompositeRenderer(["renderPanel"], item => item.value === "welcome"
        ? html`<aster-mail-panel .session=${{ id: "welcome", kind: "preview", record: instance.model.preview, entries: instance.model.conversation,
          error: instance.model.threadError, load: () => instance.model.read(instance.model.preview.peek()) }}></aster-mail-panel>`
        : html`${instance.model.panels.get(item.value)?.value.value?.element ?? ""}`) } });
  const response = await fetch("./mail.ui.json");
  if (!response.ok) throw new Error("Mail workspace definition unavailable.");
  const { definition: raw, sources } = await response.json();
  const definition = authoring.validate(raw, sources);
  const placement = authoring.placement(definition, place => html`<div class="mail-layout">
    <aside class="mail-folders">${place("folders")}</aside>
    <aster-split class="mail-split" .label=${"Resize message list"} .min=${280} .max=${460} .size=${360} .narrow=${"single"}
      .start=${html`<section class="mail-list" aria-label="Message list">
        <div class="mail-resume" hidden></div>
        <div class="mail-search"><aster-field id="search" .label=${"Search this folder"} .placeholder=${"Search this folder…"} .keyboard=${"search"}></aster-field>
          <div class="mail-filters" role="group" aria-label="Filter messages">
            <button type="button" data-filter="all" aria-pressed="true">All</button>
            <button type="button" data-filter="unread" aria-pressed="false">Unread</button>
            <button type="button" data-filter="starred" aria-pressed="false">Starred</button>
          </div>
        </div>
        <div class="mail-grid">${place("messages", { fill: true })}</div><div class="mail-drafts" hidden></div>
      </section>`}
      .end=${html`<section class="mail-reader" aria-label="Reading pane">
        <aster-button id="mail-back" hidden .label=${"Back to messages"} .icon=${html`<svg viewBox="0 0 24 24" aria-hidden="true" data-mirror><path d="M20 12H4m7-7-7 7 7 7"/></svg>`}></aster-button>
        <div class="mail-reader-scroll">${place("reading")}</div>
        <footer class="mail-compose-actions" id="mail-send" hidden></footer>
      </section>`}></aster-split>
    <div class="mail-actions">${place("actions")}</div>
  </div>`);
  // The Tabs renderer runs during mounting; resolve the owner after model creation.
  const host = $("#mail");
  provideScope(host, pageScope);
  instance = new Composite(definition, authoring.registry, { ctx, inputs: { ctx, folders, refreshCounts, sessionRegistry: authoring.registry }, sources, placement });
  instance.mount(host);
  await Promise.all(Object.values(instance.children).map(child => child.ensure()));
  const model = instance.model;
  const settings = $("#mail-appearance");
  host.querySelector(".mail-folders").append(settings);
  const languageChoice = $("#mail-language");
  languageChoice.value = language.peek();
  languageChoice.addEventListener("change", event => {
    language.value = event.detail;
    initialRTL.value = false;
    regional.setOverrides({ locale: regionFor(language.peek()) });
    const url = new URL(location.href);
    url.searchParams.set("language", language.peek());
    url.searchParams.delete("locale");
    url.searchParams.delete("dir");
    history.replaceState(history.state, "", url);
  });
  const appearanceControls = settings.querySelector(".mail-appearance-controls");
  const setAppearance = (id, value) => {
    const choice = $(`#${id}`);
    choice.value = value;
    choice.dispatchEvent(new CustomEvent("change", { detail: value, bubbles: true }));
  };
  const syncAppearance = () => {
    render(html`
      ${themeSwitch({ theme: $("#theme").value, menu: () => appearanceControls.querySelector("aster-menu"),
        select: theme => setAppearance("theme", theme), text })}
      ${lampSwitch({ scheme: $("#scheme").value, select: scheme => setAppearance("scheme", scheme), text })}
      <aster-menu></aster-menu>
    `, appearanceControls);
  };
  const appearance = new MutationObserver(syncAppearance);
  appearance.observe(document.documentElement, { attributes: true, attributeFilter: ["data-identity", "data-scheme"] });
  instance.lifetime.defer(() => appearance.disconnect());
  const stop = effect(() => { $("#notice").textContent = text(model.notice.value); $("#auth-progress").busy = auth.recovering.value; });
  $("#auth-progress").pendingText = "Waiting for sign-in…"; $("#auth-progress").completeText = "";
  host.querySelector("aster-sidebar").addEventListener("navigate", event => {
    event.preventDefault();
    model.selection.clear();
    model.preview.value = undefined;
    model.active.value = "welcome";
    model.filter.value = "all";
    model.search.value = "";
    $("#search").value = "";
    model.folder.value = event.detail;
    showPane("start");
  });
  const grid = host.querySelector("aster-grid");
  const split = host.querySelector("aster-split");
  const back = $("#mail-back");
  const sendArea = $("#mail-send");
  instance.lifetime.defer(effect(() => {
    document.documentElement.lang = language.value;
    document.documentElement.dir = language.value === "ar" || initialRTL.value ? "rtl" : "ltr";
    document.querySelector(".showcase-nav")?.setAttribute("lang", "en");
    $("#theme").label = text("Theme");
    languageChoice.options = languageOptions(language.value);
    languageChoice.label = text("Language");
    back.label = text("Back to messages");
    split.label = text("Resize message list");
    grid.label = text("Messages in the selected folder");
    host.setAttribute("aria-label", text("Mail workspace"));
    host.querySelector(".mail-reader").setAttribute("aria-label", text("Reading pane"));
    host.querySelector(".mail-list").setAttribute("aria-label", text("Message list"));
    host.querySelector("aster-sidebar").label = text("Mail folders");
    host.querySelector("aster-tabs").label = text("Open messages and drafts");
    $("#search").label = text("Search this folder");
    $("#search").placeholder = `${text("Search this folder")}…`;
    const filters = host.querySelector(".mail-filters");
    filters.setAttribute("aria-label", text("Filter messages"));
    for (const button of filters.querySelectorAll("button")) {
      button.textContent = text({ all: "All", unread: "Unread", starred: "Starred" }[button.dataset.filter]);
    }
    const items = folders.peek();
    folders.value = items.map(item => ({ ...item, label: text(item.id) }));
    lab.heading = text("Demo controls");
    lab.querySelector(".mail-demo-controls > span").textContent = text("Local simulation · No real mail or sign-in requests");
    $("#feedback").setAttribute("aria-label", text("Mail notification"));
    for (const [id, label] of Object.entries({
      expire: "Expire session & refresh", "expire-only": "Expire session", arrival: "Receive sample mail",
      "fail-upload": "Interrupt next upload", background: "Refresh every 30 seconds", retry: "Try again", dismiss: "Dismiss",
    })) $(`#${id}`).label = text(label);
    $("#auth-progress").pendingText = text("Waiting for sign-in…");
    syncAppearance();
  }));
  const readingUpdates = new Set();
  const markOpened = async record => {
    if (!record?.unread || readingUpdates.has(record.id)) return;
    readingUpdates.add(record.id);
    try { await run(() => model.mark([record], { unread: false }), "Message couldn’t be marked as read"); }
    finally { readingUpdates.delete(record.id); }
  };
  const stopSend = effect(() => {
    const draft = model.currentDraft.value;
    sendArea.hidden = !draft;
    render(draft ? html`
      <aster-button .label=${text("Send message")} .variant=${"primary"} .disabled=${!instance.commands.send.enabled.value}
        @click=${() => { void instance.commands.send.execute().catch(() => {}); }}></aster-button>
      ${draft.dirty.value ? html`<span class="mail-meta">${text("Draft retained in this session")}</span>` : ""}
    ` : "", sendArea);
  });
  instance.lifetime.defer(stopSend);
  // Narrow composition gives the whole viewport to the draft; CSS keys off this attribute.
  instance.lifetime.defer(effect(() => {
    host.toggleAttribute("data-composing", !!model.currentDraft.value && split.narrowed && split.active === "end");
  }));
  let lastRowKey;
  const draftList = host.querySelector(".mail-drafts");
  const draftRow = ({ subject, to, body }, open) => {
    const title = subject || text("New message");
    const snippet = body.trim().split("\n").find(line => line.trim());
    return html`<li><button type="button" class="mail-draft-row" aria-label=${title} @click=${open}>
      <span class="mail-draft-subject" dir="auto" title=${title}>${title}</span>
      ${to ? html`<span class="mail-draft-recipient">${text("To")}: <bdi title=${to}>${to}</bdi></span>` : ""}
      ${snippet ? html`<small dir="auto" title=${snippet}>${snippet}</small>` : ""}
    </button></li>`;
  };
  const stopDraftList = effect(() => {
    const drafts = model.sessions.value.filter(session => session.kind === "draft");
    const saved = savedDrafts.value;
    const count = String(drafts.length + saved.length);
    const items = folders.peek();
    if (items.find(item => item.id === "Drafts").badge !== count) folders.value = items.map(item => item.id === "Drafts" ? { ...item, badge: count } : item);
    const viewing = model.folder.value === "Drafts";
    draftList.hidden = !viewing;
    host.querySelector(".mail-grid").hidden = viewing;
    host.querySelector(".mail-search").hidden = viewing;
    if (viewing) render(html`<h2>${text("Drafts")}</h2><ul>
      ${drafts.map(draft => draftRow({ subject: draft.subject.value, to: draft.to.value, body: draft.body.value }, () => { model.active.value = draft.id; }))}
      ${saved.map(draft => draftRow(draft, () => {
        savedDrafts.value = savedDrafts.peek().filter(entry => entry !== draft);
        originalDrafts.set(model.newDraft(draft), draft);
      }))}
    </ul>`, draftList);
  });
  // On a phone the open drafts live in the hidden reading pane; offer them where a person returns to.
  const resume = host.querySelector(".mail-resume");
  // One draft shows its row; several collapse behind one button so the message list keeps the screen.
  const resumeOpen = signal(false);
  let resumeOpener = null;
  const stopResume = effect(() => {
    const drafts = model.sessions.value.filter(session => session.kind === "draft");
    const show = split.narrowed && split.active === "start" && model.folder.value !== "Drafts" && drafts.length > 0;
    resume.hidden = !show;
    const many = drafts.length > 1;
    const expanded = many && resumeOpen.value;
    // aster-allow native-button: a resume row is a block of icon, two lines of text and a chevron; aster-button has one label line and no trailing slot.
    const row = draft => html`<li><button type="button" class="mail-draft-row mail-resume-row" data-draft=${draft.id}
      aria-label=${`${text("Continue draft")}: ${draft.subject.value || text("New message")}`}
      @click=${() => { resumeOpener = draft.id; resumeOpen.value = false; model.active.value = draft.id; showPane("end", { focus: true }); }}>
      <span class="mail-resume-icon">${actionIcons.edit}</span>
      <span class="mail-resume-text"><strong class="mail-resume-action">${text("Continue draft")}</strong>
        <span class="mail-draft-subject" dir="auto">${draft.subject.value || text("New message")}</span>
        <small>${text("Draft retained in this session")}</small></span>
      <svg class="mail-resume-chevron" viewBox="0 0 16 16" aria-hidden="true" data-mirror><path d="m6 3 5 5-5 5"/></svg>
    </button></li>`;
    // aster-allow native-button: the drafts disclosure is the same block row, with aria-expanded; aster-button cannot hold the second line or chevron.
    render(!show ? "" : html`${many ? html`<button type="button" class="mail-draft-row mail-resume-row mail-resume-toggle"
      aria-expanded=${String(expanded)} aria-controls="mail-resume-list" aria-label=${`${text("Drafts")}: ${drafts.length}`}
      @click=${() => { resumeOpen.value = !resumeOpen.peek(); }}>
      <span class="mail-resume-icon">${actionIcons.edit}</span>
      <span class="mail-resume-text"><strong class="mail-resume-action">${text("Drafts")} (${drafts.length})</strong>
        <small>${text("Saved for this session")}</small></span>
      <svg class="mail-resume-chevron mail-resume-disclosure" viewBox="0 0 16 16" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
    </button>` : ""}<ul id="mail-resume-list" ?hidden=${many && !expanded}>${drafts.map(row)}</ul>`, resume);
  });
  const filterButtons = [...host.querySelectorAll("[data-filter]")];
  for (const button of filterButtons) button.addEventListener("click", () => { model.selection.clear(); model.filter.value = button.dataset.filter; });
  const stopFilters = effect(() => {
    const filter = model.filter.value;
    for (const button of filterButtons) button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    grid.empty = text(model.search.value || filter !== "all" ? "No messages match. Clear search or choose All." : "This folder is empty.");
    grid.error = (_error, retry) => html`<p>${text("Messages couldn’t load.")}</p><aster-button .label=${text("Retry loading messages")} @click=${retry}></aster-button>`;
  });
  const stopCurrent = effect(() => {
    const id = model.active.value === "welcome" ? model.preview.value?.id
      : model.sessions.value.find(session => session.id === model.active.value)?.record?.id;
    grid.presentation = {
      columns: { sender: { title: text("From") }, subject: { title: text("Subject") }, date: { title: text("Received") } },
      rowClass: row => id !== undefined && row.entity.id === id ? "mail-current" : undefined,
    };
  });
  const syncBack = () => {
    const reading = split.narrowed && split.active === "end";
    back.hidden = !reading;
    host.toggleAttribute("data-reading", reading);
  };
  const showPane = (pane, { focus = false, historyEntry = true } = {}) => {
    if (split.active === pane) return;
    split.active = pane;
    syncBack();
    if (historyEntry && split.narrowed) {
      if (pane === "end" && !history.state?.mailReader) history.pushState({ mailReader: true }, "");
      if (pane === "start" && history.state?.mailReader) history.back();
    }
    if (focus && split.narrowed) requestAnimationFrame(() => {
      if (split.active !== pane || !split.narrowed) return;
      if (pane === "end") {
        const heading = host.querySelector('[role="tabpanel"]:not([hidden]) h2');
        if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
      } else {
        const draftRow = resumeOpener && !resume.hidden ? resume.querySelector(`[data-draft="${resumeOpener}"]`) : null;
        const opener = draftRow?.closest("[hidden]") ? resume.querySelector(".mail-resume-toggle") : draftRow;
        resumeOpener = null;
        if (opener) { opener.focus({ preventScroll: true }); return; }
        const rows = [...grid.querySelectorAll('[role="row"][data-key]')];
        const matching = rows.find(row => row.dataset.key === lastRowKey);
        const row = matching ?? rows[0];
        const target = row?.querySelector('[tabindex="0"], [role="gridcell"]') ?? filterButtons.find(button => button.dataset.filter === model.filter.peek()) ?? $("#search");
        if (target instanceof HTMLElement && !target.hasAttribute("tabindex") && target.getAttribute("role") === "gridcell") target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    });
  };
  split.addEventListener("narrowed-change", syncBack);
  back.addEventListener("click", () => showPane("start", { focus: true }));
  const navigateHistory = () => showPane(history.state?.mailReader ? "end" : "start", { focus: true, historyEntry: false });
  addEventListener("popstate", navigateHistory);
  instance.lifetime.defer(() => removeEventListener("popstate", navigateHistory));
  const stopPane = effect(() => {
    // Only an activation changes the pane; Back and resizing must not reopen it.
    if (model.active.value !== "welcome") untracked(() => showPane("end", { focus: true }));
  });
  instance.lifetime.defer(stopPane);
  instance.lifetime.defer(stopDraftList);
  instance.lifetime.defer(stopResume);
  instance.lifetime.defer(stopFilters);
  instance.lifetime.defer(stopCurrent);
  const visualViewport = globalThis.visualViewport;
  const resizeForKeyboard = () => {
    const height = visualViewport?.height;
    const keyboard = height && visualViewport.scale === 1 && height < innerHeight - 80;
    host.toggleAttribute("data-visual-keyboard", !!keyboard);
    if (keyboard) {
      host.style.setProperty("--mail-viewport", `${height}px`);
      host.style.setProperty("--mail-viewport-offset", `${visualViewport.offsetTop}px`);
    } else {
      host.style.removeProperty("--mail-viewport");
      host.style.removeProperty("--mail-viewport-offset");
    }
  };
  visualViewport?.addEventListener("resize", resizeForKeyboard);
  visualViewport?.addEventListener("scroll", resizeForKeyboard);
  instance.lifetime.defer(() => {
    visualViewport?.removeEventListener("resize", resizeForKeyboard);
    visualViewport?.removeEventListener("scroll", resizeForKeyboard);
  });
  grid.addEventListener("row-open", event => {
    event.preventDefault();
    const record = ctx.store.get("Messages", event.detail.key)?.entity;
    lastRowKey = event.detail.key;
    model.open(record);
    void markOpened(record);
    if (!split.narrowed) queueMicrotask(() => host.querySelector('[role="tab"][aria-selected="true"]')?.focus());
  });
  grid.addEventListener("click", event => {
    const row = event.target.closest('[role="row"][data-key]');
    if (row && !event.target.closest('button, input, select, textarea, a[href]')) {
      lastRowKey = row.dataset.key;
      model.active.value = "welcome";
      showPane("end", { focus: true });
      const record = ctx.store.get("Messages", row.dataset.key)?.entity;
      if (record) {
        void model.read(record);
        void markOpened(record);
      }
    }
  });
  const tabs = host.querySelector("aster-tabs");
  tabs.addEventListener("change", event => { if (event.target === tabs) model.active.value = event.detail; });
  tabs.addEventListener("close", async event => {
    if (event.target !== tabs) return;
    const session = model.sessions.peek().find(entry => entry.id === event.detail);
    const original = session?.dirty.peek() ? undefined : originalDrafts.get(session);
    if (await model.close(event.detail) && original) savedDrafts.value = [...savedDrafts.peek(), original];
  });
  const search = $("#search");
  search.addEventListener("input", event => {
    if (!event.isComposing) model.search.value = search.value;
  });
  search.addEventListener("compositionend", () => { model.search.value = search.value; });
  function report(error, title, retry) {
    if (error instanceof AuthenticationError) $("#background").checked = false;
    model.notice.value = "";
    feedback.value = { title, detail: friendlyError(error), retry };
  }
  const run = async (action, title = "Mail couldn’t update") => {
    feedback.value = undefined;
    try { await action(); } catch (error) { report(error, title, () => run(action, title)); }
  };
  const commandStops = Object.entries(instance.commands).map(([name, cmd]) => effect(() => {
    const error = cmd.error.value;
    if (name === "send") {
      if (error) { model.notice.value = ""; requestAnimationFrame(() => { const heading = host.querySelector('[role="tabpanel"]:not([hidden]) .mail-draft-error h3'); heading?.scrollIntoView({ block: "nearest", behavior: "instant" }); heading?.focus({ preventScroll: true }); }); }
      return;
    }
    if (cmd.busy.value) feedback.value = undefined;
    if (error) report(error, ({ refresh: "Mail couldn’t refresh", read: "Messages weren’t marked as read", open: "Message couldn’t open" })[name] ?? "Mail couldn’t update", () => run(() => cmd.execute(), ({ refresh: "Mail couldn’t refresh", read: "Messages weren’t marked as read", open: "Message couldn’t open" })[name] ?? "Mail couldn’t update"));
  }));
  const stopFeedback = effect(() => {
    const item = feedback.value;
    $("#feedback").hidden = !item;
    $("#feedback-title").textContent = text(item?.title ?? "");
    $("#feedback-detail").textContent = text(item?.detail ?? "");
  });
  $("#dismiss").addEventListener("click", () => { feedback.value = undefined; host.querySelector("aster-grid")?.focus(); });
  $("#retry").addEventListener("click", () => { void feedback.peek()?.retry(); });
  $("#expire").addEventListener("click", event => { event.currentTarget.focus(); expired = true; void run(() => instance.commands.refresh.execute(), "Mail couldn’t refresh"); });
  $("#expire-only").addEventListener("click", () => { expired = true; model.notice.value = "Session expired. Your next data operation will ask you to sign in."; });
  let arrival = 1;
  $("#arrival").addEventListener("click", () => void run(async () => {
    const number = arrival++;
    const body = "A new message arrived while you were working. Your drafts and open messages stay mounted.";
    await ctx.create("Messages", { id: 2000 + number, sender: "Priya Shah", senderAddress: "priya.shah@example.test", recipient: "alex@example.test", subject: `New arrival ${number}`, body, folder: "Inbox", unread: true, date: new Date().toISOString(), thread: `arrival-${number}`, snippet: body, locale: "en", starred: false, cc: "", attachments: "[]", rich: "" });
    await refreshCounts(); model.notice.value = "A sample message arrived in Inbox.";
  }));
  const background = instance.activity.run(({ signal, refresh, markFresh }) => {
    if (!$("#background").checked) return;
    const update = async () => {
      if (signal.aborted || !$("#background").checked || auth.recovering.peek()) return;
      await run(async () => { await instance.commands.refresh.execute(); markFresh(); }, "Mail couldn’t refresh");
    };
    if (refresh) void update();
    const interval = setInterval(() => void update(), 30_000);
    return () => clearInterval(interval);
  });
  const visibility = () => instance.activity.setActive(!document.hidden);
  document.addEventListener("visibilitychange", visibility);
  instance.lifetime.defer(() => document.removeEventListener("visibilitychange", visibility));
  $("#background").addEventListener("change", () => background.invalidate());
  visibility();
  await refreshCounts();
  globalThis.mailDemo = { auth, ctx, mock, instance, calls, background, missingTranslations, get loginCount() { return loginCount; } };
  addEventListener("pagehide", event => { if (!event.persisted) { stop(); stopFeedback(); commandStops.forEach(dispose => dispose()); auth.dispose(); instance.dispose(); } });
} catch (error) { $("#mail").setAttribute("role", "alert"); $("#mail").textContent = error.message; auth.dispose(); }
