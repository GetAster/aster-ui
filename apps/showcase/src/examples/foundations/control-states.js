import { TreeChoices } from "@getaster/elements";
import { DataContext, EditModel, keyFromText } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { html, render } from "lit-html";

document.querySelector("#mixed").indeterminate = true;
render(html`<aster-field-selection .label=${"Project fields"}
  .source=${{ fields: [
    { path: "id", label: "Identifier" }, { path: "name", label: "Project name" },
    { path: "budget", label: "Budget" }, { path: "notes", label: "Notes" },
    { path: "confidential", label: "Confidential" },
  ] }}
  .value=${["id", "name", "budget"]}
  .policy=${{
    id: { hide: "The identifier must remain visible", move: "The identifier cannot be moved directly" },
    budget: { move: "The budget order is managed by the application" },
    confidential: { select: "Confidential fields are unavailable in this view" },
  }}
  @value-change=${event => {
    document.querySelector("#field-selection-status").textContent = `Selected fields: ${event.detail.fields.map(field => field.label).join(", ")}`;
  }}></aster-field-selection>`, document.querySelector("#field-selection"));
document.querySelector("#field-selection-states").dataset.ready = "true";
render(html`
  <aster-field .label=${"Project"} .labelled=${true} .value=${"Spring launch"}></aster-field>
  <aster-field .label=${"Read-only project"} .labelled=${true} .value=${"Spring launch"} .readOnly=${true}></aster-field>
  <aster-number-field .label=${"Quantity"} .labelled=${true} .value=${"3"} .min=${0} .stepButtons=${true}></aster-number-field>
  <aster-number-field .label=${"Invalid quantity"} .labelled=${true} .value=${"-1"} .min=${0} .stepButtons=${true}></aster-number-field>
`, document.querySelector("#fields"));
const copyReference = {
  label: "Copy project reference", icon: "copy",
  run: async ({ text }) => {
    const status = document.querySelector("#field-action-status");
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = "Project reference copied.";
    } catch {
      status.textContent = "Couldn't copy the project reference.";
    }
  },
};
render(html`
  <aster-field .label=${"Project reference"} .labelled=${true} .value=${"PRJ-1042"} .readOnly=${true}
    .actions=${[copyReference]}></aster-field>
`, document.querySelector("#field-actions"));
render(html`
  <aster-field .label=${"Example access token"} .labelled=${true} .value=${"sample-token"}
    .masked=${{ reveal: true }}></aster-field>
  <aster-field .label=${"Read-only access token"} .labelled=${true} .value=${"sample-token"}
    .masked=${{ reveal: true }} .readOnly=${true}></aster-field>
  <aster-field .label=${"Disabled access token"} .labelled=${true} .value=${"sample-token"}
    .masked=${{ reveal: true }} .hostDisabled=${true}></aster-field>
`, document.querySelector("#masked-fields"));
render(html`
  <aster-button .label=${"Save"} .variant=${"primary"}></aster-button>
  <aster-button .label=${"Cancel"}></aster-button>
  <aster-button .label=${"Unavailable"} .reason=${"No changes to save"}></aster-button>
  <aster-button .label=${"Submit"} .busyLabel=${"Submitting…"} .busy=${true}></aster-button>
`, document.querySelector("#buttons"));
const people = ["Alex Morgan", "Sam Rivera"];
render(html`
  <ul class="named-button-list" role="list">
    ${people.map(person => html`<li>${person}
      <aster-button .label=${"Manage"} .accessibleLabel=${`Manage ${person}`}
        @click=${() => { document.querySelector("#named-button-result").textContent = `Managing ${person}`; }}></aster-button>
    </li>`)}
  </ul>
  <p id="named-button-result" role="status"></p>
`, document.querySelector("#named-buttons"));
// Inline disclosures, closed and open, inside a sentence.
const errors = html`<code>invalid_grant</code>, <code>invalid_scope</code>, <code>access_denied</code>, <code>server_error</code>`;
render(html`
  <p>authorize(request) raises <aster-disclosure .label=${"4 errors"} .body=${errors}></aster-disclosure></p>
  <p>refresh(token) raises <aster-disclosure .label=${"4 errors"} .body=${errors} .open=${true}></aster-disclosure></p>
`, document.querySelector("#disclosures"));

