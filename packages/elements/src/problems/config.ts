import type { Messages, Problem, WriteOutcome, WriteRun } from "@getaster/data";
import { defineMessages } from "../messages/messages.ts";

/**
 * Default wording for save outcomes. Applications override any key through
 * their messages.
 */
export const OUTCOME_TEXT = defineMessages("aster.outcome", {
  attentionOne: "Check 1 problem before saving.",
  attention: "Check {count} problems before saving.",
  notSaved: "We couldn’t save your changes.",
  notDone: "We couldn’t complete the action.",
  ourSide: "Something went wrong on our side.",
  busy: "The service is busy or unavailable. Try again shortly.",
  elsewhere: "The service reported a problem with something that isn’t shown here.",
  unexplained: "The service reported a problem without saying what to change. Ask for help if you can’t see why.",
  quoteReference: "If it happens again, quote this reference.",
  unconfirmed: "We couldn’t confirm whether your changes were saved. Check before trying again.",
  unconfirmedAction: "We couldn’t confirm whether the action finished. Check before trying again.",
  partial: "Only some of your changes were saved. Check the record before changing it again.",
  partialAction: "Only part of the action was completed. Check before trying again.",
  externalEffects: "It may already have had effects elsewhere, such as messages sent.",
  externalOnly: "It may already have had effects elsewhere, such as messages sent. Check them before trying again.",
  signedOut: "Sign in again to continue.",
  forbidden: "You don’t have access to do this.",
  savedStale: "Saved, but we couldn’t load the updated record.",
  doneStale: "Done, but we couldn’t load the updated record.",
  conflict: "Your {record} was changed by someone else. Reload it to see the changes.",
  gone: "Your {record} no longer exists.",
  goneAction: "Something this action needs couldn’t be found. Reload and try again.",
  notRunOne: "The next step wasn’t attempted.",
  notRun: "The next {count} steps weren’t attempted.",
  reference: "Reference {reference}",
  copyReference: "Copy reference",
  referenceCopied: "Reference copied",
  checkStatus: "Check status",
  signIn: "Sign in",
  dismiss: "Dismiss",
  inDestination: "{destination} · {field}",
  removeFailed: "Couldn’t delete it.",
  removeFailedBecause: "Couldn’t delete it: {message}",
  removeUnconfirmed: "We couldn’t confirm whether it was deleted. Reload to check.",
  removeChanged: "It was changed by someone else. Reload to see the changes.",
  removeGone: "It was already deleted. Reload to see the list.",
  removeForbidden: "You don’t have access to delete it.",
  removeSignedOut: "Sign in again to delete it.",
});

/** A place in the layout that holds fields: a step, tab or section. */
export interface ProblemDestination {
  readonly id: string;
  readonly label: string;
  /** The fields it holds now. */
  readonly fields: readonly string[];
}

/** Recovery the application can perform, offered when the outcome calls for it. */
export interface ProblemActions {
  /** Looks up whether an uncertain write took effect. Offered while the outcome is unknown. */
  readonly check?: () => unknown;
  /** Starts signing in again. Offered when sign-in has ended. */
  readonly signIn?: () => unknown;
}

/** One problem the person can fix, with where it is. */
export interface ClaimedProblem {
  readonly field: string;
  readonly label: string;
  readonly message: string;
  readonly destination?: ProblemDestination;
}

/** What the action surface says and offers for one outcome. */
export interface ProblemsView {
  readonly heading: string;
  readonly body?: string;
  readonly claimed: readonly ClaimedProblem[];
  /** Messages shown as written though no field takes them: only codes on the `personal` list. */
  readonly notes: readonly string[];
  readonly reference?: string;
  readonly check: boolean;
  readonly signIn: boolean;
  /** Whether the surface's own action may send again. */
  readonly canRetry: boolean;
  /** Problems nobody shows, for the development warning. */
  readonly hidden: readonly Problem[];
}

/** What the view needs to know about the layout. */
export interface ProblemsLayout {
  readonly destinations: readonly ProblemDestination[];
  readonly aliases: Readonly<Record<string, string>>;
  readonly personal: readonly string[] | "all";
  readonly actions: ProblemActions;
  /** Whether a field the person can edit is rendered for `name`. */
  readonly rendered: (name: string) => boolean;
  readonly label: (name: string) => string;
  /** Field messages already routed to editable fields, such as an EditModel's `errors`. */
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly messages?: Messages | undefined;
  /** `"action"` words the outcome as an action rather than a save. Default `"save"`. */
  readonly wording?: "save" | "action";
}

