import "@getaster/elements";

const embedded = new URLSearchParams(location.search).get("embedded") === "1";
if (embedded) document.body.classList.add("embedded");

const form = document.querySelector("#enquiry");
const fieldset = form.querySelector("fieldset");
const status = form.querySelector("#status");
const send = form.querySelector("#send");
const clear = form.querySelector("#clear");
const topic = form.querySelector("#topic");

function field(id, props) {
  return Object.assign(form.querySelector("#" + id), { labelled: true }, props);
}
field("sender", { label: "Your name", name: "sender", required: true, maxLength: 100, autocomplete: "name",
  validationMessages: { required: "Enter your name." } });
field("email", { label: "Email address", name: "email", type: "email", required: true, maxLength: 254, autocomplete: "email",
  validationMessages: { required: "Enter your email address.", invalidType: "Enter an address such as name@example.com." } });
field("company", { label: "Organisation", name: "company", required: false, maxLength: 150, autocomplete: "organization" });
field("message", { label: "How can we help?", name: "message", required: true, maxLength: 2000, rows: 5,
  hint: "Leave out passwords and private files.", validationMessages: { required: "Enter your question." } });
Object.assign(topic, { label: "What is it about?", labelled: true, name: "topic", required: true,
  options: ["Sales", "Support", "Other"].map(label => ({ label, value: label })), defaultValue: "Support", value: "Support" });
Object.assign(send, { type: "submit", tone: "primary", label: "Send enquiry", busyLabel: "Sending…" });
Object.assign(clear, { label: "Clear", type: "button" });
clear.addEventListener("click", () => { form.reset(); status.textContent = ""; });

// A stand-in for the server. Open this page with ?fail-first to see a failed send and its retry.
let failNext = new URLSearchParams(location.search).has("fail-first");
async function post(data) {
  await new Promise(resolve => setTimeout(resolve, 500));
  if (failNext) { failNext = false; throw new Error("The server is unreachable"); }
  return data;
}

// The browser has already validated by the time `submit` fires.
form.addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  fieldset.disabled = true;
  send.busy = true;
  clear.disabled = true;
  status.dataset.state = "";
  status.textContent = "";
  try {
    await post(data);
    form.reset();
    status.textContent = "Thanks. We will reply to " + data.email + ".";
  } catch {
    status.dataset.state = "error";
    status.textContent = "We couldn't send that. Your details are still here; try again.";
  } finally {
    fieldset.disabled = false;
    send.busy = false;
    clear.disabled = false;
    status.focus();
  }
});