const json = async name => {
  const response = await fetch(`../lib/demo/${name}.json`);
  if (!response.ok) throw new Error(`Could not load ${name}`);
  return response.json();
};
const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
const context = await DataContext.connect(mock.transport);
const projectTasks = { op: "eq", field: "projectId", value: 1 };
const taskChoices = new TreeChoices(context, { set: "Tasks", parentField: "parentId", base: projectTasks });
const taskForm = new EditModel(context, "Tasks", undefined, { done: false });
const taskGrid = {
  parentField: "parentId",
  draggable: true,
  async saveReparent({ key, toParent }) {
    const response = await mock.external({
      method: "PATCH",
      url: `Tasks(${keyFromText(key)[0]})`,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ parentId: toParent === undefined ? null : keyFromText(toParent)[0] }),
    });
    if (response.status >= 400) throw new Error("Could not move the task.");
  },
};
render(html`<aster-form .model=${taskForm} .sections=${[{ items: [
  { field: "parentId", title: "Parent task in this project", options: taskChoices },
  { field: "done", labelPosition: "end" },
] }]}></aster-form>
<aster-grid .ctx=${context} .set=${"Tasks"} .label=${"Tasks in this project"} .base=${projectTasks}
  .view=${{ columns: [{ field: "title" }], sort: [{ field: "id" }], filters: {}, frozen: 0 }}
  .tree=${taskGrid}></aster-grid>`, document.querySelector("#tree-controls-example"));

const models = [false, true, null].map(done => new EditModel(context, "Tasks", undefined, { done }));
// Toolbar-style checks: the label beside the box, on one line.
const beside = [true, false].map(done => new EditModel(context, "Tasks", undefined, { done }));
render(html`${models.map((model, index) => html`<aster-check .model=${model} .field=${"done"}
  .label=${["Unchecked", "Checked", "Mixed"][index]} .labelled=${true}></aster-check>`)}
  <aster-check .model=${beside[0]} .field=${"done"} .label=${"Label after"} .labelled=${true} .labelPosition=${"end"}></aster-check>
  <aster-check .model=${beside[1]} .field=${"done"} .label=${"Label before"} .labelled=${true} .labelPosition=${"start"}></aster-check>`, document.querySelector("#checks"));
const budgets = [["3000", "Within budget"], ["7500", "Near the limit"], ["12400", "Over budget"]].map(([spent]) => new EditModel(context, "Projects", undefined, { budget: "10000", spent }));
const meterFor = (model, label) => html`<aster-meter .model=${model} .field=${"spent"} .maxField=${"budget"} .label=${label} .optimum=${0} .low=${"60%"} .high=${"90%"}
  .format=${{ style: "currency" }} .chrome=${{ value: "ratio" }}></aster-meter>`;
