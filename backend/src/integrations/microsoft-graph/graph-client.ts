import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { GraphRequestError } from './graph-request.error';
import { GraphTokenSource } from './graph-token-source';

const GRAPH_ORIGIN = 'https://graph.microsoft.com';
export const GRAPH_BASE_URL = `${GRAPH_ORIGIN}/v1.0`;

const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRY_AFTER_MS = 30_000;
const BACKOFF_BASE_MS = 500;

export interface GraphRequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  body?: unknown;
  /** Safe to send twice? Defaults to true for GET and false for anything else. */
  idempotent?: boolean;
  /** Ties every request of one sync together in Microsoft's logs. */
  clientRequestId?: string;
}

@Injectable()
export class GraphClient {
  private readonly logger = new Logger(GraphClient.name);

  /** `url` is a path such as "/me" or an absolute Graph URL (a nextLink). */
  async request<T>(
    tokens: GraphTokenSource,
    url: string,
    options: GraphRequestOptions = {},
  ): Promise<T> {
    const target = this.resolveUrl(url);
    const method = options.method ?? 'GET';
    const idempotent = options.idempotent ?? method === 'GET';
    const clientRequestId = options.clientRequestId ?? randomUUID();

    let attempt = 1;
    let forceRefresh = false;
    let refreshedAfter401 = false;

    for (;;) {
      const accessToken = await tokens.getAccessToken(forceRefresh);
      forceRefresh = false;

      let response: Response;
      try {
        response = await fetch(target, {
          method,
          headers: this.buildHeaders(accessToken, clientRequestId, options),
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        // Read the body in the same try: a timeout or a dropped connection
        // while reading is the same kind of failure as one before the response.
        if (response.ok) return await this.readBody<T>(response);
      } catch (cause) {
        // No usable response: network error, timeout or unreadable body.
        const error = new GraphRequestError(
          0,
          this.failureName(cause),
          null,
          clientRequestId,
        );
        if (!idempotent || attempt >= MAX_ATTEMPTS) {
          throw this.logFailure(error, method, target);
        }
        await this.waitBeforeRetry(
          error,
          method,
          target,
          attempt,
          this.backoffMs(attempt),
        );
        attempt++;
        continue;
      }

      const error = await this.toError(response, clientRequestId);

      // The access token may have been revoked early. Refresh once and retry.
      // Graph rejected the call before acting on it, so this is safe for any method.
      if (response.status === 401 && !refreshedAfter401) {
        refreshedAfter401 = true;
        forceRefresh = true;
        this.logger.warn(
          `${method} ${target.pathname} returned 401, refreshing the token once (request-id ${error.requestId ?? 'none'})`,
        );
        continue;
      }

      const delayMs = this.retryDelayMs(response, attempt);
      if (delayMs === null || !idempotent || attempt >= MAX_ATTEMPTS) {
        throw this.logFailure(error, method, target);
      }
      await this.waitBeforeRetry(error, method, target, attempt, delayMs);
      attempt++;
    }
  }

  /** "TimeoutError", "TypeError" and so on. The name only: no message, no secrets. */
  private failureName(cause: unknown): string | null {
    const name = (cause as { name?: unknown } | null)?.name;
    return typeof name === 'string' ? name : null;
  }

  private resolveUrl(url: string): URL {
    const target = url.startsWith('/')
      ? new URL(`${GRAPH_BASE_URL}${url}`)
      : new URL(url);
    // Never send our bearer token anywhere but Graph, even if a nextLink says so.
    if (target.origin !== GRAPH_ORIGIN) {
      throw new Error('Refusing to call a URL outside Microsoft Graph');
    }
    return target;
  }

  private buildHeaders(
    accessToken: string,
    clientRequestId: string,
    options: GraphRequestOptions,
  ): Record<string, string> {
    return {
      ...options.headers,
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'client-request-id': clientRequestId,
      'return-client-request-id': 'true',
      ...(options.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
    };
  }

  private async readBody<T>(response: Response): Promise<T> {
    const text = await response.text();
    // 204 and some 202 responses have no body.
    return (text ? JSON.parse(text) : undefined) as T;
  }

  private async toError(
    response: Response,
    clientRequestId: string,
  ): Promise<GraphRequestError> {
    let code: string | null = null;
    try {
      const body: unknown = await response.json();
      const candidate = (body as { error?: { code?: unknown } } | null)?.error
        ?.code;
      if (typeof candidate === 'string') code = candidate;
    } catch {
      // Not JSON (a proxy error page, say). The status alone is enough.
    }
    return new GraphRequestError(
      response.status,
      code,
      response.headers.get('request-id'),
      clientRequestId,
    );
  }

  /** Milliseconds to wait before retrying, or null when this response is not retryable. */
  private retryDelayMs(response: Response, attempt: number): number | null {
    if (response.status === 429) {
      const retryAfter = this.parseRetryAfterMs(
        response.headers.get('retry-after'),
      );
      if (retryAfter === null) return this.backoffMs(attempt);
      // Retrying before Graph says we may would only be throttled again and
      // burn attempts, so a long wait fails the request instead.
      return retryAfter > MAX_RETRY_AFTER_MS ? null : retryAfter;
    }
    if (response.status === 503 || response.status === 504) {
      return this.backoffMs(attempt);
    }
    return null; // other 4xx (and other 5xx) are never retried
  }

  /** Retry-After is either whole seconds or an HTTP date. */
  private parseRetryAfterMs(value: string | null): number | null {
    if (!value) return null;
    if (/^\d+$/.test(value)) return Number(value) * 1000;
    const date = Date.parse(value);
    return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
  }

  /** Exponential backoff with full jitter: random between 0 and base * 2^(attempt - 1). */
  private backoffMs(attempt: number): number {
    return Math.random() * BACKOFF_BASE_MS * 2 ** (attempt - 1);
  }

  private async waitBeforeRetry(
    error: GraphRequestError,
    method: string,
    target: URL,
    attempt: number,
    delayMs: number,
  ): Promise<void> {
    this.logger.warn(
      `${method} ${target.pathname} failed (status ${error.status}${error.code ? `, ${error.code}` : ''}, request-id ${error.requestId ?? 'none'}), retry ${attempt}/${MAX_ATTEMPTS - 1} in ${Math.round(delayMs)} ms`,
    );
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  private logFailure(
    error: GraphRequestError,
    method: string,
    target: URL,
  ): GraphRequestError {
    this.logger.error(
      `${method} ${target.pathname} failed (status ${error.status}${error.code ? `, ${error.code}` : ''}, request-id ${error.requestId ?? 'none'}, client-request-id ${error.clientRequestId})`,
    );
    return error;
  }
}
