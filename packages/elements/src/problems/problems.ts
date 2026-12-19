import { effect } from "@preact/signals-core";
import type { EditModel, WriteOutcome, WriteRun } from "@getaster/data";
import { html, nothing } from "lit-html";
import { AsterElement, define, type View } from "../base/element.ts";
import { messagesOf } from "../messages/messages.ts";
import {
  OUTCOME_TEXT, failedOutcome, problemsView, validateActions, validateAliases, validateDestinations, validatePersonal,
  type ClaimedProblem, type ProblemActions, type ProblemDestination, type ProblemsView,
} from "./config.ts";

export { OUTCOME_TEXT, failedOutcome, problemsView, type ClaimedProblem, type ProblemActions, type ProblemDestination, type ProblemsView, type ProblemsLayout } from "./config.ts";

/** Where a link to a problem was followed from, for `returnTo()`. */
/** What `showOutcome` needs: anything with a toaster's `show`. */
export interface OutcomeToaster {
  show(message: string, options?: { readonly id?: string; readonly variant?: "error"; readonly duration?: number | null; readonly action?: { readonly label: string; readonly run: () => void } }): string;
}

/**
 * Shows a failed write that has no surface of its own, such as a toolbar
 * action, as a toast that stays until dismissed: the outcome's heading and
 * any `personal` message, with Copy reference when there is one. Returns the
 * toast's id, or undefined when the outcome isn't a failure.
 */
export function showOutcome(toaster: OutcomeToaster, outcome: WriteOutcome | WriteRun | undefined,
  options: { readonly personal?: readonly string[] | "all"; readonly host?: Element; readonly wording?: "save" | "action" } = {}): string | undefined {
  const messages = options.host ? messagesOf(options.host) : undefined;
  const view = problemsView(failedOutcome(outcome), {
    destinations: [], aliases: {}, personal: options.personal ?? [], actions: {},
    rendered: () => false, label: name => name, messages, wording: options.wording ?? "action",
  });
  if (!view) return undefined;
  const text = [view.heading, view.body, ...view.notes, view.reference ? OUTCOME_TEXT.in(messages, "reference", { reference: view.reference }) : undefined].filter(Boolean).join(" ");
  const reference = view.reference;
  return toaster.show(text, {
    variant: "error", duration: null,
    ...(reference ? { action: { label: OUTCOME_TEXT.in(messages, "copyReference"), run: () => { void navigator.clipboard?.writeText(reference).catch(() => {}); } } } : {}),
  });
}

export interface ProblemsOrigin {
  readonly destination: ProblemDestination;
  readonly field: string;
}

export interface ProblemsChangeDetail {
  readonly outcome: WriteOutcome | undefined;
  readonly canRetry: boolean;
}

const NO_DESTINATIONS = (): readonly ProblemDestination[] => [];
const FOCUSABLE = "input:not([type=hidden]), textarea, select, [role=combobox], [contenteditable], button, [tabindex]";

/**
 * The action surface for a save: one heading worded from the outcome, links
 * to the problems a person can fix where they are, and the recovery the
 * outcome allows. Place it once, beside the action that saves. It stays until
 * the next outcome, a successful save or a dismiss, and it is the one live
 * region for the outcome.
 */
export class Problems extends AsterElement {
  readonly #model = this.prop<EditModel | undefined>(undefined);
  readonly #outcome = this.prop<WriteOutcome | WriteRun | undefined>(undefined);
  readonly #destinations = this.prop<() => readonly ProblemDestination[]>(NO_DESTINATIONS);
  readonly #aliases = this.prop<Readonly<Record<string, string>>>({});
  readonly #personal = this.prop<readonly string[] | "all">([]);
  readonly #autoFocus = this.prop(true);
  readonly #actions = this.prop<ProblemActions>({});
  readonly #reveal = this.prop<((destination: ProblemDestination) => unknown) | undefined>(undefined);
  readonly #dismissed = this.prop<object | undefined>(undefined);
  readonly #copied = this.prop(false);
  #origin: ProblemsOrigin | undefined;
  #announced: object | undefined;
  #warned = new WeakSet<object>();