render(html`
  ${budgets.map((model, i) => meterFor(model, ["Within budget", "Near the limit", "Over budget"][i]))}
  <aster-meter .label=${"Storage used"} .value=${42} .min=${0} .max=${100} .format=${{ unit: "GB" }} .chrome=${{ value: "percent" }}></aster-meter>
  <aster-meter .label=${"No reading"} .value=${null}></aster-meter>
  <aster-meter .label=${"Quality score"} .value=${35} .max=${100} .low=${40} .high=${80} .optimum=${100}></aster-meter>
`, document.querySelector("#meters"));
const tuning = new EditModel(context, "Projects", undefined, { budget: "10000", spent: "2500" });
render(html`
  <aster-slider .labelled=${true} .label=${"Volume"} .value=${40}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Ticks"} .value=${30} .step=${10} .ticks=${true} .chrome=${{ tickLabels: true }}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Typed or dragged"} .value=${60} .step=${5} .chrome=${{ input: true }} .hint=${"Drag the thumb or type a value."}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Price"} .range=${true} .values=${[20, 80]} .step=${5} .ticks=${25} .format=${{ style: "currency" }} .chrome=${{ input: true, tickLabels: true }}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Range"} .range=${true} .values=${[30, 70]} .minGap=${10}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Disabled"} .value=${50} .disabled=${true}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Read-only"} .value=${50} .readOnly=${true}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Invalid"} .value=${140}></aster-slider>
  <aster-slider .labelled=${true} .label=${"Empty"} .value=${null}></aster-slider>
  <aster-slider .model=${tuning} .field=${"budget"} .labelled=${true} .label=${"Project budget"} .min=${0} .max=${20000} .step=${500} .format=${{ style: "currency" }} .chrome=${{ input: true }}></aster-slider>
`, document.querySelector("#sliders"));
const kinds = ["ok", "warning", "error", "info", "pending", "unknown"];
const words = { ok: "Reconciled", warning: "Overdue", error: "Failed", info: "Note", pending: "Awaiting approval", unknown: "Not checked" };
render(html`${kinds.map(kind => html`<span><aster-status-icon .status=${kind} .labelled=${false}></aster-status-icon>${words[kind]}</span>`)}`, document.querySelector("#status-words"));
render(html`${kinds.map(kind => html`<aster-status-icon .status=${kind} .size=${"control"}></aster-status-icon>`)}`, document.querySelector("#status-controls"));
render(html`<span><aster-status-icon .status=${"warning"} .reason=${"Payment is 12 days past due"}></aster-status-icon>Invoice 1042</span>
  <span><aster-status-icon .status=${"error"} .reason=${"The bank rejected the transfer"} .labels=${{ error: "Rejected" }}></aster-status-icon>Transfer 77</span>`, document.querySelector("#status-reasons"));
const series = [
  { name: "Revenue", values: [12, 14, 13, 17, 16, 19, 21], props: { tone: "trend" }, latest: "21" },
  { name: "Churn", values: [4.1, 3.8, 4.4, 3.6, 3.2, 3.4, 2.9], props: { tone: "trend", direction: "lowerIsBetter", marks: { min: true, max: true } }, latest: "2.9%" },
  { name: "Open tickets", values: [30, 34, 33, 41, 44, 40, 47], props: { kind: "area", tone: "trend", direction: "lowerIsBetter" }, latest: "47" },
  { name: "Uptime", values: [99.9, 99.95, null, null, 99.7, 99.92, 99.96], props: { reference: 99.9 }, latest: "99.96%" },
  { name: "Deliveries", values: [8, 8, 8, 8], props: { kind: "area", tone: "caution" }, latest: "8" },
  { name: "New region", values: [5], props: {}, latest: "5" },
  { name: "Not reported", values: [], props: {}, latest: "" },
];
render(html`<thead><tr><th scope="col">Measure</th><th scope="col">Last 7 days</th><th scope="col">Latest</th></tr></thead>
  <tbody>${series.map(s => html`<tr><td>${s.name}</td><td><aster-sparkline .label=${s.name} .values=${s.values} .kind=${s.props.kind ?? "line"}
    .tone=${s.props.tone ?? "neutral"} .direction=${s.props.direction ?? "higherIsBetter"} .marks=${s.props.marks ?? {}} .reference=${s.props.reference}></aster-sparkline></td><td>${s.latest}</td></tr>`)}</tbody>`,
  document.querySelector("#sparkline-table"));
render(html`<aster-sparkline class="spark-wide" .label=${"Cash balance"} .kind=${"area"} .tone=${"trend"} .reference=${0} .marks=${{ min: true, max: true }}
  .format=${{ style: "currency", currency: "GBP" }} .values=${[1200, 800, -150, -400, 300, 950, 1400, 1150, 1600, 2100]}></aster-sparkline>`, document.querySelector("#sparkline-wide"));