/** The failed write of a run, with the label of the record it wrote, or a single outcome. */
export function failedOutcome(outcome: WriteOutcome | WriteRun | undefined): { outcome: WriteOutcome; record?: string; notRun: number } | undefined {
  if (!outcome) return undefined;
  if (!("steps" in outcome)) return { outcome, notRun: 0 };
  if (outcome.ok || outcome.failedAt === undefined) return undefined;
  const step = outcome.steps[outcome.failedAt]!;
  if (step.state !== "failed") return undefined;
  const notRun = outcome.steps.filter(s => s.state === "not-run").length;
  return { outcome: step.outcome, ...(step.record !== undefined ? { record: step.record } : {}), notRun };
}

/** What to say about messages kept from the person: that there is a problem, and whether it is on this page, never what the server wrote. */
function guidance(outcome: WriteOutcome, hidden: readonly Problem[], messages?: Messages): string | undefined {
  // With details, the first message only sums them up.
  const own = hidden.filter(p => p.reach !== "none" || outcome.problems.length === 1 || p !== outcome.problems[0]);
  return own.length ? OUTCOME_TEXT.in(messages, own.some(p => p.reach !== "none") ? "elsewhere" : "unexplained") : undefined;
}

const SAFE_RETRY: ReadonlySet<WriteOutcome["retry"]> = new Set(["safe", "after-fix", "later"]);

/**
 * Decides the heading, the links and the actions for an outcome. A problem is
 * claimed when a rendered, editable field takes it; a message nobody claims is
 * shown as written only when its code is on the `personal` list.
 */
export function problemsView(found: ReturnType<typeof failedOutcome>, layout: ProblemsLayout): ProblemsView | undefined {
  if (!found) return undefined;
  const { outcome, record, notRun } = found;
  const text = (key: keyof typeof OUTCOME_TEXT.defaults, params?: Readonly<Record<string, string | number>>) => OUTCOME_TEXT.in(layout.messages, key, params);
  const destinationOf = (field: string) => layout.destinations.find(d => d.fields.includes(field));
  const claimed: ClaimedProblem[] = [];
  const claim = (field: string, message: string) => {
    if (claimed.some(c => c.field === field && c.message === message)) return;
    const destination = destinationOf(field);
    claimed.push({ field, label: layout.label(field), message, ...(destination ? { destination } : {}) });
  };
  for (const [field, list] of Object.entries(layout.fieldErrors ?? {})) {
    if (layout.rendered(field) || destinationOf(field)) for (const message of list) claim(field, message);
  }
  const notes: string[] = [], hidden: Problem[] = [];
  const listed = (code: string | undefined) => layout.personal === "all" || (code !== undefined && layout.personal.includes(code));
  const personal = (p: Problem) => listed(p.code ?? outcome.code);
  for (const problem of outcome.problems) {
    // An alias names the field a person edits for a server target that isn't one, such as a derived value.
    const aliased = problem.target !== undefined ? layout.aliases[problem.target] : undefined;
    const target = aliased ?? (problem.reach === "editable" ? problem.field : undefined);
    if (target !== undefined && (layout.rendered(target) || destinationOf(target))) {
      claim(target, problem.message);
      continue;
    }
    if (claimed.some(c => c.message === problem.message)) continue;
    if (personal(problem)) notes.push(problem.message);
    else hidden.push(problem);
  }
  // Claimed problems in destination order, then in field order within each.
  const order = (c: ClaimedProblem) => c.destination ? layout.destinations.indexOf(c.destination) : layout.destinations.length;
  const fieldOrder = (c: ClaimedProblem) => c.destination ? c.destination.fields.indexOf(c.field) : 0;
  claimed.sort((a, b) => order(a) - order(b) || fieldOrder(a) - fieldOrder(b));

  const reference = outcome.reference;
  const label = record ?? "record";
  let heading: string, body: string | undefined;
  const action = layout.wording === "action";
  const quote = reference ? text("quoteReference") : undefined;
  // Only proof that the write didn't apply may say it wasn't saved; anything else unproven says so.
  const unproven = outcome.applied === "unknown";
  if (outcome.applied === "yes") heading = text(action ? "doneStale" : "savedStale");
  else if (outcome.applied === "partial") heading = text(action ? "partialAction" : "partial");
  // The service rolled back every database change, so the record is as it was; only effects elsewhere are in doubt.
  else if (outcome.databaseRolledBack) heading = text(action ? "notDone" : "notSaved");
  else switch (outcome.category) {
    case "input":
      if (claimed.length) heading = claimed.length === 1 ? text("attentionOne") : text("attention", { count: claimed.length });
      else heading = unproven ? text(action ? "unconfirmedAction" : "unconfirmed") : text(action ? "notDone" : "notSaved");
      body = [guidance(outcome, hidden, layout.messages), claimed.length || unproven ? undefined : quote].filter(Boolean).join(" ") || undefined;
      break;
    case "server":
      if (unproven) heading = text(action ? "unconfirmedAction" : "unconfirmed");
      else { heading = text(action ? "notDone" : "notSaved"); body = [text("ourSide"), quote].filter(Boolean).join(" "); }
      break;
    case "limit": case "unavailable": case "dependency":
      if (unproven) heading = text(action ? "unconfirmedAction" : "unconfirmed");
      else { heading = text(action ? "notDone" : "notSaved"); body = text("busy"); }
      break;
    case "unknown":
      heading = text(action ? "unconfirmedAction" : "unconfirmed");
      break;
    case "signed-out": heading = text("signedOut"); break;
    case "forbidden": heading = notes.shift() ?? text("forbidden"); break;
    case "conflict": heading = text("conflict", { record: label }); break;
    // An action's 404 may name anything it refers to, not the record shown, so it doesn't say which.
    case "gone": heading = !action ? text("gone", { record: label }) : unproven ? text("unconfirmedAction") : text("goneAction"); break;
  }
  // Effects outside the service are named whatever the heading, since checking the record can't reveal them.
  if (outcome.externalEffects) {
    const effects = text(outcome.databaseRolledBack ? "externalOnly" : "externalEffects");
    body = body ? `${effects} ${body}` : effects;
  }
  // Steps after the failed one didn't run, whatever became of that one.
  if (notRun) {
    const skipped = notRun === 1 ? text("notRunOne") : text("notRun", { count: notRun });
    body = body ? `${body} ${skipped}` : skipped;
  }
  return {
    heading, ...(body !== undefined ? { body } : {}), claimed, notes, ...(reference !== undefined ? { reference } : {}),
    check: (outcome.retry === "check-first" || outcome.applied === "partial") && !!layout.actions.check,
    signIn: outcome.category === "signed-out" && !!layout.actions.signIn,
    canRetry: SAFE_RETRY.has(outcome.retry),
    hidden,
  };
}

