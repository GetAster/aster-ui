import { actionIcons, defineCompositeRenderer } from "@getaster/elements";
import { html } from "lit-html";

/** Reuse this registration on string fields; the stored hash stays complete. */
export const abbreviatedCommit = defineCompositeRenderer(["fieldPresentation"], ({ value }) => {
  if (typeof value !== "string" || !value) return "";
  return html`<span class="commit-display"><code title=${value}>${value.slice(0, 8)}</code><aster-button
    .label=${"Copy full commit"} .labelled=${false} .icon=${actionIcons.copy} .size=${"sm"} .confirmLabel=${"Copied"}
    @click=${async event => {
      event.stopPropagation();
      const button = event.currentTarget;
      try { await navigator.clipboard.writeText(value); button.confirmLabel = "Copied"; button.confirm(); }
      catch { button.confirmLabel = "Copy failed"; button.confirm(); }
    }}></aster-button></span>`;
}, { dependencies: {} });

export const compactPerson = defineCompositeRenderer(["fieldPresentation"], ({ entity }) => html`<span class="compact-person"><strong>${entity.name ?? ""}</strong><a href=${`mailto:${encodeURIComponent(String(entity.email ?? "")).replace(/%40/gi, "@")}`}>${entity.email ?? ""}</a></span>`, { dependencies: { People: ["name", "email"] } });