document.querySelector("#sparklines").dataset.ready = "true";
// Tooltips carry information found nowhere else on screen; each trigger takes focus so keyboard users reach the hint.
const project = "Spring launch campaign for the northern region";
render(html`
  <span>Variance <aster-tooltip .text=${"Actual less budget, in thousands of pounds"} .focusable=${true}><span class="tooltip-figure">−12</span></aster-tooltip></span>
  <span>Project <aster-tooltip .text=${project} .focusable=${true}><span class="tooltip-name">${project}</span></aster-tooltip></span>
  <span>Spent <aster-tooltip .placement=${"bottom"} .focusable=${true} .content=${() => html`Budget £40,000 · Actual £28,000 · 70% used`}><span class="tooltip-spent">£28,000</span></aster-tooltip></span>
`, document.querySelector("#tooltip-samples"));
document.querySelector("#tooltips").dataset.ready = "true";
// A member's role, bound through a form: allowed values from metadata, descriptions from the form field.
const membersService = await createMockService({
  metadata: {
    $Version: "4.01",
    $EntityContainer: "Team.Container",
    $Reference: {
      "https://oasis-tcs.github.io/odata-vocabularies/vocabularies/Org.OData.Core.V1.json": { $Include: [{ $Namespace: "Org.OData.Core.V1", $Alias: "Core" }] },
    },
    Team: {
      Member: {
        $Kind: "EntityType",
        $Key: ["id"],
        "@Core.Description": "Member",
        id: { $Type: "Edm.Int32", "@Core.Computed": true },
        name: { "@Core.Description": "Name" },
        role: {
          "@Core.Description": "Role",
          "@Validation.AllowedValues": [
            { Value: "viewer", "@Core.Description": "Viewer" },
            { Value: "editor", "@Core.Description": "Editor" },
            { Value: "admin", "@Core.Description": "Administrator" },
            { Value: "owner", "@Core.Description": "Owner" },
          ],
        },
        digest: {
          $Nullable: true,
          "@Core.Description": "Email digest",
          "@Validation.AllowedValues": [
            { Value: "daily", "@Core.Description": "Daily" },
            { Value: "weekly", "@Core.Description": "Weekly" },
          ],
        },
      },
      Container: { $Kind: "EntityContainer", Members: { $Collection: true, $Type: "Team.Member" } },
    },
  },
  data: { Members: [
    { id: 1, name: "Ada Lovelace", role: "editor", digest: null },
    { id: 2, name: "Grace Hopper", role: "admin", digest: "weekly" },
    { id: 3, name: "Katherine Johnson", role: "viewer", digest: "daily" },
    { id: 4, name: "Alan Turing", role: "viewer", digest: null },
  ] },
  wasm: new URL("../lib/odata_mock.wasm", import.meta.url),
});
const team = await DataContext.connect(membersService.transport);
const roleDetails = {
  viewer: { description: "Reads projects and comments." },
  editor: { description: "Changes records and runs reports." },
  admin: { description: "Manages members, billing and settings." },
  owner: { description: "Only the current owner can hand over ownership.", disabled: true },
};
const roster = team.collection({ set: "Members", orderBy: [{ field: "id" }] });
await roster.ensure(0, 4);
// Four stored members, and a new one whose role hasn't been chosen yet.
const members = [...roster.keys.value.map(key => new EditModel(team, "Members", key)), new EditModel(team, "Members", undefined, { name: "Mary Somerville", digest: null })];
members[4].validateField("role");
const roleForm = (model, label, { appearance = "list", digest = false, policy } = {}) => html`<aster-form .model=${model} .policy=${policy ?? {}}
  .sections=${[{ items: [
    { field: "role", title: label, control: "radio", radio: { choiceDetails: roleDetails, appearance } },
    ...(digest ? [{ field: "digest", control: "radio", hint: "None turns the digest off." }] : []),
  ] }]}></aster-form>`;
render(html`
  ${roleForm(members[0], "Role", { digest: true })}
  ${roleForm(members[1], "Role as cards", { appearance: "cards" })}
  ${roleForm(members[2], "Read-only role", { policy: { readOnly: true } })}
  ${roleForm(members[3], "Disabled role", { policy: { disabled: true } })}
  ${roleForm(members[4], "Role, not chosen", { appearance: "cards" })}
`, document.querySelector("#radio-group-forms"));
document.querySelector("#radio-groups").dataset.ready = "true";
addEventListener("pagehide", () => [...models, ...beside, ...budgets, tuning, ...members].forEach(model => model.dispose()));
document.querySelector("#controls").dataset.ready = "true";
document.querySelector("#measures").dataset.ready = "true";
document.querySelector("#statuses").dataset.ready = "true";
