import "@getaster/elements";
import { DataContext, EditModel, SharedFilters } from "@getaster/data";
import { html, render } from "lit-html";
import { effect } from "@preact/signals-core";
import "@getaster/elements-preview";
import { createFolderPicker } from "./folder-picker.js";
import { createMockService } from "@getaster/mock";

const byId = id => document.getElementById(id);
const toggle = (id, label, checked, change) => {
  const check = byId(id);
  Object.assign(check, { label, labelled: true, labelPosition: "end", checked });
  check.addEventListener("change", e => change(e.target.checked));
};
Object.assign(byId("validate"), { label: "Validate project" });
Object.assign(byId("narrow"), { label: "Use narrow container" });
Object.assign(byId("show-error"), { label: "Reveal a validation error" });
Object.assign(byId("reorder"), { label: "Reverse cards" });
Object.assign(byId("view-all"), { label: "View all" });
const folderPicker = createFolderPicker(byId("folder-picker"));
window.folderPickerDemo = folderPicker;
addEventListener("pagehide", () => folderPicker.dispose());
const exact = byId("exact"), quantity = byId("quantity");
Object.assign(exact, { label: "Unit price", labelled: true, value: "9007199254740993.25", step: "0.05", stepButtons: true, prefixText: "£", min: "0" });
Object.assign(quantity, { label: "Quantity", labelled: true, numericType: "integer", value: "2", min: "0", max: "9", stepButtons: true, suffixText: "devices" });
effect(() => { byId("exact-output").textContent = `Canonical value: ${exact.value ?? "empty"}`; byId("quantity-output").textContent = `Canonical value: ${quantity.value ?? "empty"}`; });
let options = [
  { id: "replies", label: "Someone replies to me", hint: "Sent straight away.", on: true },
  { id: "changes", label: "A project I follow changes its dates or its budget", hint: "One summary each morning.", on: false },
];
const drawOptions = () => render(html`<aster-composite-field .label=${"Email me when"} .help=${"Applies to every project you follow."}
  .error=${options.some(o => o.on) ? "" : "Choose at least one, or turn off email in your account."}
  .content=${html`${options.map(o => html`<aster-check .label=${o.label} .hint=${o.hint} .labelled=${true} .labelPosition=${"end"} .checked=${o.on}
    @change=${e => { options = options.map(x => x.id === o.id ? { ...x, on: e.target.checked } : x); drawOptions(); }}></aster-check>`)}`}></aster-composite-field>`, byId("options"));
drawOptions();
render(html`<aster-composite-field .label=${"Dimensions"} .help=${"An application-owned structured value; no implicit serialization."}
  .value=${{ width: "20", height: "10" }} .renderValue=${({ value, commit, readOnly }) => html`
    <aster-number-field .label=${"Width"} .labelled=${true} .value=${value.width} .readOnly=${readOnly} .suffixText=${"cm"}
      @value-change=${e => commit({ ...value, width: e.detail.value })}></aster-number-field>
    <aster-number-field .label=${"Height"} .labelled=${true} .value=${value.height} .readOnly=${readOnly} .suffixText=${"cm"}
      @value-change=${e => commit({ ...value, height: e.detail.value })}></aster-number-field>`}></aster-composite-field>`, byId("structured"));

const split = byId("layout-split");
Object.assign(split, { size: 280, min: 160, max: 520, label: "Resize project navigation", collapsible: true,
  start: html`<div class="layout-content"><h3>Project navigation</h3><aster-vertical-layout .gap=${"small"} .content=${html`<a href="#group-heading">Project budget</a><a href="#accordion-heading">Settings</a><a href="#path-heading">Workspace folders</a>`}></aster-vertical-layout></div>`,
  end: html`<aster-split id="level-split" .orientation=${"vertical"} .size=${135} .min=${80} .max=${240} .label=${"Resize project notes"}
    .start=${html`<div class="layout-content"><h3>Project notes</h3><aster-field .label=${"Working note"} .labelled=${true} .multiline=${true} .placeholder=${"This note survives resizing and collapse"}></aster-field></div>`}
    .end=${html`<div class="layout-content"><aster-horizontal-layout .gap=${"large"} .content=${html`<div><strong>Budget review</strong><p>Friday, 10:00</p></div><div><strong>Owner</strong><p>Alex Morgan</p></div>`}></aster-horizontal-layout></div>`}></aster-split>` });
