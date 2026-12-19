import { html, nothing } from "lit-html";
import type { View } from "../base/element.ts";
import { defineMessages } from "../messages/messages.ts";

const PROBLEM_COUNT_TEXT = defineMessages("aster.problemCount", {
  one: "1 problem",
  many: "{count} problems",
});

/** A count after a tab or step label, drawn only; the name says it through `problemsPhrase`. */
export function problemBadge(count: number | undefined): View {
  return count && count > 0 ? html`<span class="aster-problem-count" aria-hidden="true">${count}</span>` : nothing;
}

/** "2 problems", or undefined for none. */
export function problemsPhrase(host: Element, count: number | undefined): string | undefined {
  return count && count > 0 ? PROBLEM_COUNT_TEXT.text(host, count === 1 ? "one" : "many", { count }) : undefined;
}
