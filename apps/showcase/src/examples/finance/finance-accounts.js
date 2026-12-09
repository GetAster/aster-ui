// The chart of accounts: a tree grid whose balances are the service's own roll-up of posted journal
// lines; a posting elsewhere changes the rows when the service says so. The month-end trend beside
// each balance is worked out here from the posted lines, for display only.
import { computed, effect } from "@preact/signals-core";
import { html, render } from "lit-html";
import { pounds, pence } from "./finance-amounts.js";

const view = {
  columns: [{ field: "code", width: 150 }, { field: "name" }, { field: "type", width: 130 }, { field: "balance", width: 260 }],
  sort: [{ field: "code" }],
  filters: {},
  frozen: 0,
};
const presentation = {
  columns: { balance: { format: { kind: "number", style: "currency", currency: "GBP" }, hint: "Posted debits less credits, on the account's normal side, with its balance at each month end" } },
  rowClass: [{ when: { field: "postable", op: "eq", value: false }, class: "account-group" }],
};
const tree = { parentField: "parentId", autoOpen: 2 };
const toolbar = { advanced: false, views: false, columns: false };

const CREDIT_SIDE = new Set(["liability", "equity", "revenue"]);
const GBP_FIGURE = { style: "currency", currency: "GBP" };
const decimal = amount => `${amount < 0n ? "-" : ""}${(amount < 0n ? -amount : amount) / 100n}.${String((amount < 0n ? -amount : amount) % 100n).padStart(2, "0")}`;

export function mountAccounts(root, finance) {
  const { ctx, accounts, entries } = finance;
  // Each account's balance at every month end, from the posted lines on it and the accounts under it.
  const lines = ctx.collection({ set: "JournalLines" });
  lines.loadAll().catch(() => {});
  // A posting or unposting changes balances, and only then do the posted lines change; read them again.
  const balances = computed(() => accounts.items.value.map(account => account.balance).join());
  let seen;
  const stopLines = effect(() => {
    const now = balances.value;
    if (seen !== undefined && seen !== now) lines.refresh().catch(() => {});
    seen = now;
  });
  const history = computed(() => {
    const dated = new Map(entries.items.value.map(entry => [entry.id, entry]));
    const months = [...new Set(entries.items.value.map(entry => String(entry.date).slice(0, 7)))].sort();
    const first = months[0];
    const last = months.at(-1);
    if (!first || !last) return { months: [], byAccount: new Map() };
    const span = [];
    for (let [y, m] = first.split("-").map(Number); `${y}-${String(m).padStart(2, "0")}` <= last; m === 12 ? (y++, m = 1) : m++) span.push(`${y}-${String(m).padStart(2, "0")}`);
    const parent = new Map(accounts.items.value.map(account => [account.id, account.parentId]));
    const movement = new Map();
    for (const line of lines.items.value) {
      const entry = dated.get(line.entryId);
      if (entry?.status !== "posted") continue;
      const month = span.indexOf(String(entry.date).slice(0, 7));
      for (let account = line.accountId; account !== null && account !== undefined; account = parent.get(account)) {
        const row = movement.get(account) ?? movement.set(account, span.map(() => 0n)).get(account);
        row[month] += pence(String(line.debit ?? "0")) - pence(String(line.credit ?? "0"));
      }
    }
    const byAccount = new Map(accounts.items.value.map(account => {
      const row = movement.get(account.id);
      if (!row) return [account.id, []];
      let running = 0n;
      const sign = CREDIT_SIDE.has(account.type) ? -1n : 1n;
      return [account.id, row.map(amount => decimal(sign * (running += amount)))];
    }));
    return { months: span, byAccount };
  });
  const monthName = month => new Date(`${month}-01T00:00:00Z`).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });
  const fieldPresentation = { fields: { balance: { display: ({ entity, value }) => {
    const { months, byAccount } = history.value;
    const span = months.length ? `${monthName(months[0])} to ${monthName(months.at(-1))}` : "";
    return html`<span class="account-balance"><span>${pounds(pence(String(value ?? "0")))}</span>
      <aster-sparkline .label=${`${entity.name}, month-end balance ${span}`} .values=${byAccount.get(entity.id) ?? []}
        .format=${GBP_FIGURE} .labels=${{ empty: "no postings" }}></aster-sparkline></span>`;
  } } } };
  const total = type => accounts.items.value.filter(account => account.parentId === null && account.type === type).reduce((sum, account) => sum + pence(String(account.balance)), 0n);

  const stop = effect(() => {
    const figures = ["asset", "liability", "equity", "revenue", "expense"].map(type => [type, total(type)]);
    const [assets, liabilities, equity, revenue, expenses] = figures.map(([, amount]) => amount);
    const profit = revenue - expenses;
    const balanced = assets === liabilities + equity + profit;
    render(html`<div class="finance-accounts">
      <dl class="aster-ledger finance-ledger">
        ${[["Assets", assets], ["Liabilities", liabilities], ["Equity", equity], ["Revenue", revenue], ["Expenses", expenses]].map(([title, amount]) => html`
          <div class="aster-figure"><dt>${title}</dt><dd><span class="aster-big finance-figure" data-figure=${String(title).toLowerCase()}>${pounds(amount)}</span></dd></div>`)}
      </dl>
      <p class="finance-balance" data-state=${balanced ? "balanced" : "out"} role="status">
        <span aria-hidden="true">${balanced ? "✓" : "!"}</span>
        ${balanced ? "The books balance: assets equal liabilities, equity and profit." : "The books are out of balance."}</p>
      <aster-grid class="finance-grid" .ctx=${ctx} .set=${"Accounts"} .label=${"Chart of accounts"} .view=${view} .tree=${tree}
        .presentation=${presentation} .fieldPresentation=${fieldPresentation} .toolbar=${toolbar}></aster-grid>
      <p class="finance-hint">Each balance is computed by the service: the posted debits less credits on an account and everything under it, shown on its normal side. Drafts don't count.</p>
    </div>`, root);
  });
  return () => { stop(); stopLines(); ctx.release(lines); };
}
