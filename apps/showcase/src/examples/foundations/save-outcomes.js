import "@getaster/elements";
import { showOutcome } from "@getaster/elements";
import { Authentication, AuthenticationError, DataContext, EditModel, keyText, runWrites } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { html } from "lit-html";

const embedded = new URLSearchParams(location.search).get("embedded") === "1";
if (embedded) document.body.classList.add("embedded");
const $ = id => document.getElementById(id);

const json = async name => {
  const response = await fetch(`../lib/demo/${name}.json`);
  if (!response.ok) throw new Error(`Could not load ${name}`);
  return response.json();
};
const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
mock.faults.writeLatencyMs = 300;
// While a failure is chosen, every write fails that way; reads are untouched.
// While the session is expired, the service refuses every request with 401 before doing anything.
let chosen, expired = false;
const writes = [];
const service = request => {
  if (request.method !== "GET") writes.push({ method: request.method, expired });
  if (expired) return Promise.resolve({ status: 401, headers: { "content-type": "application/json", "www-authenticate": 'Bearer error="invalid_token"' }, body: JSON.stringify({ error: { code: "SessionExpired", message: "token expired" } }) });
  if (request.method !== "GET" && chosen) mock.faults.failNext(chosen[0], chosen[1]);
  return mock.transport(request);
};

// The page owns its sign-in dialog; Authentication holds the refused requests until it settles.
const login = $("login");
let signIns = 0;
function recover({ signal }) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", abort);
      login.removeEventListener("close", cancel);
      login.close();
      if (error) reject(error);
      else { expired = false; signIns++; resolve(); }
    };
    const cancel = () => finish(new AuthenticationError("cancelled"));
    const abort = () => finish(signal.reason);
    login.content = html`<p>Your session expired. Sign in again as <strong>alex@example.test</strong> to finish what you were doing. Your changes stay where they are.</p>
      <div class="actions">
        <aster-button .tone=${"primary"} .label=${"Simulate sign-in"} @click=${() => finish()}></aster-button>
        <aster-button .label=${"Simulate a failed sign-in"} @click=${() => finish(new AuthenticationError("failed"))}></aster-button>
        <aster-button .label=${"Cancel"} @click=${cancel}></aster-button>
      </div>`;
    login.addEventListener("close", cancel);
    signal.addEventListener("abort", abort, { once: true });
    login.show();
  });
}
const auth = new Authentication({
  identity: () => "demo/alex@example.test",
  recover,
  // This service refuses an expired session before applying anything, so a 401 is safe to send once more after signing in.
  replay: ({ response }) => response.status === 401,
});
const ctx = await DataContext.connect(auth.wrap(service));
globalThis.saveDemo = { writes, signIns: () => signIns };

// The failures to choose from. "Proven not applied" adds the service's marker that nothing was written.
const FAULTS = {
  none: undefined,
  field: [400, { code: "NameTaken", message: "Another project already has this name.", target: "name" }],
  // No field to put it on: the first code's text is approved for people below, the second's repeats a private value.
  closed: [409, { code: "ProjectClosed", message: "This project is closed. Ask its owner to reopen it.", "@AsterData.Outcome": "NotApplied", "@AsterData.NotApplied": true }],
  duplicate: [409, { code: "Duplicate", message: "Key (contact)=(ada@example.test) already exists in projects_contact_key.", "@AsterData.Outcome": "NotApplied", "@AsterData.NotApplied": true }],
  "server-unknown": [500, { code: "Internal", message: "deadlock detected on projects_pkey" }],
  "busy-unknown": [503, { code: "Busy", message: "upstream timed out after 30s" }],
  "busy-no": [503, { code: "Busy", message: "upstream timed out after 30s", "@AsterData.Outcome": "NotApplied", "@AsterData.NotApplied": true }],
};
const fault = $("fault");
Object.assign(fault, { label: "Fails with", labelled: true, value: "none", options: [
  { value: "none", label: "Nothing: it saves" },
  { value: "field", label: "A problem with the name" },
  { value: "closed", label: "Refused, with a reason written for people" },
  { value: "duplicate", label: "Refused, with a reason only for developers" },
  { value: "server-unknown", label: "Server error (500), unknown whether it saved" },
  { value: "busy-unknown", label: "Service busy (503), unknown whether it saved" },
  { value: "busy-no", label: "Service busy (503), proven not saved" },
] });
fault.addEventListener("change", () => { chosen = FAULTS[fault.value]; });