const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));

export function validateDestinations(value: unknown): readonly ProblemDestination[] {
  if (!Array.isArray(value)) throw new TypeError("destinations must return an array");
  const ids = new Set<string>();
  for (const [i, d] of value.entries()) {
    if (!plain(d) || typeof d["id"] !== "string" || !d["id"] || typeof d["label"] !== "string") throw new TypeError(`destinations[${i}] must have an id and a label`);
    if (!Array.isArray(d["fields"]) || d["fields"].some(f => typeof f !== "string")) throw new TypeError(`destinations[${i}].fields must be field names`);
    if (ids.has(d["id"])) throw new TypeError(`destinations[${i}].id '${d["id"]}' is used twice`);
    ids.add(d["id"]);
  }
  return value as readonly ProblemDestination[];
}

export function validateAliases(value: unknown): Readonly<Record<string, string>> {
  if (!plain(value)) throw new TypeError("aliases must be a plain object");
  for (const [k, v] of Object.entries(value)) if (typeof v !== "string" || !v) throw new TypeError(`aliases.${k} must be a field name`);
  return Object.freeze({ ...value }) as Readonly<Record<string, string>>;
}

export function validatePersonal(value: unknown): readonly string[] | "all" {
  if (value === "all") return value;
  if (!Array.isArray(value) || value.some(v => typeof v !== "string" || !v)) throw new TypeError('personal must be a list of server codes, or "all"');
  return Object.freeze([...value]);
}

export function validateActions(value: unknown): ProblemActions {
  if (!plain(value)) throw new TypeError("actions must be a plain object");
  for (const [k, v] of Object.entries(value)) {
    if (k !== "check" && k !== "signIn") throw new TypeError(`actions.${k} is not an action; use check or signIn`);
    if (typeof v !== "function") throw new TypeError(`actions.${k} must be a function`);
  }
  return Object.freeze({ ...value }) as ProblemActions;
}

/**
 * A failed deletion in words: the server's text only when its code is
 * personal, otherwise what kind of failure it was.
 */
export function removalMessage(outcome: WriteOutcome, personal: readonly string[] | "all", messages?: Messages): string {
  const text = (key: keyof typeof OUTCOME_TEXT.defaults, params?: Readonly<Record<string, string | number>>) => OUTCOME_TEXT.in(messages, key, params);
  const listed = (code: string | undefined) => personal === "all" || (code !== undefined && personal.includes(code));
  // Only proof that the deletion didn't apply may say it wasn't deleted.
  const refused = outcome.applied === "no";
  const own = outcome.problems.find(p => listed(p.code ?? outcome.code));
  if (own) return refused ? text("removeFailedBecause", { message: own.message }) : own.message;
  switch (outcome.category) {
    case "conflict": return text("removeChanged");
    case "gone": return text("removeGone");
    case "forbidden": return text("removeForbidden");
    case "signed-out": return text("removeSignedOut");
  }
  if (!refused) return text("removeUnconfirmed");
  const reason = outcome.category === "limit" || outcome.category === "unavailable" || outcome.category === "dependency" ? text("busy")
    : outcome.category === "input" ? guidance(outcome, outcome.problems, messages) ?? text("unexplained") : text("ourSide");
  return `${text("removeFailed")} ${reason}`;
}
