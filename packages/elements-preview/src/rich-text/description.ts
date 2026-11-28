const blocks = new Set(["P", "DIV", "LI", "UL", "OL", "PRE", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6"]);
const ignored = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"]);

/** A short, plain-text description of the saved rich text. */
export function describeRichText(value: unknown): string {
  if (typeof value !== "string" || !value) return "";
  const template = document.createElement("template");
  // The parsed fragment stays inert and is never attached to the page.
  template.innerHTML = value;
  const parts: string[] = [];
  const walker = template.ownerDocument.createTreeWalker(template.content, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: node => node instanceof Element && ignored.has(node.tagName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? "");
    else if (node instanceof Element && (blocks.has(node.tagName) || node.tagName === "BR")) parts.push(" ");
  }
  const text = parts.join("").replace(/\s+/gu, " ").trim();
  const characters = [...text];
  if (characters.length <= 140) return text;
  const excerpt = characters.slice(0, 140).join("");
  const boundary = excerpt.lastIndexOf(" ");
  return `${boundary >= 110 ? excerpt.slice(0, boundary) : excerpt}…`;
}