// A request in steps: the problems surface links each problem to its step, and the steps count them.
await ctx.reload("Projects", keyText([2]));
const request = new EditModel(ctx, "Projects", keyText([2]));
const STEPS = [{ value: "details", label: "Details" }, { value: "budget", label: "Budget" }];
let step = "details";
const steps = $("steps");
const problems = $("problems");
const go = id => {
  step = id;
  for (const panel of document.querySelectorAll("[data-step]")) panel.hidden = panel.dataset.step !== id;
  steps.value = id;
  $("back").disabled = id === "details";
  $("next").disabled = id === "budget";
};
Object.assign(steps, { label: "Project request", items: STEPS, problems });
steps.addEventListener("change", e => go(e.detail));
for (const name of ["name", "state", "budget"]) Object.assign($(name), { model: request, field: name, labelled: true });
Object.assign(problems, {
  model: request,
  personal: ["ProjectClosed"],
  destinations: () => [{ id: "details", label: "Details", fields: ["name", "state"] }, { id: "budget", label: "Budget", fields: ["budget"] }],
  reveal: destination => go(destination.id),
  actions: {
    check: async () => { await ctx.reload("Projects", keyText([2])); $("saved").textContent = "Reloaded. Compare it with your changes before saving again."; },
    // Send again only when nothing may have gone through; otherwise sign in and let the person check first.
    signIn: async () => {
      if (request.outcome.value?.applied === "no") return save();
      await ctx.reload("Projects", keyText([2])).catch(() => undefined);
      if (!expired) $("saved").textContent = "Signed in. Check the project before saving again.";
    },
  },
});
Object.assign($("back"), { label: "Back" });
Object.assign($("next"), { label: "Next" });
Object.assign($("save"), { label: "Save request", tone: "primary", busyLabel: "Saving…" });
Object.assign($("expire"), { label: "Expire session" });
Object.assign(login, { title: "Sign in to continue" });
$("back").addEventListener("click", () => go("details"));
$("next").addEventListener("click", () => go("budget"));
async function save() {
  $("saved").textContent = "";
  if (request.busy.value) return;
  if (!request.validate()) return;
  $("save").busy = true;
  try {
    if (await request.save().catch(() => undefined)) $("saved").textContent = "Saved.";
  } finally { $("save").busy = false; }
}
$("save").addEventListener("click", save);
$("expire").addEventListener("click", () => { expired = true; $("saved").textContent = "The session has expired. The next request will ask you to sign in."; });
go("details");

// A grid edited in place: each failed row says what went wrong.
const grid = document.createElement("aster-grid");
Object.assign(grid, { ctx, set: "Projects", label: "Projects", editable: true, editMode: "cell",
  view: { columns: [{ field: "name" }, { field: "state" }, { field: "health" }, { field: "budget" }], sort: [{ field: "name" }], filters: {}, frozen: 0 } });
$("table").append(grid);

// An action with no form of its own: its outcome is a toast that stays until dismissed.
const pin = $("pin");
Object.assign(pin, { label: "Pin project", busyLabel: "Pinning…" });
pin.addEventListener("click", async () => {
  await ctx.reload("Projects", keyText([3]));
  const edit = new EditModel(ctx, "Projects", keyText([3]));
  edit.set("pinned", !edit.values.value.pinned);
  pin.busy = true;
  const run = await runWrites([{ write: () => edit.save(), edit, record: "project" }]);
  pin.busy = false;
  const pinned = edit.values.value.pinned;
  edit.dispose();
  if (!run.ok) showOutcome($("toaster"), run, { host: pin });
  else $("toaster").show(pinned ? "Pinned." : "Unpinned.");
});
