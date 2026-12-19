export type AuthenticationFailure = "cancelled" | "timeout" | "failed" | "identity-changed" | "retry-limit" | "replay-blocked" | "disposed";

/** Recovery failed without settling the original operation successfully. */
export class AuthenticationError extends Error {
  readonly reason: AuthenticationFailure;
  /**
   * The status of the challenge this request itself received, such as 401,
   * or `undefined` when it was stopped without one (it never reached the
   * service, or it waited on another request's recovery).
   */
  readonly status: number | undefined;
  constructor(reason: AuthenticationFailure, options?: ErrorOptions & { readonly status?: number }) {
    super(`Authentication recovery: ${reason}`, options);
    this.name = "AuthenticationError";
    this.reason = reason;
    this.status = options?.status;
  }
}
