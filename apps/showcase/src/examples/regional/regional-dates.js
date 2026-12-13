import { DataContext, EditModel, PageScope, keyText } from "@getaster/data";
import { absoluteTime, createRegionalFormats, localPreferences, provideScope } from "@getaster/elements";
import { computed, effect, signal } from "@preact/signals-core";
import { html, render } from "lit-html";
import { createMockService } from "@getaster/mock";

const REGIONS = [
  { value: "browser", label: "Browser" },
  { value: "en-GB", label: "English (United Kingdom)" },
  { value: "en-US", label: "English (United States)" },
  { value: "de-DE", label: "Deutsch (Deutschland)" },
  { value: "ja-JP", label: "日本語 (日本)" },
];
const ZONES = [
  { value: "browser", label: "Browser" },
  { value: "UTC", label: "UTC" },
  { value: "America/Los_Angeles", label: "Los Angeles" },
  { value: "America/New_York", label: "New York" },
  { value: "Pacific/Kiritimati", label: "Kiritimati" },
];

// Views stay the same objects across renders so the grids keep their state.
const ENTITLEMENT_VIEW = { columns: [{ field: "product", width: 130 }, { field: "starts_on", width: 140 }, { field: "last_day", width: 140 }, { field: "price", width: 150 }], sort: [], filters: {}, frozen: 0 };
const REQUEST_VIEW = { columns: [{ field: "subject", width: 150 }, { field: "opened", width: 260 }], sort: [], filters: {}, frozen: 0 };
const READ_ONLY = [{ title: "Workspaces", items: ["product", "starts_on", "last_day", "price"] }];
const PRICES = { columns: { price: { format: { kind: "number", style: "currency" } } } };
const EDITABLE = [{ title: "Support", items: ["starts_on", "last_day"] }];

const out = document.querySelector("#out");
try {
  const metadata = { $Version: "4.01", $EntityContainer: "Example.Container", Example: {
    Entitlement: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, product: { "@Core.Description": "Product" },
      starts_on: { $Type: "Edm.Date", "@Core.Description": "Starts on" }, last_day: { $Type: "Edm.Date", "@Core.Description": "Last day" },
      price: { $Type: "Edm.Decimal", $Precision: 12, $Scale: 2, "@Org.OData.Measures.V1.ISOCurrency": "EUR", "@Core.Description": "Annual price" } },
    Request: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, subject: { "@Core.Description": "Subject" },
      opened: { $Type: "Edm.DateTimeOffset", "@Core.Description": "Opened" } },
    Container: { $Kind: "EntityContainer", Entitlements: { $Collection: true, $Type: "Example.Entitlement" }, Requests: { $Collection: true, $Type: "Example.Request" } },
  } };
  const mock = await createMockService({ metadata, data: {
    Entitlements: [
      { id: 1, product: "Workspaces", starts_on: "2026-12-07", last_day: "2027-12-06", price: "12480.00" },
      { id: 2, product: "Support", starts_on: "2026-01-01", last_day: "2026-12-31", price: "-150.50" },
    ],
    Requests: [
      { id: 1, subject: "Cannot sign in", opened: "2026-12-07T02:09:00Z" },
      { id: 2, subject: "Clock change", opened: "2026-03-08T07:00:00Z" },
    ],
  }, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
  const ctx = await DataContext.connect(mock.transport);

  // One controller per signed-in account; the scope follows whichever is active.
  const settings = createRegionalFormats({ preference: { store: localPreferences(), key: "aster-example-regional:demo" } });
  const active = signal(settings);
  const regional = computed(() => active.value.resolved.value);
  const root = document.createElement("div");
  provideScope(root, new PageScope(undefined, { regional }));

  const entitlements = ctx.collection({ set: "Entitlements" });
  const requests = ctx.collection({ set: "Requests" });
  await Promise.all([entitlements.ensure(0, 2), requests.ensure(0, 2)]);
  const entitlement = new EditModel(ctx, "Entitlements", keyText([1]));
  const editable = new EditModel(ctx, "Entitlements", keyText([2]));
  const choose = (setting) => (event) => {
    const value = event.detail;
    const { [setting]: _old, ...rest } = settings.overrides.value;
    settings.setOverrides(value === undefined ? rest : { ...rest, [setting]: value });
  };
  const updated = "2026-12-07T02:09:00Z";
  const signedIn = "2026-12-06T21:30:00Z";

  out.replaceChildren(root);
  const stop = effect(() => {
    const own = settings.overrides.value;
    const formats = regional.value;
    render(html`<div class="bar">
        <div class="showcase-appearance"><span>Region</span><aster-choice .label=${"Region"} .options=${REGIONS} .value=${own.locale} .placeholder=${"App default"} .clearable=${true} @change=${choose("locale")}></aster-choice></div>
        <div class="showcase-appearance"><span>Time zone</span><aster-choice .label=${"Time zone"} .options=${ZONES} .value=${own.timeZone} .placeholder=${"App default"} .clearable=${true} @change=${choose("timeZone")}></aster-choice></div>
        <span class="quiet-text" role="status">Showing ${formats.locale}, ${formats.timeZone}</span>
      </div>
      <div class="regional-grids">
        <section><h2>Entitlements</h2>
          <aster-grid .ctx=${ctx} .collection=${entitlements} .label=${"Entitlements"} .view=${ENTITLEMENT_VIEW} .presentation=${PRICES}></aster-grid></section>
        <section><h2>Support requests</h2>
          <aster-grid .ctx=${ctx} .collection=${requests} .label=${"Support requests"} .view=${REQUEST_VIEW}></aster-grid></section>
      </div>
      <div class="regional-panes">
        <section><h2>Entitlement</h2>
          <aster-form .model=${entitlement} .readOnly=${true} .sections=${READ_ONLY}></aster-form></section>
        <section><h2>Editable entitlement</h2>
          <aster-form .model=${editable} .sections=${EDITABLE}></aster-form></section>
        <section><h2>Your account</h2>
          <dl class="regional-host">
            <dt>Article last updated</dt><dd data-host="updated">${absoluteTime(updated, undefined, { formats })}</dd>
            <dt>Last signed in</dt><dd data-host="signed-in">${absoluteTime(signedIn, undefined, { formats })}</dd>
            <dt>Signed in on</dt><dd data-host="signed-in-day">${absoluteTime(signedIn, undefined, { formats, dateOnly: true })}</dd>
          </dl></section>
      </div>`, root);
  });
  window.addEventListener("pagehide", () => { stop(); entitlement.dispose(); editable.dispose(); ctx.release(entitlements); ctx.release(requests); }, { once: true });
} catch (error) {
  out.setAttribute("role", "alert");
  out.textContent = `Could not load the example: ${error instanceof Error ? error.message : String(error)}`;
}
