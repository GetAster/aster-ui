import { isMap, parseDocument } from "yaml";

type Report = (offset: number, rule: string, message: string) => void;
const UNKNOWN = "\uE000";
const ACTIONS: Readonly<Record<string, string>> = { copy: "copy", refresh: "refresh", columns: "columns", edit: "edit", remove: "remove" };
const NAME_MESSAGE = "An icon button needs a non-empty label. Set Button.label; labelled=false keeps it as the accessible name and hover text.";

function checkButton(props: Map<string, string>, offset: number, toolbar: boolean, report: Report): void {
  if ([...props.keys()].some(key => key.includes(UNKNOWN))) return;
  const label = props.get(".label");
  const icon = props.has(".icon");
  if (icon && (label === undefined || !label.trim())) report(offset, "icon-button-name", NAME_MESSAGE);
  const action = label?.trim().toLowerCase();
  if (toolbar && !icon && action && Object.hasOwn(ACTIONS, action)) report(offset, "prefer-action-icon", `Consider actionIcons.${ACTIONS[action]} with labelled=false and label=${JSON.stringify(label)} for this familiar toolbar or row action. Keep visible text for decisions and confirmations.`);
}

function checkGrid(props: Map<string, string>, offset: number, report: Report): void {
  if ([...props.keys()].some(key => key.includes(UNKNOWN))) return;
  if ([".selectioncolumn", ".features", ".policy", ".expansion"].some(key => props.has(key))) return;
  const selectable = props.get(".selectable");
  if (selectable !== undefined && selectable !== "true") return;
  const selection = props.get(".selection");
  if (selectable === "true" || (selection && !["null", "undefined", "false"].includes(selection))) {
    report(offset, "prefer-selection-column", "Consider selectionColumn: true for an aligned checkbox column. Set selectionColumn: false to use inline selection controls.");
  }
}

/** Preserve offsets and treat arbitrary bindings as unknown, never as an empty name. */
function maskBindings(source: string): string {
  let result = "", from = 0, attributeQuote = "", inTag = false;
  for (let i = 0; i < source.length; i++) {
    if (source.slice(i, i + 2) !== "${") {
      const c = source[i]!;
      if (attributeQuote) { if (c === attributeQuote) attributeQuote = ""; }
      else if (inTag && (c === '"' || c === "'")) attributeQuote = c;
      else if (c === "<") inTag = true;
      else if (c === ">") inTag = false;
      continue;
    }
    result += source.slice(from, i);
    let j = i + 2, depth = 1, quote = "";
    for (; j < source.length && depth; j++) {
      const c = source[j]!;
      if (quote) { if (c === "\\") j++; else if (c === quote) quote = ""; }
      else if (c === '"' || c === "'" || c === "`") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
    }
    const expression = source.slice(i + 2, j - 1).trim();
    const scalar = /^(?:true|false|null|undefined)$/.test(expression) ? expression : /^(?:"[^"\\]*"|'[^'\\]*')$/.test(expression) ? expression.slice(1, -1) : UNKNOWN;
    const replacement = attributeQuote ? (scalar.includes(attributeQuote) ? UNKNOWN : scalar) : JSON.stringify(scalar);
    const segment = source.slice(i, j);
    // Unknown, malformed or multiline expressions remain unknown.
    const value = segment.includes("\n") || depth || replacement.length > segment.length ? (attributeQuote ? UNKNOWN : `"${UNKNOWN}"`) : replacement;
    result += value + segment.slice(value.length).replace(/[^\n]/g, " ");
    i = j - 1; from = j;
  }
  return result + source.slice(from);
}

export function lintControls(source: string, base: number, report: Report): void {
  const text = maskBindings(source);
  const stack: { tag: string; context: boolean }[] = [];
  for (const match of text.matchAll(/<!--[\s\S]*?-->|<\/?[A-Za-z][\w-]*(?:"[^"]*"|'[^']*'|[^'">])*?>/g)) {
    if (match[0].startsWith("<!--")) continue;
    const tag = /^<\/?([\w-]+)/.exec(match[0])![1]!.toLowerCase();
    if (match[0].startsWith("</")) { const at = stack.map(item => item.tag).lastIndexOf(tag); if (at >= 0) stack.length = at; continue; }
    if (["script", "style"].includes(stack.at(-1)?.tag ?? "")) continue;
    const props = new Map<string, string>();
    const attrs = match[0].slice(tag.length + 1, -1);
    for (const attr of attrs.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']*)))?/g)) props.set(attr[1]!.toLowerCase(), attr[2] ?? attr[3] ?? attr[4] ?? "");
    const context = stack.some(item => item.context) || ["toolbar", "gridcell"].includes(props.get("role") ?? "");
    if (tag === "aster-button") checkButton(props, base + match.index!, context, report);
    if (tag === "aster-grid") checkGrid(props, base + match.index!, report);
    if (tag === "button" && ![...props.keys()].some(key => key.includes(UNKNOWN)) && !["aria-label", "aria-labelledby", "title"].some(key => props.get(key)?.trim())) {
      const end = text.indexOf("</button>", match.index! + match[0].length);
      const body = text.slice(match.index! + match[0].length, end);
      const hiddenSvg = /<svg\b[^>]*aria-hidden=["']true["'][^>]*>[\s\S]*?<\/svg>/g;
      if (end >= 0 && !body.includes(UNKNOWN) && /<svg\b/.test(body) && !body.replace(hiddenSvg, "").trim()) report(base + match.index!, "icon-button-name", "An icon-only native button needs a non-empty aria-label or aria-labelledby naming visible text.");
    }
    if (!/\/$/.test(attrs) && !["input", "img", "br", "hr", "meta", "link"].includes(tag)) stack.push({ tag, context });
  }
}

/** Inspect documented child props without evaluating their references or bindings. */
export function lintCompositionControls(source: string, report: Report): void {
  const document = parseDocument(source);
  if (document.errors.length) return; // Composition validation owns malformed input.
  const children = document.get("children", true);
  if (!isMap(children)) return;
  for (const child of children.items) {
    if (!isMap(child.value)) continue;
    const type = child.value.get("type");
    if (type !== "Button" && type !== "Grid") continue;
    const props = child.value.get("props", true);
    if (!isMap(props)) continue;
    const values = new Map<string, string>();
    for (const property of props.items) {
      const key = String(property.key);
      const value = props.get(key);
      values.set(`.${key.toLowerCase()}`, value === null || typeof value === "string" || typeof value === "boolean" ? String(value) : UNKNOWN);
    }
    const offset = child.value.range?.[0] ?? 0;
    if (type === "Button") checkButton(values, offset, false, report);
    else checkGrid(values, offset, report);
  }
}
