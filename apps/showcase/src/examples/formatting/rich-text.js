import { DataContext, EditModel, keyText } from "@getaster/data";
import { describeRichText, richHtmlToMarkdown } from "@getaster/elements-preview/rich-text";
import { createMockService } from "@getaster/mock";
import { html, render } from "lit-html";

const metadata = { $Version: "4.01", $EntityContainer: "Example.Container", Example: {
  Article: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, title: {}, summary: {}, instructions: {} },
  Container: { $Kind: "EntityContainer", Articles: { $Collection: true, $Type: "Example.Article" } },
} };
const data = { Articles: [{
  id: 1, title: "Download an invoice",
  summary: "<p>Find and save a copy of an invoice from <strong>Billing</strong>.</p>",
  instructions: "<ol><li><p>Open Billing and choose the invoice.</p></li><li><p>Select <strong>Download PDF</strong>.</p></li></ol>",
}] };
const mock = await createMockService({ metadata, data, wasm: new URL("../lib/odata_mock.wasm", import.meta.url) });
const ctx = await DataContext.connect(mock.transport);
const key = keyText([1]);
await ctx.reload("Articles", key);
const edit = new EditModel(ctx, "Articles", key, undefined, {
  rules: [values => ({ summary: values.summary ? undefined : "Write a short summary." })],
});
const control = formats => context => html`<aster-rich-text .value=${String(context.value ?? "")}
  .formats=${formats}
  .settings=${{
    id: context.id, label: context.label, describedBy: context.describedBy, invalid: context.invalid,
    required: context.state.required, readOnly: context.state.readOnly, disabled: !context.state.enabled,
  }}
  @value-change=${event => context.write(event.detail.value)}></aster-rich-text>`;
const sections = [{ title: "Article details", columns: 1, items: [
  { field: "title", title: "Title" },
  { field: "summary", title: "Summary", hint: "A short description for search results.", describeValue: describeRichText,
    control: control(["bold", "italic"]) },
  { field: "instructions", title: "Instructions", hint: "Use lists for steps and code blocks for commands.", describeValue: describeRichText,
    control: control(["heading", "bold", "italic", "strikethrough", "bulletList", "orderedList", "blockquote", "inlineCode", "codeBlock"]) },
] }];
const host = document.querySelector("#article");
let readOnly = false;
let saving = false;
let notice = "";
function revealDownloadStep() {
  const field = [...host.querySelectorAll("aster-rich-text")].find(editor => editor.settings.label === "Instructions");
  const snapshot = field?.textSnapshot();
  const phrase = "Download PDF";
  const from = snapshot?.text.indexOf(phrase) ?? -1;
  if (snapshot && from >= 0 && field.selectTextRange(snapshot, { from, to: from + phrase.length })) return;
  notice = "The download instruction is unavailable.";
  show();
}
async function save() {
  saving = true; notice = ""; show();
  try {
    const saved = await edit.save();
    notice = saved ? "Article saved." : edit.formError.peek() || "Review the article fields.";
  } catch (error) {
    notice = error instanceof Error ? error.message : String(error);
  } finally {
    saving = false;
    show();
  }
}
function show() {
  render(html`<aster-form .model=${edit} .sections=${sections} .readOnly=${readOnly}></aster-form>
    <div class="record-actions">
      <aster-button .label=${"Save article"} .tone=${"primary"} .busy=${saving} .disabled=${readOnly} @click=${save}></aster-button>
      <aster-button .label=${"Discard changes"} .disabled=${readOnly || saving} @click=${() => { edit.discard(); notice = "Changes discarded."; show(); }}></aster-button>
      <aster-button .label=${readOnly ? "Edit article" : "Make read-only"} .disabled=${saving}
        @click=${() => { readOnly = !readOnly; show(); }}></aster-button>
      <aster-button .label=${"Find Download PDF"} @click=${revealDownloadStep}></aster-button>
      <span role="status">${notice}</span>
    </div>`, host);
}
host.replaceChildren();
show();
window.addEventListener("pagehide", () => edit.dispose(), { once: true });


const files = new Map();
const attachments = {
  referenceSchemes: ["attachment"],
  async upload(file, { progress }) {
    const ref = `attachment:${files.size + 1}`;
    files.set(ref, file);
    progress(100);
    return ref;
  },
  resolve: reference => files.get(reference),
};
const preview = document.createElement("aster-rich-markdown");
preview.attachments = attachments;
render(html`<aster-rich-text .formats=${["bold", "link", "image"]} .attachments=${attachments}
  .settings=${{ label: "Customer request draft" }}
  @value-change=${event => { preview.value = richHtmlToMarkdown(event.detail.value, attachments); }}></aster-rich-text>`,
  document.querySelector("#attachments"));
document.querySelector("#attachments").after(preview);
