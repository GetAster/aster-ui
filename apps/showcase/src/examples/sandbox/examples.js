// The playground's examples: plain JavaScript modules, run as written.
// Each starts the mock (aster-odata in WebAssembly) with the demo's data.

const setup = `import { DataContext, PageScope, PickerOptions, EditModel, editPublication, effect, html, keyText, render, provideScope, styles } from "../lib/aster-ui.js";
import { createMockService } from "../lib/aster-ui-mock.js";

// The demo's OData service, in this page.
const json = (f) => fetch(\`../lib/demo/\${f}\`).then((r) => r.json());
const mock = await createMockService({
  metadata: await json("metadata.json"),
  data: await json("data.json"),
  wasm: new URL("../lib/odata_mock.wasm", document.baseURI),
});
const ctx = await DataContext.connect(mock.transport);
const out = document.querySelector("#out");
`;

export const EXAMPLES = [
  {
    name: "A grid, a form and a picker on the same data",
    about: "Choose a project in the grid; the form edits it. Save, and the grid shows the change at once: both read the same records.",
    code: `${setup}
// The grid publishes its selection to the page scope; the form follows it.
const scope = new PageScope();
provideScope(out, scope);
const people = new PickerOptions(ctx, { set: "People" });
let edit;

function view() {
  const list = html\`
    <aster-grid .ctx=\${ctx} .set=\${"Projects"} .label=\${"Projects"} .publish=\${"projects"}
      .selectionColumn=\${true}
      .lookups=\${{ leadId: { set: "People", display: "name" } }}
      .view=\${{ columns: [{ field: "name" }, { field: "leadId" }, { field: "state" }, { field: "health" }], sort: [{ field: "name" }], filters: {}, frozen: 1 }}
      \${styles({ height: "100%" })}></aster-grid>\`;
  const detail = edit
    ? html\`<aster-form .model=\${edit} .sections=\${[{ title: "Project", columns: 2, items: [{ field: "name", span: 2 }, { field: "leadId", options: people }, "state"] }]}></aster-form>
        <aster-button .label=\${"Save"} .variant=\${"primary"} @click=\${() => edit.save()}></aster-button>\`
    : html\`<p>Choose a project.</p>\`;
  render(html\`
    <aster-split .orientation=\${"vertical"} .label=\${"Resize the project list"}
      .size=\${260} .min=\${150} .max=\${400} .persist=\${"playground-project-list"}
      .start=\${list} .end=\${html\`<div \${styles({ padding: "12px" })}>\${detail}</div>\`}
      \${styles({ height: "540px" })}></aster-split>
  \`, out);
}

effect(() => {
  const key = scope.value("projects.key").value;
  edit?.dispose();
  edit = key === undefined ? undefined : new EditModel(ctx, "Projects", key);
  view();
});
`,
  },
  {
    name: "Page rules",
    about: "Days behind shows, and is required, only while Status is Behind. The rule is data the form reads, not code in it.",
    code: `${setup}
const scope = new PageScope();
provideScope(out, scope);
// An edit model works on a loaded record.
await ctx.reload("Projects", keyText([2]));
const edit = new EditModel(ctx, "Projects", keyText([2]));
scope.publish("project", editPublication(edit));
const behind = { op: "eq", field: "project.values.health", value: "behind" };
edit.applyRules(scope, "project", { behindDays: { visible: behind, required: behind, clearWhenHidden: true } });

effect(() => render(html\`
  <aster-form .model=\${edit} .sections=\${[{ title: "Schedule", columns: 2, items: ["health", "behindDays"] }]}></aster-form>
  <p>Valid: \${edit.valid.value ? "yes" : "no"}</p>
\`, out));
`,
  },
  {
    name: "Pickers: descriptions, columns and chips",
    about: "Choose an assignee with an email description, reviewers with chips, or a project with a local timestamp and a formatted budget.",
    code: `${setup}
const people = new PickerOptions(ctx, {
  set: "People", columns: ["email"],
  presentation: {
    display: ({ value }) => html\`<span class="aster-status" data-tone="accent">\${value}</span>\`,
  },
});
const assignees = new PickerOptions(ctx, { set: "People", description: "email" });
const projects = new PickerOptions(ctx, {
  set: "Projects", display: "name", columns: ["updatedAt", "budget"],
  widths: { updatedAt: "minmax(11rem, 1fr)" },
  fieldPresentation: {
    fields: { budget: { format: { kind: "number", style: "currency", currency: "GBP" } } },
  },
});
await ctx.reload("Tasks", keyText([1]));
const task = new EditModel(ctx, "Tasks", keyText([1]));
let chosen = [];

effect(() => render(html\`
  <aster-form .model=\${task} .sections=\${[{ items: [{ field: "assigneeId", options: assignees }] }]}></aster-form>
  <aster-picker .options=\${people} .multiple=\${true} .values=\${chosen} .label=\${"Reviewers"} .labelled=\${true}
    @change=\${(e) => { chosen = e.detail; document.querySelector("#chosen").textContent = chosen.join(", ") || "none"; }}></aster-picker>
  <aster-picker .model=\${task} .field=\${"projectId"} .options=\${projects} .label=\${"Project"} .labelled=\${true}></aster-picker>
  <p>Reviewer ids: <span id="chosen">none</span></p>
  <p>Assignee pending: \${task.dirty.value ? "yes" : "no"}</p>
\`, out));
`,
  },
  {
    name: "Text fields with suggestions",
    about: "Choose a suggestion or type another value. The second field searches project names and keeps the text you enter.",
    code: `${setup}
const versions = ["1.17.0", "1.16.1", "1.16.0"];
const projects = new PickerOptions(ctx, {
  set: "Projects", display: "name", pageSize: 10,
});

render(html\`
  <aster-field .label=\${"Version"} .labelled=\${true} .suggestions=\${versions}></aster-field>
  <aster-field .label=\${"Project name"} .labelled=\${true} .suggestions=\${projects}></aster-field>
\`, out);
`,
  },
];
