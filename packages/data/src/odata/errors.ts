/** One problem in a failed request. `message` is the server's and is what's shown; `code` and `params` are stable, for localising it. */
export interface ErrorDetail {
  readonly code: string;
  readonly message: string;
  /** A property path, when the detail is about one field. */
  readonly target?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

/** A failed OData request, with the service's error object when it sent one. */
export class ODataError extends Error {
  readonly status: number;
  readonly code: string;
  readonly target: string | undefined;
  readonly details: readonly ErrorDetail[];
  /** The current ETag the server sent with a 412. */
  readonly etag: string | undefined;
  /**
   * The service's reference for this request, for support: the
   * `X-Aster-Operation-Id` header, else the error's `@AsterData.OperationId`.
   * Absent when no answer carried one.
   */
  readonly reference: string | undefined;
  /**
   * What the service said became of the write, as far as it knows:
   * `"not-applied"` when nothing took effect, `"partial"` when some of it did,
   * `"unknown"` when it can't tell. `undefined` when the answer said nothing
   * the client can rely on. Client refusals before sending (`status` 0, or a
   * version check made locally) are `"not-applied"`.
   */
  readonly outcome: ServiceOutcome | undefined;
  /** Known not to have taken effect: `outcome` is `"not-applied"`. */
  readonly notApplied: boolean;
  /** The service ran code that may have had effects outside its databases; possible, not confirmed. */
  readonly externalEffects: boolean;
  /** With `externalEffects`: every database change was rolled back, so only those effects need checking. */
  readonly databaseRolledBack: boolean;
  /** The answer was an OData error object with a string `code` and `message`, both with text: its shape only, not a page or a shape the client patched up. */
  readonly wellFormed: boolean;

  constructor(
    status: number,
    code: string,
    message: string,
    details: readonly ErrorDetail[] = [],
    target?: string,
    etag?: string,
    extra: {
      readonly reference?: string | undefined;
      readonly notApplied?: boolean;
      readonly outcome?: ServiceOutcome | undefined;
      readonly externalEffects?: boolean;
      readonly databaseRolledBack?: boolean;
      readonly wellFormed?: boolean;
    } = {},
  ) {
    super(message);
    this.name = "ODataError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.target = target;
    this.etag = etag;
    this.reference = extra.reference;
    this.outcome = extra.outcome ?? ((extra.notApplied ?? status === 0) ? "not-applied" : undefined);
    this.notApplied = this.outcome === "not-applied";
    this.externalEffects = extra.externalEffects ?? false;
    this.databaseRolledBack = this.externalEffects && (extra.databaseRolledBack ?? false);
    this.wellFormed = extra.wellFormed ?? false;
  }

  /** Someone changed the record since it was read (412). */
  get isConflict(): boolean {
    return this.status === 412;
  }

  /** The key is already taken (409). */
  get isDuplicate(): boolean {
    return this.status === 409;
  }

  /**
   * Detail messages by property path. Details without a target are left out.
   * An error with no details but a top-level target, such as a 403 for a
   * property the caller may not set, reports its own message for that target.
   */
  fieldErrors(): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const d of this.details) {
      if (d.target) (out[d.target] ??= []).push(d.message);
    }
    if (this.details.length === 0 && this.target) out[this.target] = [this.message];
    return out;
  }
}

/** What a service says became of a write it failed. */
export type ServiceOutcome = "not-applied" | "unknown" | "partial";

/**
 * The outcome an error object states. `@AsterData.Outcome` decides; the older
 * `@AsterData.NotApplied: true` counts only when it is absent. A value the
 * client doesn't know, a signal that contradicts another, or "not applied" on
 * a status that can't mean it (only a 4xx, a 503, or with an explicit Outcome
 * a 501 or a 507 `ResponseTooLarge` can) is `"unknown"`: no
 * malformed answer may make a resend look safe.
 */
