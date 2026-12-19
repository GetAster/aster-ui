import "@getaster/elements";
import { DataContext } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { html, render } from "lit-html";

if (new URLSearchParams(location.search).get("embedded") === "1") document.body.classList.add("embedded");

// Wide: two frozen columns. At the medium breakpoint and below one stays frozen;
// at the narrow breakpoint the table stays as rows rather than becoming cards.
const view = {
  columns: [{ field: "name", width: 180 }, { field: "state", width: 110 }, { field: "health", width: 150 }, { field: "budget", width: 130 }, { field: "spent", width: 130 }],
  sort: [{ field: "name" }],
  filters: {},
  frozen: 2,
};
const responsive = { narrow: { layout: "rows", frozen: 1 }, medium: { frozen: 1 } };

try {
  const json = async name => {
    const response = await fetch(`../lib/demo/${name}.json`);
    if (!response.ok) throw new Error(`Could not load ${name}`);
    return response.json();
  };
  const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const ctx = await DataContext.connect(mock.transport);
  render(html`<aster-grid .ctx=${ctx} .set=${"Projects"} .label=${"Projects as cards"} .view=${view}></aster-grid>`, document.querySelector("#cards"));
  render(html`<aster-grid .ctx=${ctx} .set=${"Projects"} .label=${"Projects as rows"} .view=${view} .responsive=${responsive}></aster-grid>`, document.querySelector("#rows"));
} catch (error) {
  document.querySelector("main").append(`The grids could not load: ${error instanceof Error ? error.message : String(error)}.`);
}
