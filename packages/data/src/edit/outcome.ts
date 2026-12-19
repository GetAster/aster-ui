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
  /** Whether the write took effect, as far as the client can know. */
  readonly applied: "no" | "yes" | "unknown";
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
}

/** Whether a field can take a correction, as the record's edit state sees it. */
export type Editable = (field: string) => boolean;

/**
 * The outcome of a write that threw `error`. Only a 2xx other than 202, a
 * request that was never sent, or the service's `NotApplied` marker settles
 * whether it took effect; every other failure is `applied: "unknown"`.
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
  // A 202 is queued work that may still fail; every other 2xx took effect. A 401 refused the request unapplied (RFC 9110, 15.5.2).
  const applied = error.status === 202 ? "unknown" : error.status >= 200 && error.status < 300 ? "yes" : error.notApplied || error.status === 401 ? "no" : "unknown";
  const category = categoryOf(error);
  return {
    applied,
    category,
    retry: applied === "yes" ? "no" : applied === "unknown" ? "check-first" : retryAfter(category),
    ...(error.reference !== undefined ? { reference: error.reference } : {}),
    ...(error.status > 0 ? { status: error.status } : {}),
    code: error.code,
    problems: problemsOf(error, type, editable, aliases),
  };
}

/**
 * The outcome of retrying after `earlier`, which may have taken effect: a
 * refusal of the retry says nothing about the earlier write, so it stays
 * unknown until a save succeeds.
 */
export function afterEarlier(earlier: WriteOutcome | undefined, next: WriteOutcome): WriteOutcome {
  return earlier?.applied === "unknown" && next.applied === "no" ? { ...next, applied: "unknown", retry: "check-first" } : next;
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
      ...reachOf(target, type, editable, aliases),
    });
  };
  add(error.message, error.target, error.code);
  for (const d of error.details) add(d.message, d.target, d.code || undefined, d.params);
  return out;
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
