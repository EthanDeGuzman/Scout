import { Logger } from '@nestjs/common';
import { OutlookReconnectRequiredException } from '../../../../src/common/errors/outlook-reconnect-required.exception';
import { GraphClient } from '../../../../src/integrations/microsoft-graph/graph-client';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { GraphTokenSource } from '../../../../src/integrations/microsoft-graph/graph-token-source';

const TOKEN = 'secret-access-token';

const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), { status, headers });

const empty = (status: number, headers: HeadersInit = {}) =>
  new Response(null, { status, headers });

const graphError = (
  status: number,
  code: string,
  headers: HeadersInit = {},
): Response => json({ error: { code, message: 'details' } }, status, headers);

describe('GraphClient', () => {
  let client: GraphClient;
  let fetchSpy: jest.SpiedFunction<typeof fetch>;
  let getAccessToken: jest.Mock<Promise<string>, [boolean]>;
  let tokens: GraphTokenSource;
  let warn: jest.SpyInstance;
  let error: jest.SpyInstance;

  /** Sends a request and settles it, running every retry wait on the fake clock. */
  async function settle<T>(
    promise: Promise<T>,
    advanceMs = 120_000,
  ): Promise<PromiseSettledResult<T>> {
    const outcome = Promise.allSettled([promise]).then(([r]) => r);
    await jest.advanceTimersByTimeAsync(advanceMs);
    return outcome;
  }

  const url = (call: number) => (fetchSpy.mock.calls[call][0] as URL).href;
  const headersOf = (call: number) =>
    (fetchSpy.mock.calls[call][1] as RequestInit).headers as Record<
      string,
      string
    >;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    // Jitter at its maximum, so a backoff is exactly base * 2^(attempt - 1).
    jest.spyOn(Math, 'random').mockReturnValue(1);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    error = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    getAccessToken = jest
      .fn<Promise<string>, [boolean]>()
      .mockResolvedValue(TOKEN);
    tokens = { getAccessToken };
    client = new GraphClient();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('a normal request', () => {
    it('returns the parsed JSON body', async () => {
      fetchSpy.mockResolvedValueOnce(json({ displayName: 'Ethan' }));

      await expect(client.request(tokens, '/me')).resolves.toEqual({
        displayName: 'Ethan',
      });
    });

    it('puts a relative path under the Graph v1.0 base', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));

      await client.request(tokens, '/me/messages?$top=1');

      expect(url(0)).toBe(
        'https://graph.microsoft.com/v1.0/me/messages?$top=1',
      );
    });

    it('follows an absolute Graph link such as a nextLink', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));
      const next =
        'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$skiptoken=abc';

      await client.request(tokens, next);

      expect(url(0)).toBe(next);
    });

    it('sends the token, a client-request-id and the caller headers', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));

      await client.request(tokens, '/me', {
        clientRequestId: 'sync-1',
        headers: { Prefer: 'odata.maxpagesize=50' },
      });

      expect(headersOf(0)).toMatchObject({
        Authorization: `Bearer ${TOKEN}`,
        Accept: 'application/json',
        'client-request-id': 'sync-1',
        'return-client-request-id': 'true',
        Prefer: 'odata.maxpagesize=50',
      });
    });

    it('lets a caller header never replace the Authorization header', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));

      await client.request(tokens, '/me', {
        headers: { Authorization: 'Bearer attacker' },
      });

      expect(headersOf(0).Authorization).toBe(`Bearer ${TOKEN}`);
    });

    it('makes up a client-request-id when none is given', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));

      await client.request(tokens, '/me');

      expect(headersOf(0)['client-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });

    it('sends a JSON body with a content type', async () => {
      fetchSpy.mockResolvedValueOnce(json({ id: '1' }, 201));

      await client.request(tokens, '/me/messages', {
        method: 'POST',
        body: { subject: 'Hi' },
      });

      const init = fetchSpy.mock.calls[0][1] as RequestInit;
      expect(init.method).toBe('POST');
      expect(init.body).toBe('{"subject":"Hi"}');
      expect(headersOf(0)['Content-Type']).toBe('application/json');
    });

    it('returns undefined for a 204 and for an empty 200', async () => {
      fetchSpy
        .mockResolvedValueOnce(empty(204))
        .mockResolvedValueOnce(new Response('', { status: 200 }));

      await expect(client.request(tokens, '/a')).resolves.toBeUndefined();
      await expect(client.request(tokens, '/b')).resolves.toBeUndefined();
    });

    it('asks for a token without forcing a refresh', async () => {
      fetchSpy.mockResolvedValueOnce(json({}));

      await client.request(tokens, '/me');

      expect(getAccessToken).toHaveBeenCalledWith(false);
    });
  });

  describe('where it will send the token', () => {
    it.each([
      ['another host', 'https://evil.example/v1.0/me'],
      ['a plain http link', 'http://graph.microsoft.com/v1.0/me'],
      [
        'a look-alike subdomain',
        'https://graph.microsoft.com.evil.example/v1.0/me',
      ],
      ['a userinfo trick', 'https://graph.microsoft.com@evil.example/v1.0/me'],
    ])(
      'refuses %s without calling fetch or asking for a token',
      async (_n, link) => {
        await expect(client.request(tokens, link)).rejects.toThrow(
          'Refusing to call a URL outside Microsoft Graph',
        );

        expect(fetchSpy).not.toHaveBeenCalled();
        expect(getAccessToken).not.toHaveBeenCalled();
      },
    );
  });

  describe('429 Too Many Requests', () => {
    it('waits the Retry-After seconds, then retries', async () => {
      fetchSpy
        .mockResolvedValueOnce(
          graphError(429, 'TooManyRequests', { 'retry-after': '2' }),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(1999);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1);
      await expect(outcome).resolves.toEqual({ ok: true });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('understands a Retry-After given as an HTTP date', async () => {
      fetchSpy
        .mockResolvedValueOnce(
          graphError(429, 'TooManyRequests', {
            'retry-after': 'Thu, 01 Jan 2026 00:00:05 GMT', // 5 s after "now"
          }),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(4999);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(1);
      await expect(outcome).resolves.toEqual({ ok: true });
    });

    it('retries straight away when the Retry-After date is already past', async () => {
      fetchSpy
        .mockResolvedValueOnce(
          graphError(429, 'TooManyRequests', {
            'retry-after': 'Wed, 31 Dec 2025 23:00:00 GMT',
          }),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(0);

      await expect(outcome).resolves.toEqual({ ok: true });
    });

    it('falls back to backoff when there is no usable Retry-After', async () => {
      fetchSpy
        .mockResolvedValueOnce(graphError(429, 'TooManyRequests'))
        .mockResolvedValueOnce(
          graphError(429, 'TooManyRequests', { 'retry-after': 'soon' }),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(500); // attempt 1 backoff
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(1000); // attempt 2 backoff
      await expect(outcome).resolves.toEqual({ ok: true });
    });

    it('gives up at once when Graph asks for more than the 30 second cap', async () => {
      fetchSpy.mockResolvedValueOnce(
        graphError(429, 'TooManyRequests', { 'retry-after': '120' }),
      );

      const result = await settle(client.request(tokens, '/me'));

      expect(result.status).toBe('rejected');
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        status: 429,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('accepts exactly the cap', async () => {
      fetchSpy
        .mockResolvedValueOnce(
          graphError(429, 'TooManyRequests', { 'retry-after': '30' }),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(30_000);

      await expect(outcome).resolves.toEqual({ ok: true });
    });
  });

  describe('503, 504 and network failures', () => {
    it('retries a 503 with backoff and then succeeds', async () => {
      fetchSpy
        .mockResolvedValueOnce(graphError(503, 'serviceNotAvailable'))
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(499);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1);

      await expect(outcome).resolves.toEqual({ ok: true });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('retries a 504', async () => {
      fetchSpy
        .mockResolvedValueOnce(empty(504))
        .mockResolvedValueOnce(json({ ok: true }));

      const result = await settle(client.request(tokens, '/me'));

      expect(result).toMatchObject({ status: 'fulfilled' });
    });

    it('doubles the backoff each time, with jitter below the maximum', async () => {
      (Math.random as jest.Mock).mockReturnValue(0.5);
      fetchSpy
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(json({ ok: true }));

      const outcome = client.request(tokens, '/me');
      await jest.advanceTimersByTimeAsync(250); // 0.5 * 500
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(499);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      await jest.advanceTimersByTimeAsync(1); // 0.5 * 1000
      await expect(outcome).resolves.toEqual({ ok: true });
    });

    it('retries after a network error', async () => {
      fetchSpy
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockResolvedValueOnce(json({ ok: true }));

      const result = await settle(client.request(tokens, '/me'));

      expect(result).toMatchObject({ status: 'fulfilled' });
    });

    it('retries after a timeout', async () => {
      fetchSpy
        .mockRejectedValueOnce(
          new DOMException('The operation timed out', 'TimeoutError'),
        )
        .mockResolvedValueOnce(json({ ok: true }));

      const result = await settle(client.request(tokens, '/me'));

      expect(result).toMatchObject({ status: 'fulfilled' });
    });

    it('retries when the body cannot be read', async () => {
      const broken = new Response('{ not json', { status: 200 });
      fetchSpy
        .mockResolvedValueOnce(broken)
        .mockResolvedValueOnce(json({ ok: true }));

      const result = await settle(client.request(tokens, '/me'));

      expect(result).toMatchObject({ status: 'fulfilled' });
    });

    it('stops after 3 attempts and throws the last failure', async () => {
      fetchSpy.mockImplementation(() =>
        Promise.resolve(graphError(503, 'serviceNotAvailable')),
      );

      const result = await settle(client.request(tokens, '/me'));

      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(result.status).toBe('rejected');
      const reason = (result as PromiseRejectedResult)
        .reason as GraphRequestError;
      expect(reason).toBeInstanceOf(GraphRequestError);
      expect(reason.status).toBe(503);
      expect(reason.code).toBe('serviceNotAvailable');
    });

    it('reports a network failure as status 0 with the failure name', async () => {
      fetchSpy.mockImplementation(() =>
        Promise.reject(new DOMException('timed out', 'TimeoutError')),
      );

      const result = await settle(client.request(tokens, '/me'));

      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        status: 0,
        code: 'TimeoutError',
        requestId: null,
      });
    });
  });

  describe('what is never retried', () => {
    it.each([400, 403, 404, 409, 410, 422, 500, 502])(
      'does not retry a %i',
      async (status) => {
        fetchSpy.mockResolvedValue(graphError(status, 'someError'));

        const result = await settle(client.request(tokens, '/me'));

        expect(result.status).toBe('rejected');
        expect(fetchSpy).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['a 503', () => graphError(503, 'serviceNotAvailable')],
      [
        'a 429',
        () => graphError(429, 'TooManyRequests', { 'retry-after': '1' }),
      ],
      ['a 504', () => empty(504)],
    ])('does not retry a POST after %s', async (_name, response) => {
      fetchSpy.mockImplementation(() => Promise.resolve(response()));

      const result = await settle(
        client.request(tokens, '/me/messages/1/createReply', {
          method: 'POST',
        }),
      );

      expect(result.status).toBe('rejected');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('does not retry a POST after a network error', async () => {
      fetchSpy.mockRejectedValue(new TypeError('fetch failed'));

      const result = await settle(
        client.request(tokens, '/me/messages', { method: 'POST', body: {} }),
      );

      expect(result.status).toBe('rejected');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('retries a POST only when the caller says it is safe', async () => {
      fetchSpy
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(json({ ok: true }, 201));

      const result = await settle(
        client.request(tokens, '/something', {
          method: 'POST',
          idempotent: true,
        }),
      );

      expect(result).toMatchObject({ status: 'fulfilled' });
    });

    it('does not retry when fetching the token fails', async () => {
      getAccessToken.mockRejectedValue(new OutlookReconnectRequiredException());

      await expect(client.request(tokens, '/me')).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('401 Unauthorized', () => {
    it('forces one token refresh and retries once', async () => {
      getAccessToken
        .mockResolvedValueOnce('stale-token')
        .mockResolvedValueOnce('fresh-token');
      fetchSpy
        .mockResolvedValueOnce(graphError(401, 'InvalidAuthenticationToken'))
        .mockResolvedValueOnce(json({ ok: true }));

      await expect(client.request(tokens, '/me')).resolves.toEqual({
        ok: true,
      });

      expect(getAccessToken.mock.calls).toEqual([[false], [true]]);
      expect(headersOf(0).Authorization).toBe('Bearer stale-token');
      expect(headersOf(1).Authorization).toBe('Bearer fresh-token');
    });

    it('throws when the second attempt is also a 401, with no third try', async () => {
      fetchSpy.mockImplementation(() =>
        Promise.resolve(graphError(401, 'InvalidAuthenticationToken')),
      );

      const result = await settle(client.request(tokens, '/me'));

      expect(result.status).toBe('rejected');
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        status: 401,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(getAccessToken).toHaveBeenCalledTimes(2);
    });

    it('does not use up the retry budget', async () => {
      fetchSpy
        .mockResolvedValueOnce(graphError(401, 'InvalidAuthenticationToken'))
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(json({ ok: true }));

      const result = await settle(client.request(tokens, '/me'));

      expect(result).toMatchObject({ status: 'fulfilled' });
      expect(fetchSpy).toHaveBeenCalledTimes(4);
    });

    it('refreshes once even for a POST, because Graph rejected it before acting', async () => {
      fetchSpy
        .mockResolvedValueOnce(graphError(401, 'InvalidAuthenticationToken'))
        .mockResolvedValueOnce(json({ id: '1' }, 201));

      await client.request(tokens, '/me/messages', { method: 'POST' });

      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('the error it throws', () => {
    it('carries the status, Graph code, request-id and client-request-id', async () => {
      fetchSpy.mockResolvedValueOnce(
        graphError(410, 'syncStateNotFound', { 'request-id': 'req-123' }),
      );

      const result = await settle(
        client.request(tokens, '/me', { clientRequestId: 'sync-9' }),
      );

      expect((result as PromiseRejectedResult).reason).toMatchObject({
        name: 'GraphRequestError',
        status: 410,
        code: 'syncStateNotFound',
        requestId: 'req-123',
        clientRequestId: 'sync-9',
      });
    });

    it('copes with an error body that is not JSON', async () => {
      fetchSpy.mockResolvedValueOnce(
        new Response('<html>Bad gateway</html>', { status: 400 }),
      );

      const result = await settle(client.request(tokens, '/me'));

      expect((result as PromiseRejectedResult).reason).toMatchObject({
        status: 400,
        code: null,
        requestId: null,
      });
    });

    it('marks an expired delta link for a 410 and for syncStateNotFound', () => {
      expect(new GraphRequestError(410, null, null, 'c').isDeltaExpired).toBe(
        true,
      );
      expect(
        new GraphRequestError(400, 'syncStateNotFound', null, 'c')
          .isDeltaExpired,
      ).toBe(true);
      expect(
        new GraphRequestError(400, 'invalidRequest', null, 'c').isDeltaExpired,
      ).toBe(false);
      expect(new GraphRequestError(503, null, null, 'c').isDeltaExpired).toBe(
        false,
      );
    });

    it('has a message without the token or the URL', async () => {
      fetchSpy.mockResolvedValueOnce(graphError(403, 'ErrorAccessDenied'));

      const result = await settle(
        client.request(tokens, '/me/messages?$deltatoken=private'),
      );

      const message = ((result as PromiseRejectedResult).reason as Error)
        .message;
      expect(message).not.toContain(TOKEN);
      expect(message).not.toContain('deltatoken');
    });
  });

  describe('logging', () => {
    it('never logs the token, the Authorization header or the query string', async () => {
      fetchSpy
        .mockResolvedValueOnce(
          graphError(401, 'InvalidAuthenticationToken', {
            'request-id': 'r-1',
          }),
        )
        .mockResolvedValueOnce(graphError(503, 'serviceNotAvailable'))
        .mockResolvedValueOnce(empty(503))
        .mockResolvedValueOnce(empty(503));

      await settle(
        client.request(tokens, '/me/messages/delta?$deltatoken=private-state'),
      );

      const logged = [
        ...(warn.mock.calls as unknown[][]),
        ...(error.mock.calls as unknown[][]),
      ]
        .flat()
        .map(String)
        .join('\n');
      expect(logged.length).toBeGreaterThan(0);
      expect(logged).not.toContain(TOKEN);
      expect(logged).not.toContain('Bearer');
      expect(logged).not.toContain('Authorization');
      expect(logged).not.toContain('private-state');
      expect(logged).not.toContain('deltatoken');
    });

    it('logs the request-id and client-request-id of a failure', async () => {
      fetchSpy.mockResolvedValueOnce(
        graphError(403, 'ErrorAccessDenied', { 'request-id': 'req-abc' }),
      );

      await settle(
        client.request(tokens, '/me', { clientRequestId: 'sync-7' }),
      );

      const logged = error.mock.calls.flat().map(String).join('\n');
      expect(logged).toContain('req-abc');
      expect(logged).toContain('sync-7');
      expect(logged).toContain('403');
      expect(logged).toContain('ErrorAccessDenied');
    });
  });
});