Object.assign(byId("switcher-split"), { narrow: "single", size: 200, min: 140, max: 320, label: "Resize the message list",
  chrome: { switcher: "tabs" }, labels: { start: "Messages", end: "Reading" },
  start: html`<div class="layout-content"><h3>Messages</h3><p>Budget review, Friday</p></div>`,
  end: html`<div class="layout-content"><h3>Budget review</h3><aster-field .label=${"Reply"} .labelled=${true} .multiline=${true} .placeholder=${"A draft stays here while you switch panes"}></aster-field></div>` });
const inspector = byId("inspector-split");
Object.assign(inspector, { pane: "end", size: 260, min: 200, max: 420, label: "Resize the inspector", collapsible: true,
  chrome: { collapse: "bar" }, labels: { collapse: "Hide the inspector", restore: "Show the inspector" },
  start: html`<div class="layout-content"><h3>Weekly throughput</h3><p>The work area takes whatever the inspector leaves.</p></div>`,
  end: html`<div class="layout-content"><h3>Inspector</h3><aster-field .label=${"Series label"} .labelled=${true} .value=${"Throughput"}></aster-field></div>` });
toggle("responsive", "Stack in narrow containers", true, checked => { split.responsive = checked; });
byId("narrow").onclick = () => { const narrow = !split.classList.contains("narrow"); split.classList.toggle("narrow", narrow); byId("narrow").label = narrow ? "Use full container" : "Use narrow container"; };

const accordion = byId("settings");
let lazyCalls = 0;
accordion.items = [
  { id: "general", heading: "General", body: html`<aster-field .label=${"Workspace name"} .labelled=${true} .value=${"Design operations"}></aster-field>` },
  { id: "notes", heading: "Notes", summary: html`<span>Created when first opened</span>`, create: () => { lazyCalls++; return html`<aster-field .label=${"Private note"} .labelled=${true} .multiline=${true}></aster-field>`; } },
  { id: "limits", heading: "Limits", body: html`<aster-number-field id="limit" .label=${"Storage limit"} .labelled=${true} .value=${"10"} .min=${"0"} .max=${"100"} .suffixText=${"GB"}></aster-number-field>` },
  { id: "managed", heading: "Managed by administrator", disabled: true, body: html`<p>Contact your administrator.</p>` },
];
toggle("multiple", "Allow multiple open sections", false, checked => { accordion.multiple = checked; });
byId("show-error").onclick = () => { byId("limit").value = "-1"; };
const path = byId("path");
const hierarchy = byId("hierarchy");
const locations = [
  { id: "workspace", title: "Workspace", summary: "Teams and shared projects" },
  { id: "engineering", parent: "workspace", title: "Engineering" },
  { id: "platform", parent: "engineering", title: "Platform" },
  { id: "projects", parent: "platform", title: "Projects" },
  { id: "aster", parent: "projects", title: "Aster", summary: "Project folders" },
  { id: "design", parent: "aster", title: "Design", summary: "Layouts and interaction notes", editable: true },
  { id: "research", parent: "aster", title: "Research", summary: "Saved studies and references", editable: true },
  { id: "design-details", parent: "design", title: "Folder details" },
  { id: "research-details", parent: "research", title: "Folder details" },
];
const locationsById = new Map(locations.map(location => [location.id, location]));
const folderNotes = new Map();

function locationContent(location) {
  if (location.editable) return html`<aster-field .label=${`${location.title} note`} .labelled=${true} .multiline=${true}
      .value=${folderNotes.get(location.id) ?? ""} @input=${e => folderNotes.set(location.id, e.target.value)}></aster-field>
    <aster-button class="hierarchy-action" .label=${"Open folder details"} @click=${e => showLocation(`${location.id}-details`, e.currentTarget)}></aster-button>`;
  if (location.id.endsWith("-details")) return html`<p>Shared with the project team.</p>`;
  const children = locations.filter(child => child.parent === location.id);
  return html`<aster-vertical-layout .content=${html`${children.map(child => html`<aster-button class="hierarchy-action" .label=${`${child.title} →`}
    @click=${e => showLocation(child.id, e.currentTarget)}></aster-button>`)}`}></aster-vertical-layout>`;
}

// Breadcrumbs, child navigation and Back all change the same application-owned path.
function showLocation(id, opener) {
  const trail = [];
  for (let location = locationsById.get(id); location; location = locationsById.get(location.parent)) trail.unshift(location);
  hierarchy.navigate(trail.map(location => ({ id: location.id, title: location.title, summary: location.summary, content: locationContent(location) })), opener);
  path.items = trail.map(location => ({ id: location.id, label: location.title, activate: () => showLocation(location.id) }));
}
showLocation("aster");
hierarchy.addEventListener("back", e => showLocation(e.detail.id));

