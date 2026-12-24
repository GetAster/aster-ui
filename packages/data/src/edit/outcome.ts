import type { EntityType } from "../schema/model.ts";
import { ODataError, UnconfirmedWriteError } from "../odata/errors.ts";
import { NetworkError } from "../transport.ts";
import { AuthenticationError } from "../authentication-error.ts";

/** Where a problem's target leads on the record, or why it leads nowhere a person can fix. */
export type ProblemReach = "editable" | "read-only" | "computed" | "key" | "not-a-property" | "none";

/** One message a failed write carried. Elements decide whether and where to show it. */
export interface Problem {
  /** The server's text, or the client's when no answer came. */
  readonly message: string;
  /** The detail code, for message catalogs. */
  readonly code?: string;
  readonly params?: Readonly<Record<string, unknown>>;
  /** The server's target, verbatim. */
  readonly target?: string;
  /** The field the target names on the record, when it names one. */
  readonly field?: string;
  readonly reach: ProblemReach;
}

/** What a failed or uncertain write reports. Plain data; no wording decisions. */
export interface WriteOutcome {
  /**
   * Whether the write took effect, as far as the client can know. `"partial"`:
   * the service kept some of it, so sending it again could repeat what was
   * kept; reconcile instead.
   */
  readonly applied: "no" | "yes" | "unknown" | "partial";
  readonly category:
    | "input"
    | "conflict"
    | "gone"
    | "signed-out"
    | "forbidden"
    | "limit"
    | "unavailable"
    | "dependency"
    | "server"
    | "unknown";
  /** When sending again cannot create a duplicate or repeat an effect. */
  readonly retry: "safe" | "after-fix" | "after-sign-in" | "later" | "check-first" | "no";
  /** The service's reference for the request; only when an answer carried one. */
  readonly reference?: string;
  readonly status?: number;
  readonly code?: string;
  /** Every message the failure carried, each once. */
  readonly problems: readonly Problem[];
  /**
   * The service ran code that may have had effects outside its databases,
   * such as mail sent or another system called. Possible, not confirmed:
   * check them before acting again.
   */
  readonly externalEffects?: true;
  /** With `externalEffects`: every database change was rolled back, so only those effects need checking. */
  readonly databaseRolledBack?: true;
  /**
   * The service refused with a well-formed OData error that states no
   * outcome: a validation refusal (400, 422). `applied`
   * stays `"unknown"`, but the person may correct the values and send again
   * deliberately; nothing is sent again on its own.
   */
  readonly correctable?: true;
}

/** Whether a field can take a correction, as the record's edit state sees it. */
export type Editable = (field: string) => boolean;

/**
 * The outcome of a write that threw `error`. Only a 2xx other than 202, a
 * request that was never sent, or the service saying nothing was applied
 * settles that it didn't take effect; the service saying some of it was kept
 * is `"partial"`; every other failure is `applied: "unknown"`.
 */
export function writeOutcome(error: unknown, type: EntityType | undefined, editable: Editable = () => true, aliases: Readonly<Record<string, string>> = {}): WriteOutcome {
  if (error instanceof UnconfirmedWriteError) {
    const read = writeOutcome(error.cause, type, editable, aliases);
    return { ...read, applied: "yes", retry: "no" };
  }
  // Every attempt this request made was refused for its credentials: a 401 means it wasn't applied (RFC 9110, 15.5.2).
  if (error instanceof AuthenticationError) {
    const refused = error.status === 401;
    return { applied: refused ? "no" : "unknown", category: "signed-out", retry: refused ? "after-sign-in" : "check-first",
      ...(error.status !== undefined ? { status: error.status } : {}), problems: [{ message: error.message, reach: "none" }] };
  }
  if (error instanceof NetworkError) {
    const problems = [{ message: error.message, reach: "none" as const }];
    return error.sent
      ? { applied: "unknown", category: "unknown", retry: "check-first", problems }
      : { applied: "no", category: "unavailable", retry: "safe", problems };
  }
  if (!(error instanceof ODataError)) {
    const message = error instanceof Error ? error.message : String(error);
    return { applied: "unknown", category: "server", retry: "check-first", problems: [{ message, reach: "none" }] };
  }
  // A 202 is queued work that may still fail; every other 2xx took effect. A 401 refused the request unapplied (RFC 9110, 15.5.2), unless the service says otherwise.
  const applied: WriteOutcome["applied"] = error.status === 202 ? "unknown" : error.status >= 200 && error.status < 300 ? "yes"
    : error.outcome === "partial" ? "partial" : error.notApplied || (error.status === 401 && error.outcome === undefined) ? "no" : "unknown";
  const category = categoryOf(error);
  return {
    applied,
    category,
    // The service can't do what was asked (501): the same request won't succeed later either.
    retry: applied === "yes" || applied === "partial" ? "no" : applied === "unknown" ? "check-first" : error.status === 501 ? "no" : retryAfter(category),
    ...(error.reference !== undefined ? { reference: error.reference } : {}),
    ...(error.status > 0 ? { status: error.status } : {}),
    ...(error.externalEffects ? { externalEffects: true as const } : {}),
    ...(error.databaseRolledBack ? { databaseRolledBack: true as const } : {}),
    ...(applied === "unknown" && correctable(error) ? { correctable: true as const } : {}),
    code: error.code,
    problems: problemsOf(error, type, editable, aliases),
  };
}

