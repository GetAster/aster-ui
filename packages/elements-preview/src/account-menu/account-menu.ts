import { AsterElement, Menu, compositeTypes as t, define, defineMessages, type MenuItem, type View } from "@getaster/elements";
import { html, nothing } from "lit-html";
import { keyed } from "lit-html/directives/keyed.js";
import { ref } from "lit-html/directives/ref.js";

const ACCOUNT_TEXT = defineMessages("aster.accountMenu", { menu: "Account menu", account: "Account" });

const menuItem = t.custom("MenuItem", (value): value is MenuItem => {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  if (item.kind === "separator") return true;
  if (typeof item.label !== "string" || !item.label.trim()) return false;
  switch (item.kind) {
    case "group":
    case "submenu":
      return Array.isArray(item.items) && item.items.every(menuItem.validate);
    case "link":
      return typeof item.href === "string" && (item.activate === undefined || typeof item.activate === "function");
    case "check":
    case "radio":
      return typeof item.checked === "boolean" && typeof item.run === "function";
    case "action":
    case undefined:
      return typeof item.run === "function" && (item.disabled === undefined || typeof item.disabled === "string");
    default:
      return false;
  }
}, { asterType: "MenuItem" });

/** An identity and menu trigger for an application header. */
export class AccountMenu extends AsterElement {
  static readonly tag = "aster-account-menu";
  static readonly contract = Object.freeze({
    displayName: t.string,
    context: t.optional(t.string),
    avatarUrl: t.optional(t.string),
    items: t.array(menuItem),
  });

  readonly #displayName = this.prop("");
  readonly #context = this.prop<string | undefined>(undefined);
  readonly #avatarUrl = this.prop<string | undefined>(undefined);
  readonly #items = this.prop<readonly MenuItem[]>([]);
  readonly #menu = this.prop<Menu | undefined>(undefined);
  readonly #setMenu = (element?: Element) => {
    this.#menu.value = element instanceof Menu ? element : undefined;
  };

  get displayName(): string { return this.#displayName.value; }
  set displayName(value: string) { this.#displayName.value = value; }
  get context(): string | undefined { return this.#context.value; }
  set context(value: string | undefined) { this.#context.value = value; }
  get avatarUrl(): string | undefined { return this.#avatarUrl.value; }
  set avatarUrl(value: string | undefined) { this.#avatarUrl.value = value; }
  get items(): readonly MenuItem[] { return this.#items.value; }
  set items(value: readonly MenuItem[]) {
    this.#menu.peek()?.close();
    this.#items.value = value;
  }

  #open(event: Event): void {
    const menu = this.#menu.peek();
    const opener = event.currentTarget as HTMLElement;
    if (menu?.opened.peek()) menu.close();
    else menu?.openFrom(opener, this.#items.peek(), opener.getAttribute("aria-label") ?? ACCOUNT_TEXT.text(this, "menu"));
  }

  protected render(): View {
    const name = this.displayName.trim() || ACCOUNT_TEXT.text(this, "account");
    const context = this.context?.trim();
    const label = [context, name, ACCOUNT_TEXT.text(this, "menu")].filter(Boolean).join(", ");
    const initials = name.split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0]).join("").toLocaleUpperCase();
    const avatar = this.avatarUrl;
    const identity = html`
      <span class="aster-account-avatar" aria-hidden="true">
        ${initials}
        ${avatar ? keyed(avatar, html`<img src=${avatar} alt="" @error=${(event: Event) => { (event.currentTarget as HTMLImageElement).hidden = true; }}>`) : nothing}
      </span>
      <span class="aster-account-identity">
        ${context ? html`<span class="aster-account-context">${context}</span>` : nothing}
        <strong class="aster-account-name">${name}</strong>
      </span>`;
    if (!this.items.length) return html`<span class="aster-account-trigger">${identity}</span>`;
    return html`
      <button class="aster-account-trigger" type="button" aria-label=${label}
        aria-haspopup="menu" aria-expanded=${this.#menu.value?.opened.value ? "true" : "false"}
        @click=${this.#open}>
        ${identity}<span class="aster-account-caret" aria-hidden="true"></span>
      </button>
      <aster-menu ${ref(this.#setMenu)}></aster-menu>`;
  }
}

define(AccountMenu.tag, AccountMenu);
