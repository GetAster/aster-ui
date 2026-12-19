import { html, svg } from "lit-html";
import type { Menu, MenuItem, View } from "@getaster/elements";
import { LISTED, THEMES, type Theme } from "../../workspace/themes.ts";

const themeIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5a5.5 5.5 0 1 0 0 11c.8 0 1.2-.5 1.2-1.1 0-.7-.5-1-.5-1.6 0-.6.5-1 1.1-1h1.4a2.3 2.3 0 0 0 2.3-2.3c0-2.7-2.5-5-5.5-5z"/><circle cx="5.3" cy="7" r=".7"/><circle cx="7.6" cy="5" r=".7"/><circle cx="10.4" cy="5.6" r=".7"/></svg>`;
const bulbIcon = svg`<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.6 10.4C4.6 9.6 4 8.4 4 7a4 4 0 0 1 8 0c0 1.4-.6 2.6-1.6 3.4-.4.3-.6.8-.6 1.3v.3H6.2v-.3c0-.5-.2-1-.6-1.3zM6.4 14h3.2"/></svg>`;

type Text = (label: string, params?: Record<string, string>) => string;
const english: Text = (label, params) => label.replace(/\{(\w+)\}/g, (key, name) => params?.[name] ?? key);

export function themeSwitch({ theme, menu, select, motion, tab = false, text = english }: {
  theme: Theme;
  menu: () => Menu | null;
  select: (theme: Theme) => void;
  /** Offers "Reduce motion" below the themes: a session choice, like Dim. */
  motion?: { readonly reduced: boolean; readonly select: (reduced: boolean) => void };
  tab?: boolean;
  text?: Text;
}): View {
  const label = THEMES.find(item => item.id === theme)?.label ?? THEMES[0].label;
  const open = (event: MouseEvent) => {
    const target = menu();
    const items: MenuItem[] = LISTED.map(item => ({
      kind: "radio", label: item.label, checked: item.id === theme,
      run: () => { select(item.id); target?.close(); },
    }));
    if (motion) items.push({ kind: "separator" }, {
      kind: "check", label: text("Reduce motion"), checked: motion.reduced,
      run: () => { motion.select(!motion.reduced); target?.close(); },
    });
    target?.openFrom(event.currentTarget as HTMLElement, items, text("Theme"));
  };
  return html`<aster-button class=${tab ? "tabbar-lamp" : "theme-switch"} .tone=${"quiet"} .size=${"sm"}
    .popup=${"menu"} .labelled=${tab} .layout=${tab ? "stacked" : "inline"}
    .label=${tab ? text("Theme") : text("Theme: {name}", { name: label })} .icon=${themeIcon} @click=${open}></aster-button>`;
}

export function lampSwitch({ scheme, select, tab = false, text = english }: {
  scheme: "light" | "dark";
  select: (scheme: "light" | "dark") => void;
  tab?: boolean;
  text?: Text;
}): View {
  const dim = scheme === "dark";
  return html`<aster-button class=${tab ? "tabbar-lamp" : "lamp-switch"} .tone=${"quiet"} .size=${"sm"}
    .icon=${html`<span class="bulb">${bulbIcon}</span>`} .layout=${tab ? "stacked" : "inline"}
    .label=${text(tab && dim ? "Light" : "Dim")} .pressed=${dim}
    @click=${() => select(dim ? "light" : "dark")}></aster-button>`;
}

