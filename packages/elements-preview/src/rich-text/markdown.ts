import { Marked, type Tokens } from "marked";
import Turndown from "turndown";
import { referenceType, type RichTextReferencePolicy } from "./references.ts";
import type { RichTextFormat } from "./settings.ts";

const escape = (value: string): string => value.replace(/[&<>"']/gu, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

function parser(mode: "editor" | "reader" | "text", policy?: RichTextReferencePolicy, resolves = false): Marked {
  return new Marked({
    gfm: true,
    breaks: true,
    tokenizer: { url: () => undefined },
    renderer: {
      html: token => escape(token.text),
      code: token => `<pre><code>${escape(token.text)}</code></pre>`,
      image(token) {
        const alt = escape(token.text);
        const kind = referenceType(token.href, "image", policy);
        if (!kind || mode === "text") return alt;
        const reference = escape(token.href);
        if (mode === "editor" || kind === "public" && policy?.remoteImages)
          return `<img src="${reference}" alt="${alt}"${mode === "reader" ? ' referrerpolicy="no-referrer"' : ""}>`;
        if (kind === "public") return `<a href="${reference}" target="_blank" rel="noopener noreferrer">${alt || "Image"}</a>`;
        return `<span data-image-reference="${reference}" data-image-alt="${alt}">${alt || "Image"}</span>`;
      },
      link(token) {
        const label = this.parser.parseInline(token.tokens);
        const kind = referenceType(token.href, "link", policy);
        if (!kind) return label;
        const reference = escape(token.href);
        if (mode === "reader" && kind === "application")
          return resolves ? `<button type="button" data-link-reference="${reference}">${label}</button>` : label;
        return `<a href="${reference}"${mode === "reader" ? ' target="_blank"' : ""} rel="noopener noreferrer">${label}</a>`;
      },
    },
  });
}

const markdown = parser("text");

/** Produces safe display HTML. Raw tags become text and images become their alt text. */
export function markdownToHtml(value: string): string {
  return markdown.parse(value, { async: false });
}

export function markdownReaderHtml(value: string, policy?: RichTextReferencePolicy & { readonly resolve?: unknown }): string {
  return parser("reader", policy, typeof policy?.resolve === "function").parse(value, { async: false });
}

const featureFor = {
  strong: "bold", em: "italic", del: "strikethrough", heading: "heading",
  codespan: "inlineCode", code: "codeBlock", blockquote: "blockquote", image: "image", link: "link",
} as const;

/** Declines source the selected rich editor profile would discard. */
export function markdownToRichHtml(value: string, formats: readonly RichTextFormat[], policy?: RichTextReferencePolicy): string | undefined {
  const markdown = parser("editor", policy);
  const tokens = markdown.lexer(value);
  let supported = true;
  markdown.walkTokens(tokens, token => {
    const feature = featureFor[token.type as keyof typeof featureFor];
    if (feature && !formats.includes(feature)) supported = false;
    if (["html", "table", "hr"].includes(token.type)) supported = false;
    if (token.type === "image" || token.type === "link") {
      const reference = (token as Tokens.Image | Tokens.Link).href;
      if (!referenceType(reference, token.type, policy)) supported = false;
    }
    if (token.type === "list" && !formats.includes((token as Tokens.List).ordered ? "orderedList" : "bulletList")) supported = false;
    if (token.type === "list_item" && (token as Tokens.ListItem).task) supported = false;
    if (token.type === "code" && (token as Tokens.Code).lang?.trim()) supported = false;
  });
  return supported ? markdown.parser(tokens) : undefined;
}

class MessageMarkdown extends Turndown {
  override escape(value: string): string {
    return super.escape(value).replace(/\\.|[~<>|]/gu, part => part.length === 1 ? `\\${part}` : part);
  }
}
function markdownSource(policy?: RichTextReferencePolicy): MessageMarkdown {
  const source = new MessageMarkdown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*" });
  source.addRule("strikethrough", {
    filter: ["s", "del"],
    replacement: content => `~~${content}~~`,
  });
  source.addRule("codeBlock", {
    filter: "pre",
    replacement: (_content, node) => {
      const text = node.textContent ?? "";
      const longest = (text.match(/`+/gu) ?? []).reduce((max, run) => Math.max(max, run.length), 2);
      const fence = "`".repeat(longest + 1);
      return `\n\n${fence}\n${text}\n${fence}\n\n`;
    },
  });
  source.addRule("references", {
    filter: ["a", "img"],
    replacement: (content, node) => {
      const image = node.nodeName === "IMG";
      const reference = node.getAttribute(image ? "src" : "href") ?? "";
      const label = image ? source.escape(node.getAttribute("alt") ?? "") : content;
      if (!referenceType(reference, image ? "image" : "link", policy)) return label;
      const destination = reference.replace(/[()]/gu, part => `\\${part}`);
      return `${image ? "!" : ""}[${label}](${destination})`;
    },
  });
  return source;
}

const source = markdownSource();

export function richHtmlToMarkdown(value: string, policy?: RichTextReferencePolicy): string {
  return value ? (policy ? markdownSource(policy) : source).turndown(value) : "";
}