/**
 * The outcome of retrying after `earlier`, which may have taken effect: a
 * refusal of the retry says nothing about the earlier write, so it stays as
 * uncertain as it was until a save succeeds, and possible external effects
 * stay reported.
 */
export function afterEarlier(earlier: WriteOutcome | undefined, next: WriteOutcome): WriteOutcome {
  if (!unresolved(earlier)) return next;
  // After a correctable refusal the person may keep correcting, but a later refusal still can't prove the earlier one had no effect.
  if (earlier.correctable) return next.applied === "no" ? { ...next, applied: "unknown", retry: "check-first", correctable: true } : next;
  const effects = earlier.externalEffects || next.externalEffects ? { externalEffects: true as const } : {};
  const { correctable: _, ...later } = next;
  if (next.applied === "no" || next.correctable) return { ...later, applied: earlier.applied, retry: earlier.retry, ...effects };
  if (next.applied === "unknown" && earlier.applied === "partial") return { ...later, applied: "partial", retry: "no", ...effects };
  return { ...later, ...effects };
}

/**
 * Whether a refused write may be sent again without asking: the service said
 * nothing was applied, or it is a 412 to a request sent with `If-Match` that
 * states no outcome at all (a failed precondition means the method wasn't
 * performed, RFC 9110 13.1.1). Never with possible external effects, any
 * other stated outcome, or an earlier attempt that is unsettled.
 */
export function safeToResend(error: ODataError, earlier: WriteOutcome | undefined, conditional: boolean): boolean {
  if (unresolved(earlier) || error.externalEffects) return false;
  return error.notApplied || (conditional && error.status === 412 && error.outcome === undefined);
}

/** A write that may have taken effect, in whole or in part, and isn't settled yet. */
export function unresolved(outcome: WriteOutcome | undefined): outcome is WriteOutcome {
  return outcome?.applied === "unknown" || outcome?.applied === "partial";
}

/**
 * A refusal the person can correct, though the service didn't say nothing was
 * applied: a well-formed OData error on 400 or 422 whose code is the
 * contract's validation code, with no stated outcome and no possible external
 * effects. Any other code proves nothing, however well formed.
 * A 409 isn't one: unmarked, it may be the duplicate of an earlier attempt.
 */
function correctable(error: ODataError): boolean {
  return (error.status === 400 || error.status === 422) && error.wellFormed && error.code === "ValidationFailed"
    && error.outcome === undefined && !error.externalEffects;
}

function categoryOf(error: ODataError): WriteOutcome["category"] {
  if (error.status === 0) return error.cause instanceof NetworkError ? "unavailable" : "server";
  if (error.status === 202) return "unknown";
  if (error.status < 300) return "server";
  switch (error.status) {
    case 400:
    case 409:
    case 422:
      return "input";
    case 401:
      return "signed-out";
    case 403:
      return "forbidden";
    case 404:
    case 410:
      return "gone";
    case 412:
    case 428:
      return "conflict";
    case 413:
    case 429:
    case 507:
      return "limit";
    case 502:
      return "dependency";
    case 503:
      return error.code.startsWith("Dependency") ? "dependency" : "unavailable";
    case 504:
      return "unavailable";
    default:
      return error.status < 500 ? "input" : "server";
  }
}

function retryAfter(category: WriteOutcome["category"]): WriteOutcome["retry"] {
  switch (category) {
    case "input":
    case "conflict":
      return "after-fix";
    case "signed-out":
      return "after-sign-in";
    case "forbidden":
    case "gone":
      return "no";
    default:
      return "later";
  }
}

function problemsOf(error: ODataError, type: EntityType | undefined, editable: Editable, aliases: Readonly<Record<string, string>>): Problem[] {
  const seen = new Set<string>();
  const out: Problem[] = [];
  const add = (message: string, target: string | undefined, code?: string, params?: Readonly<Record<string, unknown>>) => {
    const id = `${target ?? ""}\u0000${message}`;
    if (message === "" || seen.has(id)) return;
    seen.add(id);
    out.push({
      message,
      ...(code ? { code } : {}),
      ...(params ? { params } : {}),
      ...(target !== undefined ? { target } : {}),
      ...reachOf(onRecord(target, error.binding), type, editable, aliases),
    });
  };
  add(error.message, error.target, error.code);
  for (const d of error.details) add(d.message, d.target, d.code || undefined, d.params);
  return out;
}

/** A bound action's error may put its own name for the record before the property: `in/BeginDate`. */
function onRecord(target: string | undefined, binding: string | undefined): string | undefined {
  return binding !== undefined && target?.startsWith(`${binding}/`) ? target.slice(binding.length + 1) : target;
}

/** `aliases` renames a target's first segment to the field it stands for, such as an action parameter named differently from the form's field. */
function reachOf(target: string | undefined, type: EntityType | undefined, editable: Editable, aliases: Readonly<Record<string, string>>): { field?: string; reach: ProblemReach } {
  if (target === undefined || target === "") return { reach: "none" };
  const first = target.split(/[/([]/, 1)[0]!;
  const root = Object.hasOwn(aliases, first) ? aliases[first]! : first;
  if (!type) return { reach: "not-a-property" };
  if (type.navigation(root)) return { field: root, reach: "editable" };
  const field = type.field(root);
  if (!field) return { reach: "not-a-property" };
  if (field.computed) return { field: root, reach: "computed" };
  if (editable(root)) return { field: root, reach: "editable" };
  return { field: root, reach: type.key.includes(root) ? "key" : "read-only" };
}
