// Shared navigation for the independent examples; no vendor code is loaded here.
import { followMotion, followScheme } from "@getaster/elements";
import { standaloneExamples } from "../../app/catalogue.ts";

for (const [id, label, values] of [["theme", "Theme", ["lamplight", "harbour"]], ["scheme", "Scheme", ["light", "dark"]]]) {
  const choice = document.querySelector(`#${id}`);
  choice.label = label;
  choice.options = values.map(value => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
  choice.value = values[0];
}
const params = new URLSearchParams(location.search);
const themes = ["lamplight", "harbour"];
const schemes = ["light", "dark"];
const theme = params.get("theme");
const scheme = params.get("scheme");
if (themes.includes(theme)) {
  document.querySelector("#theme").value = theme;
  document.querySelector("#identity").href = `../lib/themes/${theme}.css`;
  document.documentElement.dataset.identity = theme;
}
if (schemes.includes(scheme)) {
  document.querySelector("#scheme").value = scheme;
  document.documentElement.dataset.scheme = scheme;
  document.documentElement.style.colorScheme = scheme;
}
const nav = document.createElement("nav");
nav.className = "showcase-nav";
nav.setAttribute("aria-label", "Component examples");

const back = document.createElement("a");
back.textContent = "← Component showcase";
const defaultApp = new URL(document.querySelector('meta[name="aster-site-layout"]') ? "../showcase/" : "../", document.baseURI);
let requestedApp = defaultApp;
try { requestedApp = new URL(params.get("app") ?? defaultApp.href, location.href); } catch { /* Malformed return URLs use the showcase root. */ }
const app = requestedApp.origin === location.origin ? requestedApp : defaultApp;
app.hash = "showcase";
back.href = app.href;
nav.append(back);
const links = document.createElement("div");
links.className = "showcase-nav-links";
nav.append(links);
for (const [file, label] of standaloneExamples) {
  const link = document.createElement("a");
  link.textContent = label;
  link.href = file;
  if (location.pathname.endsWith(`/${file}`)) link.setAttribute("aria-current", "page");
  links.append(link);
}
function updateLinks() {
  for (const link of nav.querySelectorAll("a")) {
    const url = new URL(link.href);
    if (link !== back) {
      url.searchParams.set("theme", document.querySelector("#theme").value);
      if (schemes.includes(scheme)) url.searchParams.set("scheme", document.querySelector("#scheme").value);
      url.searchParams.set("showcase", "1");
      url.searchParams.set("app", app.pathname);
    } else {
      url.searchParams.set("identity", document.querySelector("#theme").value);
      if (schemes.includes(scheme)) url.searchParams.set("scheme", document.querySelector("#scheme").value);
    }
    link.href = url.href;
  }
}
function applyAppearance() {
  const theme = document.querySelector("#theme").value;
  const scheme = document.querySelector("#scheme").value;
  const stylesheet = document.querySelector("#identity");
  const href = new URL(`../lib/themes/${theme}.css`, document.baseURI).href;
  if (stylesheet.href !== href) stylesheet.href = href;
  document.documentElement.dataset.identity = theme;
  document.documentElement.dataset.scheme = scheme;
  document.documentElement.style.colorScheme = scheme;
  updateLinks();
}
const embedded = params.get("embedded") === "1" && parent !== window;
const picker = document.querySelector("#scheme");
document.querySelector("#theme").addEventListener("change", applyAppearance);
if (embedded) {
  picker.addEventListener("change", applyAppearance);
  applyAppearance();
} else {
  const appearance = followScheme({
    storageKey: "aster-ui-scheme",
    preview: schemes.includes(scheme) ? scheme : undefined,
    onChange(value) {
      picker.value = value;
      applyAppearance();
    },
  });
  picker.addEventListener("change", () => appearance.choose(picker.value));
}
// The tab's motion choice: embedded examples follow it; standalone ones offer it beside the scheme.
const motion = followMotion({ storageKey: "aster-ui-motion" });
const schemeGroup = document.querySelector("#scheme")?.closest(".showcase-appearance");
if (!embedded && schemeGroup) {
  const reduce = document.createElement("aster-check");
  reduce.className = "showcase-motion";
  reduce.label = "Reduce motion";
  reduce.labelled = true;
  reduce.labelPosition = "end";
  reduce.checked = motion.choice === "off";
  reduce.addEventListener("change", () => motion.choose(reduce.checked ? "off" : "system"));
  schemeGroup.after(reduce);
}
if (!embedded) {
  document.querySelector("main").prepend(nav);
  // Keep the current example fully in view as the strip's content changes size, such as a density or font change.
  const reveal = () => {
    const current = links.querySelector("[aria-current]");
    if (!current || links.scrollWidth <= links.clientWidth) return;
    const item = current.getBoundingClientRect();
    const viewport = links.getBoundingClientRect();
    links.scrollBy({ left: Math.min(0, item.left - viewport.left) + Math.max(0, item.right - viewport.right), behavior: "instant" });
  };
  requestAnimationFrame(reveal);
  new ResizeObserver(reveal).observe(links.lastElementChild ?? links);
  const demo = location.pathname.split("/").pop().replace(".html", "");
  for (const link of document.querySelectorAll("main a[href]")) {
    if (link.hasAttribute("download")) continue;
    const target = new URL(link.href);
    if (target.origin !== location.origin) continue;
    if (["composition", "mail"].includes(demo) && /\.(?:js|yaml|css)$/.test(target.pathname)) {
      const viewer = new URL(`../examples/${demo}.html`, location.href);
      viewer.searchParams.set("source", target.pathname.split("/").pop());
      viewer.searchParams.set("theme", document.querySelector("#theme").value);
      if (schemes.includes(scheme)) viewer.searchParams.set("scheme", document.querySelector("#scheme").value);
      viewer.hash = "application-source";
      link.href = viewer.href;
    } else if (!/\/(?:guide|reference)\//.test(target.pathname)) continue;
    link.target = "_blank";
    link.rel = "noopener";
    link.setAttribute("aria-label", `${link.textContent.trim()} (opens in a new tab)`);
  }
}
else {
  const demo = location.pathname.split("/").pop().replace(".html", "");
  document.documentElement.dataset.embedded = "";
  document.documentElement.dataset.demo = demo;
  document.querySelector("main").setAttribute("aria-label", document.title);
  const state = () => parent.postMessage({ type: "aster-demo-state", state: { theme: document.querySelector("#theme").value, scheme: document.querySelector("#scheme").value } }, location.origin);
  const height = () => parent.postMessage({ type: "aster-demo-height", height: Math.ceil(document.body.getBoundingClientRect().height) }, location.origin);
  new ResizeObserver(height).observe(document.body);
  for (const id of ["theme", "scheme"]) document.querySelector(`#${id}`).addEventListener("change", state);
  addEventListener("message", event => {
    if (event.origin !== location.origin || event.source !== parent) return;
    if (event.data?.type === "aster-example-appearance" && schemes.includes(event.data.scheme)) {
      document.querySelector("#scheme").value = event.data.scheme;
      if (themes.includes(event.data.theme)) document.querySelector("#theme").value = event.data.theme;
      applyAppearance(); state();
    }
    if (event.data?.type === "aster-demo-request") { state(); height(); }
  });
  state(); height();
}