export function statedOutcome(status: number, e: Record<string, unknown>): Pick<ODataError, "outcome" | "externalEffects" | "databaseRolledBack"> {
  const stated = e["@AsterData.Outcome"], legacy = e["@AsterData.NotApplied"];
  const externalEffects = e["@AsterData.ExternalEffects"] === true;
  let outcome: ServiceOutcome | undefined =
    stated === undefined ? (legacy === true ? "not-applied" : legacy === undefined ? undefined : "unknown")
    : stated === "NotApplied" ? "not-applied" : stated === "Partial" ? "partial" : "unknown";
  // A 501 (a request refused before it ran) and a 507 ResponseTooLarge (a batch member skipped) are refusals only when Outcome says so.
  const refusal = (status >= 400 && status < 500) || status === 503
    || (stated === "NotApplied" && (status === 501 || (status === 507 && e.code === "ResponseTooLarge")));
  if (outcome === "not-applied" && (!refusal || (legacy !== undefined && legacy !== true))) outcome = "unknown";
  // Possible effects elsewhere go only with an uncertain outcome; beside any other they are a contradiction.
  if (externalEffects && outcome !== "partial") outcome = "unknown";
  return { outcome, externalEffects, databaseRolledBack: externalEffects && outcome === "unknown" && e["@AsterData.DatabaseRolledBack"] === true };
}

/** The error a non-2xx answer describes. `reference` is the answer's `X-Aster-Operation-Id`, which wins over the body's annotation. */
export function errorFromResponse(status: number, body: string, etag?: string, reference?: string): ODataError {
  try {
    const parsed = JSON.parse(body) as { error?: Record<string, unknown> };
    const e = parsed.error;
    if (e && typeof e === "object") {
      const details = Array.isArray(e.details)
        ? (e.details as Record<string, unknown>[]).map((d) => ({
            code: String(d.code ?? ""),
            message: String(d.message ?? ""),
            ...(typeof d.target === "string" ? { target: d.target } : {}),
            ...(typeof d.params === "object" && d.params !== null && !Array.isArray(d.params) ? { params: d.params as Record<string, unknown> } : {}),
          }))
        : [];
      return new ODataError(
        status,
        String(e.code ?? status),
        String(e.message ?? `Request failed with status ${status}`),
        details,
        typeof e.target === "string" ? e.target : undefined,
        etag,
        {
          reference: reference ?? (typeof e["@AsterData.OperationId"] === "string" ? e["@AsterData.OperationId"] : undefined),
          ...statedOutcome(status, e),
          wellFormed: shaped(e.code, e.message),
        },
      );
    }
  } catch {
    // Not JSON: fall through to a generic error.
  }
  return new ODataError(status, String(status), `Request failed with status ${status}`, [], undefined, etag, { reference });
}

/**
 * The service accepted a write but the record could not be read back. The
 * write is committed; `etag` is the new version when the answer named it.
 */
export class UnconfirmedWriteError extends Error {
  readonly etag: string | undefined;
  /** Where the service said the record is (`Location`, else `OData-EntityId`). */
  readonly location: string | undefined;
  constructor(cause: unknown, etag: string | undefined, location: string | undefined) {
    super("The write was accepted but the record could not be read back.", { cause });
    this.name = "UnconfirmedWriteError";
    this.etag = etag;
    this.location = location;
  }
}

/** The latest version of a record could not be confirmed, so nothing was sent. */
export function versionUnconfirmed(cause: unknown): ODataError {
  const error = new ODataError(0, "VersionUnconfirmed", "We could not confirm the latest version of this record. This operation was not sent. Try again or reload the record.");
  error.cause = cause;
  return error;
}

/** A 2xx answer whose body is not the one JSON object the format requires (cut off, or another JSON type); the whole response is in error. */
export function invalidResponse(status: number, reason: string, cause?: unknown): ODataError {
  const error = new ODataError(status, "InvalidResponse", `The service's answer could not be read: ${reason}.`);
  if (cause !== undefined) error.cause = cause;
  return error;
}

/** A 202 Accepted: the service queued the request instead of answering it, so whether it takes effect isn't known yet. */
export function accepted(reference?: string): ODataError {
  return new ODataError(202, "Accepted", "The service accepted this for later processing, so whether it took effect isn't known yet.", [], undefined, undefined, { reference });
}

/** An OData error object's shape: a string code and a string message, both with text. It says nothing about what the error means. */
function shaped(code: unknown, message: unknown): boolean {
  return typeof code === "string" && code.trim() !== "" && typeof message === "string" && message.trim() !== "";
}
