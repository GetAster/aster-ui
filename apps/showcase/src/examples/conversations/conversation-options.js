import { ConversationSession } from "@getaster/elements-preview";

// One thread read by a support agent, a second agent and the customer. `selfId` marks the person reading;
// `side` is the application's own answer, per entry, to "which side is this on for the reader?".
const sam = { id: "u-sam", displayName: "Sam Rivera", role: { label: "Support", kind: "agent" } };
const lena = { id: "u-lena", displayName: "Lena Weiss", role: { label: "Support", kind: "agent" } };
const mina = { id: "u-mina", displayName: "Mina Chen", role: { label: "Customer", kind: "customer" } };
const entry = (id, principal, text, extra = {}) => ({ id, order: id, cursor: id, author: principal?.displayName ?? "System", principal, time: "10:30", text, ...extra });
const thread = [
  entry("01", mina, "The invoice export returns an error after I sign in. It started this morning and the same thing happens on my phone, so I do not think it is the browser."),
  entry("02", sam, "Thanks Mina, I can see the 403 in the logs and I am checking the export service now."),
  entry("03", undefined, "Priority raised to High", { kind: "event" }),
  entry("04", lena, "I have restored your export role. Could you try again and attach what you see?"),
  entry("05", mina, "نجح التصدير الآن، شكرًا. The export works now, here is the file.", {
    attachments: [{ reference: "https://example.com/invoices.csv", name: "invoices-2026-12.csv", size: 4096 }] }),
];
const viewers = { agent: sam, agent2: lena, customer: mina };
const pane = document.querySelector("aster-conversation-pane");
const form = document.querySelector(".options-bar");
pane.focusEnabled = true;
// The side follows the viewer's team, which the application knows; the pane never reads it from roles.
const sideFor = (viewer, e) => !e.principal ? "neutral" : (e.principal.role.kind === viewer.role.kind ? "own" : "other");
const choices = {
  viewer: ["Viewer", [["agent", "Support agent (Sam)"], ["agent2", "Support agent (Lena)"], ["customer", "Customer (Mina)"]]],
  sides: ["Sides", [["false", "Off"], ["start", "Own at start"], ["end", "Own at end"]]],
  events: ["System activity", [["entry", "Entry"], ["line", "Line"]]],
  own: ["Own messages", [["false", "Plain"], ["tint", "Tint"], ["end", "End"]]],
  measure: ["Measure", [["", "76ch"], ["none", "Fill"], ["48ch", "48ch"]]],
};
const chosen = {};
for (const [name, [label, options]] of Object.entries(choices)) {
  const choice = form.querySelector(`[data-option=${name}]`);
  chosen[name] = options[0][0];
  Object.assign(choice, { label, labelled: false, options: options.map(([value, text]) => ({ value, label: text })), value: chosen[name] });
  choice.addEventListener("change", () => { chosen[name] = choice.value; apply(); });
}
let shown;
function apply() {
  const data = new FormData(form);
  const viewer = viewers[chosen.viewer];
  pane.selfId = viewer.id;
  pane.chrome = { header: data.has("header"), position: data.has("position"), events: chosen.events,
    own: chosen.own === "false" ? false : chosen.own, sides: chosen.sides === "false" ? false : chosen.sides };
  if (shown !== chosen.viewer) {
    shown = chosen.viewer;
    pane.session = new ConversationSession({ scope: `options-${shown}`, title: "Invoice export", adapter: {
      async open() { return { entries: thread.map(e => ({ ...e, side: sideFor(viewer, e) })), hasOlder: false, hasNewer: false }; },
      async older() { return { entries: [], hasOlder: false, hasNewer: false }; },
      async newer() { return { entries: [], hasOlder: false, hasNewer: false }; },
    } });
    void pane.session.open();
  }
  pane.style.setProperty("--aster-conversation-measure", chosen.measure);
  for (const name of ["pad-inline", "pad-block"]) pane.style.setProperty(`--aster-conversation-${name}`, data.has("compact") ? "10px" : "");
}
form.addEventListener("change", apply);
apply();
