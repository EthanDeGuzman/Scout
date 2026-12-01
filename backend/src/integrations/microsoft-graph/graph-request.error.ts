/** A Graph request failed for good (after any retries). Carries no tokens. */
export class GraphRequestError extends Error {
  constructor(
    /** HTTP status, or 0 when there was no response (network error, timeout). */
    readonly status: number,
    /** Graph's error code, e.g. "syncStateNotFound". With no response: the failure's name, e.g. "TimeoutError". */
    readonly code: string | null,
    /** Graph's `request-id` header. Quote it when asking Microsoft for help. */
    readonly requestId: string | null,
    /** The `client-request-id` we sent. */
    readonly clientRequestId: string,
  ) {
    super(
      status === 0
        ? 'Graph request failed: no response'
        : `Graph request failed with status ${status}${code ? ` (${code})` : ''}`,
    );
    this.name = 'GraphRequestError';
  }

  /** Graph says the saved delta link is too old. Start again with a full sync. */
  get isDeltaExpired(): boolean {
    return this.status === 410 || this.code === 'syncStateNotFound';
  }
}
