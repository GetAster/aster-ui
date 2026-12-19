import { followScheme } from "@getaster/elements";
import { DataContext } from "@getaster/data";
import { html, render } from "lit-html";
import { createMockService } from "@getaster/mock";

if (window === window.top) followScheme();

const metadata = {
  $Version: "4.01", $EntityContainer: "Fleet.Container",
  $Reference: {
    "https://aster.dev/vocabularies/Aster.Data.V1.json": { $Include: [{ $Namespace: "Aster.Data.V1", $Alias: "AsterData" }] },
  },
  Fleet: {
    Device: { $Kind: "EntityType", $Key: ["id"], "@AsterData.TitleField": "name",
      id: { $Type: "Edm.Int32" }, name: {}, platform: {}, online: { $Type: "Edm.Boolean" }, lastSeen: {} },
    Container: { $Kind: "EntityContainer", Devices: { $Collection: true, $Type: "Fleet.Device" } },
  },
};
const platforms = ["macOS", "Linux", "Windows"];
const seen = ["Just now", "5 minutes ago", "2 hours ago", "Yesterday"];
const data = {
  Devices: Array.from({ length: 30 }, (_, i) => ({
    id: i + 1, name: `${["Work", "Studio", "Travel", "Home", "Lab"][i % 5]} ${["laptop", "desktop", "workstation"][i % 3]} ${i + 1}`,
    platform: platforms[i % 3], online: i % 4 !== 1, lastSeen: seen[i % 4],
  })),
};

const $ = (selector) => document.querySelector(selector);
const params = new URLSearchParams(location.search);

// Example only: compare the shells in one page. An application chooses its
// shell with the media query in the stylesheet, not a setting.
const shell = $("#shell");
shell.label = "Shell";
shell.options = [{ value: "auto", label: "Automatic" }, { value: "plain", label: "Plain" }, { value: "window", label: "Window" }];
shell.value = ["plain", "window"].includes(params.get("shell")) ? params.get("shell") : "auto";
const applyShell = (value) => {
  if (value === "auto") delete document.documentElement.dataset.shell;
  else document.documentElement.dataset.shell = value;
  const url = new URL(location.href);
  if (value === "auto") url.searchParams.delete("shell"); else url.searchParams.set("shell", value);
  history.replaceState(null, "", url);
};
applyShell(shell.value);
shell.addEventListener("change", (e) => applyShell(e.detail));

$("#account").label = "Account";
$("#account").addEventListener("click", () => toaster.show("Signed in as Sam Taylor"));
const toaster = document.createElement("aster-toaster");
document.body.append(toaster);

// A phone's navigation: the Sidebar stays navigation content; the dialog supplies the scrim, focus and swipe.
const destinations = [
  { id: "devices", label: "My devices", icon: "▤" },
  { id: "alerts", label: "Alerts", badge: "3", icon: "!" },
  { id: "groups", label: "Groups", icon: "◫" },
  { id: "settings", label: "Settings", icon: "⚙" },
];
const navSheet = $("#nav-sheet");
navSheet.presentation = "sheet";
navSheet.edge = "left";
navSheet.title = "Fleet";
navSheet.showCloseButton = true;
navSheet.bodyLayout = "edge-to-edge";
const sidebar = document.createElement("aster-sidebar");
sidebar.label = "Destinations";
sidebar.items = destinations;
sidebar.value = "devices";
sidebar.addEventListener("navigate", (event) => {
  event.preventDefault();
  sidebar.value = event.detail;
  $("#heading").textContent = destinations.find((d) => d.id === event.detail)?.label ?? "";
  navSheet.close();
});
navSheet.content = html`<div class="nav-sheet">${sidebar}</div>`;
$("#menu").label = "Menu";
$("#menu").addEventListener("click", (e) => navSheet.show(e.currentTarget));

const out = $("#out");
try {
  const mock = await createMockService({ metadata, data, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const ctx = await DataContext.connect(mock.transport);
  const devices = ctx.collection({ set: "Devices", orderBy: [{ field: "id" }] });
  await devices.loadAll();

  const view = $("#view");
  view.label = "View";
  view.options = [{ value: "tiles", label: "Tiles" }, { value: "list", label: "List" }];
  view.value = params.get("view") === "list" ? "list" : "tiles";
  const show = (value) => render(value === "list"
    ? html`<aster-grid .ctx=${ctx} .collection=${devices} .label=${"My devices"}
        .presentation=${{ columns: { name: { title: "Device" }, platform: { title: "Platform" }, online: { title: "Online" }, lastSeen: { title: "Last seen" } } }}
        .view=${{
        columns: [{ field: "name" }, { field: "platform" }, { field: "online" }, { field: "lastSeen" }],
        sort: [{ field: "id" }], filters: {}, frozen: 0,
      }}></aster-grid>`
    : html`<aster-tile-grid id="device-tiles" .collection=${devices} .label=${"My devices"}
        .presentTile=${(d) => ({ title: String(d.name), description: `${d.platform}, ${d.online ? "online" : "offline"}, last seen ${d.lastSeen}` })}
        .renderTile=${(d) => html`<div class="device-card"><strong>${d.name}</strong><span>${d.platform}</span><span>${d.online ? "Online" : "Offline"} · ${d.lastSeen}</span></div>`}
      ></aster-tile-grid>`, out);
  out.textContent = "";
  show(view.value);
  view.addEventListener("change", (e) => show(e.detail));
} catch (error) {
  out.setAttribute("role", "alert");
  out.textContent = `The example could not start: ${error.message}`;
}