  /** The model being saved. Its `outcome` and field errors are shown unless `outcome` is set. */
  get model(): EditModel | undefined { return this.#model.value; }
  set model(v: EditModel | undefined) { this.#model.value = v; }
  /** An outcome to show instead of the model's, such as the result of `runWrites`. */
  get outcome(): WriteOutcome | WriteRun | undefined { return this.#outcome.value; }
  set outcome(v: WriteOutcome | WriteRun | undefined) { this.#outcome.value = v; }
  /** The places that hold fields, re-read whenever the surface renders, so conditional steps come and go. */
  get destinations(): () => readonly ProblemDestination[] { return this.#destinations.value; }
  set destinations(v: () => readonly ProblemDestination[]) {
    if (typeof v !== "function") throw new TypeError("destinations must be a function returning the destinations");
    this.#destinations.value = v;
  }
  /** Server targets mapped to the field a person edits for them. */
  get aliases(): Readonly<Record<string, string>> { return this.#aliases.value; }
  set aliases(v: Readonly<Record<string, string>>) { this.#aliases.value = validateAliases(v ?? {}); }
  /**
   * Server codes whose messages are written for the person and shown as written.
   * Default none: other server text goes to the console. `"all"` shows every
   * server message as written.
   */
  get personal(): readonly string[] | "all" { return this.#personal.value; }
  set personal(v: readonly string[] | "all") { this.#personal.value = validatePersonal(v ?? []); }
  /** `"action"` words the outcome as an action ("We couldn’t complete the action.") rather than a save. Default `"save"`. */
  get wording(): "save" | "action" { return this.#wording.value; }
  set wording(v: "save" | "action") {
    if (v !== "save" && v !== "action") throw new TypeError('wording must be "save" or "action"');
    this.#wording.value = v;
  }
  readonly #wording = this.prop<"save" | "action">("save");
  /** Moves focus to the heading, or to the only problem's field, after a failure. Default `true`. */
  get autoFocus(): boolean { return this.#autoFocus.value; }
  set autoFocus(v: boolean) { this.#autoFocus.value = v !== false; }
  /** `check` and `signIn`, offered when the outcome calls for them. */
  get actions(): ProblemActions { return this.#actions.value; }
  set actions(v: ProblemActions) { this.#actions.value = validateActions(v ?? {}); }
  /** Shows a destination, such as going to a step. May return a promise; the field is focused after it settles. */
  get reveal(): ((destination: ProblemDestination) => unknown) | undefined { return this.#reveal.value; }
  set reveal(v: ((destination: ProblemDestination) => unknown) | undefined) {
    if (v !== undefined && typeof v !== "function") throw new TypeError("reveal must be a function");
    this.#reveal.value = v;
  }
  /** Where the last followed link came from. */
  get origin(): ProblemsOrigin | undefined { return this.#origin; }
  /** Whether the surface's own action may send again: false while the outcome is unknown and unchecked. */
  get canRetry(): boolean { return this.#view()?.canRetry ?? true; }

  /** Problems per destination id, for marking steps or tabs. */
  marks(): ReadonlyMap<string, number> {
    const counts = new Map<string, number>();
    for (const claim of this.#view()?.claimed ?? []) if (claim.destination) counts.set(claim.destination.id, (counts.get(claim.destination.id) ?? 0) + 1);
    return counts;
  }

  /** Reveals the destination the last followed link came from. */
  async returnTo(): Promise<boolean> {
    const origin = this.#origin;
    if (!origin) return false;
    this.#origin = undefined;
    await this.#reveal.peek()?.(origin.destination);
    return true;
  }

  /** Hides the current outcome until the next one. */
  dismiss(): void { this.#dismissed.value = this.#current(); }

  override connectedCallback(): void {
    super.connectedCallback();
    // One announcement and one focus move per outcome.
    const stop = effect(() => {
      const current = this.#current();
      if (!current || current === this.#announced) return;
      this.#announced = current;
      this.#copied.value = false;
      const view = this.#view();
      if (view) this.emit<ProblemsChangeDetail>("problems-change", { outcome: failedOutcome(current)?.outcome, canRetry: view.canRetry });
      if (this.#autoFocus.peek()) requestAnimationFrame(() => this.#focusAfterFailure());
    });
    this.onDisconnect(stop);
  }

  #current(): WriteOutcome | WriteRun | undefined {
    return this.#outcome.value ?? this.#model.value?.outcome.value;
  }

  #view(): ProblemsView | undefined {
    const current = this.#current();
    if (!current || current === this.#dismissed.value) return undefined;
    const model = this.#model.value;
    const usesModel = this.#outcome.value === undefined;
    const view = problemsView(failedOutcome(current), {
      destinations: validateDestinations(this.#destinations.value()),
      aliases: this.#aliases.value,
      personal: this.#personal.value,
      actions: this.#actions.value,
      rendered: name => !!this.#field(name),
      label: name => model?.type.field(name)?.title || this.#labelOf(name) || name,
      ...(usesModel && model ? { fieldErrors: model.errors.value } : {}),
      messages: messagesOf(this),
      wording: this.#wording.value,
    });
    if (view?.hidden.length && !this.#warned.has(current)) {
      this.#warned.add(current);
      for (const p of view.hidden) console.warn(`aster: server error ${p.target ? `for "${p.target}" ` : ""}is not shown to the person: ${p.message}`);
    }
    return view;
  }

  /** A rendered field for `name` in this surface's document or shadow root. */
  #field(name: string): HTMLElement | undefined {
    // Inside a form, only that form's fields: another form on the page may use the same names.
    const root: ParentNode = this.closest("aster-form") ?? this.getRootNode() as Document | ShadowRoot;
    return [...root.querySelectorAll<HTMLElement>(`[data-field="${CSS.escape(name)}"]`)].find(el => !el.closest("[hidden], [inert]") && el.getClientRects().length > 0);
  }

  /** A field's accessible name in the layout, for layouts without a model's metadata. */
  #labelOf(name: string): string | undefined {
    const root: ParentNode = this.closest("aster-form") ?? this.getRootNode() as Document | ShadowRoot;
    const field = root.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`);
    if (!field) return undefined;
    const control = field.matches("input, textarea, select") ? field as HTMLInputElement : field.querySelector<HTMLInputElement>("input, textarea, select");
    return field.getAttribute("aria-label") ?? control?.getAttribute("aria-label") ?? control?.labels?.[0]?.textContent?.trim() ?? (field as HTMLElement & { label?: string }).label ?? undefined;
  }

  #focusAfterFailure(): void {
    const view = this.#view();
    if (!view) return;
    // A live change must never take focus from a control being edited.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches("input:not([type=hidden]), textarea, select, [contenteditable], [role=combobox]")) return;
    const only = view.claimed.length === 1 && !view.notes.length ? view.claimed[0]! : undefined;
    if (only && this.#focusField(only.field)) return;
    this.querySelector<HTMLElement>(".aster-problems-heading")?.focus();
  }

  #focusField(name: string): boolean {
    const field = this.#field(name);
    if (!field) return false;
    const section = field.closest<HTMLElement & { open: boolean }>("aster-section");
    if (section && !section.open) section.open = true;
    const target = field.matches(FOCUSABLE) ? field : field.querySelector<HTMLElement>(FOCUSABLE) ?? field;
    target.focus();
    return field.contains(document.activeElement);
  }

  async #follow(claim: ClaimedProblem): Promise<void> {
    if (claim.destination) {
      this.#origin = { destination: claim.destination, field: claim.field };
      await this.#reveal.peek()?.(claim.destination);
    }
    // The revealed field connects when its destination renders; wait for it, a frame at a time.
    for (let frame = 0; frame < 30; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (this.#focusField(claim.field)) return;
    }
  }

  async #copy(reference: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(reference);
      this.#copied.value = true;
    } catch {
      this.#copied.value = false;
    }
  }

  protected render(): View {
    const view = this.#view();
    if (!view) return nothing;
    const text = (key: keyof typeof OUTCOME_TEXT.defaults, params?: Readonly<Record<string, string | number>>) => OUTCOME_TEXT.text(this, key, params);
    const link = (c: ClaimedProblem) => html`<li><button type="button" @click=${() => void this.#follow(c)}>${c.destination
      ? text("inDestination", { destination: c.destination.label, field: c.label }) : c.label}: ${c.message}</button></li>`;
    const actions = this.#actions.value;
    return html`<div class="aster-problems-surface" role="alert">
      <p class="aster-problems-heading" tabindex="-1">${view.heading}</p>
      ${view.body ? html`<p class="aster-problems-body">${view.body}</p>` : nothing}
      ${view.claimed.length || view.notes.length ? html`<ul>${view.claimed.map(link)}${view.notes.map(note => html`<li>${note}</li>`)}</ul>` : nothing}
      ${view.reference || view.check || view.signIn ? html`<div class="aster-problems-actions">
        ${view.check ? html`<button type="button" class="aster-button" @click=${() => actions.check?.()}>${text("checkStatus")}</button>` : nothing}
        ${view.signIn ? html`<button type="button" class="aster-button" @click=${() => actions.signIn?.()}>${text("signIn")}</button>` : nothing}
        ${view.reference ? html`<span class="aster-problems-ref"><span class="aster-problems-reference">${text("reference", { reference: view.reference })}</span>
          <button type="button" class="aster-button" @click=${() => void this.#copy(view.reference!)}>${text(this.#copied.value ? "referenceCopied" : "copyReference")}</button></span>` : nothing}
      </div>` : nothing}
    </div>`;
  }
}

define("aster-problems", Problems);
