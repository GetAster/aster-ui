/**
 * How the OData source reaches a service. `fetch` to a real server, or an
 * in-process call into the mock OData service; the source can't tell which.
 */
export type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface ODataRequest {
  readonly method: Method;
  /**
   * Relative to the service root, without a leading slash:
   * `Projects?$filter=state%20eq%20'active'`, `Projects(3)`, `$metadata`.
   * Query values are percent-encoded.
   */
  readonly url: string;
  /** Header names in any case. */
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  /** Cancels this request, including any wait for authentication. */
  readonly signal?: AbortSignal;
}

export interface ODataResponse {
  readonly status: number;
  /** Header names lower-cased. */
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type Transport = (request: ODataRequest) => Promise<ODataResponse>;

/** Why a request never got an HTTP response. */
export type NetworkFailure = "unreachable" | "timeout";

/**
 * A request that produced no HTTP response: the host couldn't be reached, the
 * connection dropped, or the transport's timeout elapsed. `cause` is the
 * underlying error. A caller's abort is never a `NetworkError`.
 */
export class NetworkError extends Error {
  readonly reason: NetworkFailure;
  /**
   * Whether the request may have reached the service. `false` only when the
   * transport knows nothing left, so a write certainly didn't happen.
   */
  readonly sent: boolean;

  constructor(reason: NetworkFailure, message?: string, cause?: unknown, sent = true) {
    super(message ?? (reason === "timeout" ? "The request timed out" : "The service could not be reached"), { cause });
    this.name = "NetworkError";
    this.reason = reason;
    this.sent = sent;
  }
}

export interface FetchTransportOptions {
  /** Milliseconds a request may take, body included, before it fails with a `NetworkError` of reason `"timeout"`. */
  readonly timeout?: number;
}

/**
 * A transport over `fetch` to `serviceRoot`, with or without a trailing slash.
 * A failed `fetch` becomes a `NetworkError`; an abort through a signal stays an abort.
 * A failure is `sent: false` only when the browser reported itself offline
 * before the request: a dropped connection can't be told from one that was never made.
 */
export function fetchTransport(serviceRoot: string, init?: RequestInit, options: FetchTransportOptions = {}): Transport & { readonly serviceRoot: string } {
  const root = serviceRoot.replace(/\/+$/, "");
  const transport: Transport = async (request) => {
    const init2: RequestInit = { ...init, method: request.method };
    const merged = new Headers(init?.headers);
    for (const [name, value] of Object.entries(request.headers ?? {})) merged.set(name, value);
    init2.headers = merged;
    const callers = [init?.signal, request.signal].filter((s): s is AbortSignal => s != null);
    const timer = options.timeout === undefined ? undefined : AbortSignal.timeout(options.timeout);
    const signals = timer ? [...callers, timer] : callers;
    if (signals.length) init2.signal = signals.length === 1 ? signals[0]! : AbortSignal.any(signals);
    if (request.body !== undefined) init2.body = request.body;
    // A browser that knows it is offline fails the fetch without sending; any other failure may come after the request left.
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    try {
      const res = await fetch(`${root}/${request.url}`, init2);
      const headers: Record<string, string> = {};
      res.headers.forEach((value, name) => {
        headers[name.toLowerCase()] = value;
      });
      return { status: res.status, headers, body: await res.text() };
    } catch (e) {
      if (callers.some((s) => s.aborted)) throw e;
      if (timer?.aborted) throw new NetworkError("timeout", undefined, e);
      if (e instanceof Error && e.name === "AbortError") throw e;
      throw new NetworkError("unreachable", undefined, e, !offline);
    }
  };
  // The root the links of its own service may name.
  return Object.assign(transport, { serviceRoot: root });
}
