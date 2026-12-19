import "@getaster/elements";
import { DataContext, Selection } from "@getaster/data";
import { createMockService } from "@getaster/mock";
import { effect, signal } from "@preact/signals-core";
import { html } from "lit-html";

if (new URLSearchParams(location.search).get("embedded") === "1") document.body.classList.add("embedded");
const $ = id => document.getElementById(id);

const metadata = { $Version: "4.01", $EntityContainer: "Tickets.Container",
  Tickets: {
    Ticket: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, subject: { $Nullable: false } },
    Container: { $Kind: "EntityContainer", Tickets: { $Collection: true, $Type: "Tickets.Ticket" } },
  },
};
const subjects = ["Printer offline", "Password reset", "VPN drops hourly", "New laptop request", "Shared drive full"];
const mock = await createMockService({ metadata, data: { Tickets: subjects.map((subject, id) => ({ id: id + 1, subject })) }, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
const ctx = await DataContext.connect(mock.transport);
const tickets = ctx.collection({ set: "Tickets" }, { pageSize: 20 });
await tickets.loadAll();
const list = $("list");
list.label = "Tickets";
list.selection = new Selection(ctx.store, tickets);
// Rows hold text only. The actions for the chosen ticket sit outside the list, in the tab order after it.
list.renderRow = ticket => html`<span class="row-text">${ticket.subject}</span>`;
list.addEventListener("row-open", event => { $("opened").textContent = `Opened ${list.selection.selected.peek()?.subject ?? event.detail.key}`; });

const flagged = signal(new Set());
const showing = signal(false);
const details = $("details-button"), flag = $("flag-button"), panel = $("detail");
details.label = "Details";
flag.label = "Flag";
// Both actions are focusable but explain themselves until a ticket is chosen, and then act on it.
effect(() => {
  const ticket = list.selection.selected.value;
  details.reason = flag.reason = ticket ? undefined : "Choose a ticket first.";
  panel.hidden = !showing.value || !ticket;
  if (ticket) panel.textContent = `${ticket.subject}: ticket ${ticket.id}, ${flagged.value.has(ticket.id) ? "flagged" : "not flagged"}.`;
});
details.addEventListener("click", () => { showing.value = true; });
flag.addEventListener("click", () => {
  const ticket = list.selection.selected.peek();
  if (!ticket) return;
  flagged.value = new Set(flagged.value).add(ticket.id);
  $("opened").textContent = `Flagged ${ticket.subject}`;
});

const mode = $("mode");
Object.assign(mode, { label: "Open a row with", labelled: true, value: "double-click", options: [
  { value: "double-click", label: "A double-click" },
  { value: "click", label: "A click" },
] });
mode.addEventListener("change", () => { list.activation = mode.value; });