const rail = byId("rail");
rail.label = "Related projects";
rail.slides = ["Spring launch", "Brand refresh", "Billing update"].map((label, i) => ({ id: String(i), label, view: html`<article class="demo-box rail-card"><h3>${label}</h3><p>${["Campaign assets and launch checklist", "Updated identity and shared templates", "Invoices, exports and reconciliation"][i]}</p><aster-field .label=${`Note for ${label}`} .labelled=${true} .placeholder=${"Keep a note on this card"}></aster-field></article>` }));
byId("reorder").onclick = () => rail.slides = [...rail.slides].reverse();
toggle("rtl", "Right-to-left rail", false, checked => { rail.dir = checked ? "rtl" : "ltr"; rail.show(0); });
byId("view-all").onclick = () => { const all = byId("all-cards"); all.hidden = !all.hidden; byId("view-all").label = all.hidden ? "View all" : "Hide list"; render(html`<ul>${rail.slides.map(s => html`<li>${s.label}</li>`)}</ul>`, all); };

let model, ctx, collection, filters, betweenCollection;
try {
  const json = async name => { const response = await fetch(`../lib/demo/${name}.json`); if (!response.ok) throw new Error(`Could not load ${name}`); return response.json(); };
  const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  ctx = await DataContext.connect(mock.transport);
  collection = ctx.collection({ set: "Projects", sort: [{ field: "id" }] }, { pageSize: 1 });
  await collection.ensure(0, 1);
  model = new EditModel(ctx, "Projects", collection.keys.peek()[0]);
  byId("group").replaceChildren();
  render(html`<aster-field .model=${model} .field=${"name"} .labelled=${true}></aster-field>
    <aster-composite-field id="budget-group" .model=${model} .fields=${["budget", "spent"]} .label=${"Project finances"} .help=${"Amounts in GBP. Both values belong to the same project edit."}
      .content=${html`<aster-number-field .model=${model} .field=${"budget"} .labelled=${true} .prefixText=${"£"} .stepButtons=${true}></aster-number-field><aster-number-field .model=${model} .field=${"spent"} .labelled=${true} .prefixText=${"£"} .stepButtons=${true}></aster-number-field>`}></aster-composite-field>`, byId("group"));
  render(html`<aster-slider .model=${model} .field=${"budget"} .labelled=${true} .label=${"Project budget"} .min=${0} .max=${500000} .step=${5000}
      .format=${{ style: "currency", compact: true }} .chrome=${{ input: true }}></aster-slider>
    <aster-meter .model=${model} .field=${"spent"} .maxField=${"budget"} .label=${"Spent"} .optimum=${0} .low=${"60%"} .high=${"90%"}
      .format=${{ style: "currency" }} .chrome=${{ value: "ratio" }}></aster-meter>`, byId("limits"));
  filters = new SharedFilters(ctx.schema);
  betweenCollection = ctx.collection(filters.query({ set: "Projects", sort: [{ field: "id" }] }), { pageSize: 500 });
  await betweenCollection.ensure(0, 1);
  effect(() => { byId("between-count").textContent = `${betweenCollection.count.value ?? "…"} projects`; });
  byId("between-chips").filters = filters;
  render(html`<aster-slider .labelled=${true} .label=${"Budget range"} .range=${true} .values=${[0, 500000]} .min=${0} .max=${500000} .step=${10000} .minGap=${10000}
    .ticks=${100000} .format=${{ style: "currency", compact: true }} .chrome=${{ tickLabels: true }}
    .filter=${{ filters, by: "budget", field: "budget", set: "Projects", label: "Budget" }}></aster-slider>`, byId("between"));
  effect(() => { byId("group-output").textContent = model.dirty.value ? "Unsaved changes in this project" : "Project matches its saved values"; });
  toggle("lock-group", "Disable group", false, checked => { byId("budget-group").disabled = checked; });
  byId("validate").onclick = () => { const valid = model.validate(); byId("group-output").textContent = valid ? "Project values are valid" : "Review the highlighted fields"; if (!valid) byId("budget-group").focus(); };
} catch (error) { byId("group").textContent = error.message; byId("group").setAttribute("role", "alert"); }
window.foundationsDemo = { exact, quantity, split, inspector, accordion, hierarchy, rail, get model() { return model; }, get lazyCalls() { return lazyCalls; } };
addEventListener("pagehide", () => { model?.dispose(); if (collection) ctx.release(collection); if (betweenCollection) ctx.release(betweenCollection); });
