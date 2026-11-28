import "@getaster/elements";
import "@getaster/elements-preview";
import { html } from "lit-html";

const icon = path => html`<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d=${path}/></svg>`;
const button = (label, path) => html`<aster-button .label=${label} .labelled=${false} .icon=${icon(path)}></aster-button>`;

const bar = document.querySelector("#bar");
bar.title = "Invoices";
bar.content = button("Menu", "M2 4h12M2 8h12M2 12h12");
bar.actions = html`${button("Search", "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10Zm4 0 3 3")}${button("Share", "M8 2v9M4.5 5.5 8 2l3.5 3.5M3 10v4h10v-4")}`;

const root = document.documentElement;
const inset = document.querySelector("#inset");
const measured = document.querySelector("#measured");
const report = () => {
  inset.textContent = getComputedStyle(root).getPropertyValue("--aster-inset-top").trim();
  measured.textContent = root.style.getPropertyValue("--aster-measured-title-bar") || "none";
};
new MutationObserver(report).observe(root, { attributes: true, attributeFilter: ["style"] });
report();
