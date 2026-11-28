import { Marked, type Tokens } from "marked";
import Turndown from "turndown";
import type { RichTextFormat } from "./settings.ts";

const escape = (value: string): string => value.replace(/[&<>"']/gu, character =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);

const markdown = new Marked({
  gfm: true,
  breaks: true,
  tokenizer: { url: () => undefined },
  renderer: {
    html: token => escape(token.text),
    image: token => escape(token.text),
    code: token => `<pre><code>${escape(token.text)}</code></pre>`,
    link(token) {
      const label = this.parser.parseInline(token.tokens);
      if (!/^(https?:\/\/|mailto:)/iu.test(token.href) || /[\u0000-\u0020\u007f]/u.test(token.href)) return label;
      return `<a href="${escape(token.href)}" rel="noopener noreferrer">${label}</a>`;
    },
  },
});

/** Produces safe display HTML. Raw tags become text and images become their alt text. */
export function markdownToHtml(value: string): string {
  return markdown.parse(value, { async: false });
}

const featureFor = {
  strong: "bold", em: "italic", del: "strikethrough", heading: "heading",
  codespan: "inlineCode", code: "codeBlock", blockquote: "blockquote",
} as const;

/** Declines source the selected rich editor profile would discard. */
export function markdownToRichHtml(value: string, formats: readonly RichTextFormat[]): string | undefined {
  const tokens = markdown.lexer(value);
  let supported = true;
  markdown.walkTokens(tokens, token => {
    const feature = featureFor[token.type as keyof typeof featureFor];
    if (feature && !formats.includes(feature)) supported = false;
    if (["html", "image", "link", "table", "hr"].includes(token.type)) supported = false;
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

export function richHtmlToMarkdown(value: string): string {
  return value ? source.turndown(value) : "";
}
