import { actionIcons } from "@getaster/elements";
import { html, render } from "lit-html";

if (new URLSearchParams(location.search).get("embedded") === "1") document.body.classList.add("embedded");

// The pair: two toggle buttons, one pressed; each names its view in its tooltip and accessible name.
const views = { table: document.querySelector("#table-view"), tiles: document.querySelector("#tiles-view") };
const show = (view) => {
  for (const [name, button] of Object.entries(views)) button.pressed = name === view;
  document.querySelector("#view-status").textContent = `Showing ${view}`;
};
for (const [name, button] of Object.entries(views)) {
  button.icon = actionIcons[name];
  button.label = name === "table" ? "Table" : "Tiles";
  button.labelled = false;
  button.addEventListener("click", () => show(name));
}
show("tiles");

render(Object.keys(actionIcons).map((name) => html`<li>
  <aster-button .icon=${actionIcons[name]} .label=${name} .labelled=${false}></aster-button><code>${name}</code>
</li>`), document.querySelector("#icons"));
