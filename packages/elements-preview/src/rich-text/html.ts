const aliases: Readonly<Record<string, string>> = { b: "strong", i: "em", del: "s", strike: "s" };

/**
 * Clipboard HTML often uses different tags for the same inline formatting, and
 * carries presentation in `style`. Inline style is dropped (a strict CSP
 * blocks the attribute); bold and italic it expressed become `strong` and `em`.
 */
export function normalizeRichTextHtml(value: string): string {
  if (!/<(?:b|i|del|strike)(?=[\s/>])|\sstyle\s*=/i.test(value)) return value;
  const template = document.createElement("template");
  template.innerHTML = value;
  for (const element of template.content.querySelectorAll<HTMLElement>("[style]")) {
    const { fontWeight, fontStyle } = element.style;
    element.removeAttribute("style");
    if (element.localName !== "span") continue;
    const bold = fontWeight === "bold" || Number(fontWeight) >= 600;
    const italic = fontStyle === "italic";
    // A span has no formatting of its own; wrap its content in the semantic tags.
    let inner: ParentNode = element;
    for (const tag of [bold && "strong", italic && "em"]) {
      if (!tag) continue;
      const wrapper = template.ownerDocument.createElement(tag);
      wrapper.append(...inner.childNodes);
      inner.append(wrapper);
      inner = wrapper;
    }
  }
  for (const original of template.content.querySelectorAll<HTMLElement>("b, i, del, strike")) {
    const replacement = template.ownerDocument.createElement(aliases[original.localName]!);
    replacement.append(...original.childNodes);
    original.replaceWith(replacement);
  }
  return template.innerHTML;
}
