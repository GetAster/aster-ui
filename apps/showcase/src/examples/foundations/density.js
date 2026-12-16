import "@getaster/elements";
import { DataContext } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { html, render } from "lit-html";

const embedded = new URLSearchParams(location.search).get("embedded") === "1";
if (embedded) document.body.classList.add("embedded");

// Visible names; "Light" names comfortable density, so the control is always labelled "Density".
const NAMES = [["dense", "Dense"], ["standard", "Standard"], ["comfortable", "Light"], ["consumer", "Consumer"]];
const sample = document.querySelector("#sample");
const picker = document.querySelector("#density");
picker.label = "Density";
picker.labelled = true;
picker.options = NAMES.map(([value, label]) => ({ value, label }));
const requested = new URLSearchParams(location.search).get("density");
picker.value = NAMES.some(([value]) => value === requested) ? requested : "standard";
const apply = () => { sample.dataset.density = picker.value; };
picker.addEventListener("change", apply);
apply();

render(html`
  <div class="fields">
    <aster-field .label=${"Project"} .labelled=${true} .value=${"Harbour refit"}></aster-field>
    <aster-field .label=${"Owner"} .labelled=${true} .value=${"Mina Okafor"}></aster-field>
  </div>
  <aster-switch .label=${"Notify the team"} .checked=${true}></aster-switch>
  <div class="actions"><aster-button .label=${"Save"}></aster-button><aster-button .label=${"Revert"}></aster-button></div>
`, document.querySelector("#form"));

// The grid draws rows from the bundled mock service, so the page needs no backend.
try {
  const json = async name => {
    const response = await fetch(`../lib/demo/${name}.json`);
    if (!response.ok) throw new Error(`Could not load ${name}`);
    return response.json();
  };
  const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const ctx = await DataContext.connect(mock.transport);
  render(html`<aster-grid .ctx=${ctx} .set=${"Projects"} .label=${"Projects"} .view=${{ columns: [{ field: "name" }, { field: "state" }, { field: "health" }], sort: [{ field: "name" }], filters: {}, frozen: 0 }}></aster-grid>`, document.querySelector("#table"));
} catch (error) {
  document.querySelector("#table").textContent = `The list could not load: ${error instanceof Error ? error.message : String(error)}.`;
}
