import { Logger } from '@nestjs/common';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { GraphClient } from '../../../../src/integrations/microsoft-graph/graph-client';
import { GraphMailService } from '../../../../src/integrations/microsoft-graph/graph-mail.service';
import { GraphTokenSource } from '../../../../src/integrations/microsoft-graph/graph-token-source';

const tokens: GraphTokenSource = {
  getAccessToken: () => Promise.resolve('token'),
};
const since = new Date('2026-01-01T00:00:00.000Z');
const options = { since, clientRequestId: 'sync-1' };

const graphMessage = (overrides: Record<string, unknown> = {}) => ({
  id: 'AAMk-1',
  conversationId: 'conv-1',
  subject: 'Backend role at Acme',
  from: { emailAddress: { name: 'Sarah Lee', address: 'sarah@acme.example' } },
  toRecipients: [
    { emailAddress: { address: 'me@outlook.com' } },
    { emailAddress: { address: 'other@outlook.com' } },
  ],
  body: { contentType: 'text', content: 'Are you interested?' },
  receivedDateTime: '2026-01-02T09:30:00Z',
  isRead: true,
  ...overrides,
});

describe('GraphMailService', () => {
  const request = jest.fn();
  let service: GraphMailService;

  /** The URL and options of the nth request. */
  const call = (n = 0) =>
    request.mock.calls[n] as [
      GraphTokenSource,
      string,
      { headers: Record<string, string>; clientRequestId: string },
    ];

  let warn: jest.SpyInstance;

  beforeEach(() => {
    jest.resetAllMocks();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    request.mockResolvedValue({ value: [] });
    service = new GraphMailService({ request } as unknown as GraphClient);
  });

  describe('the first request of a full sync', () => {
    it('asks for the Inbox delta with only $select and a receivedDateTime filter', async () => {
      await service.fetchPage(tokens, null, options);

      const [, url] = call();
      const parsed = new URL(`https://graph.microsoft.com/v1.0${url}`);
      expect(parsed.pathname).toBe('/v1.0/me/mailFolders/inbox/messages/delta');
      expect([...parsed.searchParams.keys()].sort()).toEqual([
        '$filter',
        '$select',
      ]);
      expect(parsed.searchParams.get('$filter')).toBe(
        'receivedDateTime ge 2026-01-01T00:00:00.000Z',
      );
      expect(parsed.searchParams.get('$select')).toBe(
        'id,conversationId,subject,from,toRecipients,body,receivedDateTime,isRead',
      );
    });

    it('sends immutable ids, a page size and plain-text bodies in one Prefer header', async () => {
      await service.fetchPage(tokens, null, options);

      expect(call()[2].headers.Prefer).toBe(
        'IdType="ImmutableId", odata.maxpagesize=50, outlook.body-content-type="text"',
      );
    });

    it('passes the token source and the client-request-id through', async () => {
      await service.fetchPage(tokens, null, options);

      expect(call()[0]).toBe(tokens);
      expect(call()[2].clientRequestId).toBe('sync-1');
    });
  });

  describe('following a link', () => {
    it.each([
      'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$skiptoken=a',
      'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$deltatoken=b',
    ])(
      'requests the link as given, with no new query options: %s',
      async (link) => {
        await service.fetchPage(tokens, link, options);

        expect(call()[1]).toBe(link);
      },
    );

    it('still sends the Prefer header on every page', async () => {
      await service.fetchPage(
        tokens,
        'https://graph.microsoft.com/v1.0/x',
        options,
      );

      expect(call()[2].headers.Prefer).toContain('IdType="ImmutableId"');
    });
  });

  describe('reading a page', () => {
    it('turns a Graph message into our own shape', async () => {
      request.mockResolvedValue({ value: [graphMessage()] });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.messages).toEqual([
        {
          graphMessageId: 'AAMk-1',
          conversationId: 'conv-1',
          subject: 'Backend role at Acme',
          senderName: 'Sarah Lee',
          senderAddress: 'sarah@acme.example',
          toAddresses: 'me@outlook.com, other@outlook.com',
          bodyText: 'Are you interested?',
          receivedAt: '2026-01-02T09:30:00Z',
          isRead: true,
        },
      ]);
    });

    it('reports the nextLink while a round is unfinished', async () => {
      request.mockResolvedValue({
        value: [],
        '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next',
      });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.nextLink).toBe('https://graph.microsoft.com/v1.0/next');
      expect(page.deltaLink).toBeNull();
    });

    it('reports the deltaLink at the end of a round', async () => {
      request.mockResolvedValue({
        value: [],
        '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta',
      });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.deltaLink).toBe('https://graph.microsoft.com/v1.0/delta');
      expect(page.nextLink).toBeNull();
    });

    it('sends @removed entries to removedIds, not to messages', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({ id: 'keep' }),
          { id: 'gone-1', '@removed': { reason: 'deleted' } },
          { id: 'gone-2', '@removed': { reason: 'changed' } },
        ],
      });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.messages.map((m) => m.graphMessageId)).toEqual(['keep']);
      expect(page.removedIds).toEqual(['gone-1', 'gone-2']);
    });

    it('skips an entry that has no received date, since we cannot store it', async () => {
      request.mockResolvedValue({
        value: [graphMessage({ id: 'x', receivedDateTime: undefined })],
      });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.messages).toEqual([]);
    });

    it('keeps repeated messages as given (the upsert makes them harmless)', async () => {
      request.mockResolvedValue({
        value: [graphMessage(), graphMessage()],
      });

      const page = await service.fetchPage(tokens, null, options);

      expect(page.messages).toHaveLength(2);
    });
  });

  describe('missing fields', () => {
    it('copes with no sender, no recipients and no body', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({
            from: undefined,
            toRecipients: undefined,
            body: undefined,
            subject: null,
            conversationId: null,
            isRead: undefined,
          }),
        ],
      });

      const [message] = (await service.fetchPage(tokens, null, options))
        .messages;

      expect(message).toMatchObject({
        senderName: null,
        senderAddress: '',
        toAddresses: null,
        bodyText: '',
        subject: '',
        conversationId: null,
        isRead: false,
      });
    });

    it('turns an empty sender name into null', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({
            from: { emailAddress: { name: '', address: 'a@b.example' } },
          }),
        ],
      });

      const [message] = (await service.fetchPage(tokens, null, options))
        .messages;

      expect(message.senderName).toBeNull();
      expect(message.senderAddress).toBe('a@b.example');
    });

    it('ignores recipients that have no address', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({
            toRecipients: [
              { emailAddress: {} },
              { emailAddress: { address: 'real@x.example' } },
            ],
          }),
        ],
      });

      const [message] = (await service.fetchPage(tokens, null, options))
        .messages;

      expect(message.toAddresses).toBe('real@x.example');
    });
  });

  it('removes NUL characters, which PostgreSQL text cannot store', async () => {
    request.mockResolvedValue({
      value: [
        graphMessage({
          subject: 'Hi\u0000 there',
          body: { content: 'a\u0000b' },
          from: {
            emailAddress: { name: 'Sa\u0000rah', address: 's@x.example' },
          },
        }),
      ],
    });

    const [message] = (await service.fetchPage(tokens, null, options)).messages;

    expect(message.subject).toBe('Hi there');
    expect(message.bodyText).toBe('ab');
    expect(message.senderName).toBe('Sarah');
  });

  it('lets a Graph failure through unchanged', async () => {
    const failure = new Error('boom');
    request.mockRejectedValue(failure);

    await expect(service.fetchPage(tokens, null, options)).rejects.toBe(
      failure,
    );
  });

  describe('cleaning the body', () => {
    it('removes invisible padding and tidies spaces, but keeps the text and links', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({
            body: {
              content:
                'Rates change\u200C \u200B\u00AD\u034F\uFEFF   \r\n\r\n\r\n\r\nSee <https://c.example/x>',
            },
          }),
        ],
      });

      const [message] = (await service.fetchPage(tokens, null, options))
        .messages;

      expect(message.bodyText).toBe(
        'Rates change\n\nSee <https://c.example/x>',
      );
    });

    it('leaves the subject as Graph sent it', async () => {
      request.mockResolvedValue({
        value: [graphMessage({ subject: 'Sale\u200B  now' })],
      });

      const [message] = (await service.fetchPage(tokens, null, options))
        .messages;

      expect(message.subject).toBe('Sale\u200B  now'); // only NUL is removed
    });
  });

  describe('logging', () => {
    it('warns, with counts only, about entries it had to skip', async () => {
      request.mockResolvedValue({
        value: [
          graphMessage({
            id: 'x',
            subject: 'Private subject',
            receivedDateTime: undefined,
          }),
        ],
      });

      await service.fetchPage(tokens, null, options);

      expect(warn).toHaveBeenCalledWith(
        '1 entries had no received date and were skipped',
      );
      expect(warn.mock.calls.flat().join('\n')).not.toContain(
        'Private subject',
      );
    });

    it('stays quiet when nothing was skipped', async () => {
      request.mockResolvedValue({ value: [graphMessage()] });

      await service.fetchPage(tokens, null, options);

      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('listStates', () => {
    it('asks for id and isRead of the Inbox since the date, with immutable ids', async () => {
      await service.listStates(tokens, since, 'sync-1');

      const [, url, opts] = call();
      const parsed = new URL(`https://graph.microsoft.com/v1.0${url}`);
      expect(parsed.pathname).toBe('/v1.0/me/mailFolders/inbox/messages');
      expect(parsed.searchParams.get('$select')).toBe('id,isRead');
      expect(parsed.searchParams.get('$filter')).toBe(
        'receivedDateTime ge 2026-01-01T00:00:00.000Z',
      );
      expect(opts.headers.Prefer).toContain('IdType="ImmutableId"');
      expect(opts.clientRequestId).toBe('sync-1');
    });

    it('returns ids and read flags, following nextLinks', async () => {
      const next = 'https://graph.microsoft.com/v1.0/me/next?$skiptoken=2';
      request
        .mockResolvedValueOnce({
          value: [{ id: 'a', isRead: true }],
          '@odata.nextLink': next,
        })
        .mockResolvedValueOnce({ value: [{ id: 'b', isRead: false }] });

      const states = await service.listStates(tokens, since, 'sync-1');

      expect(states).toEqual([
        { graphMessageId: 'a', isRead: true },
        { graphMessageId: 'b', isRead: false },
      ]);
      expect(call(1)[1]).toBe(next);
    });

    it('treats a missing isRead as unread', async () => {
      request.mockResolvedValue({ value: [{ id: 'a' }] });

      expect(await service.listStates(tokens, since, 'x')).toEqual([
        { graphMessageId: 'a', isRead: false },
      ]);
    });

    it('stops with an error instead of looping forever', async () => {
      request.mockResolvedValue({
        value: [],
        '@odata.nextLink': 'https://graph.microsoft.com/v1.0/me/next',
      });

      await expect(service.listStates(tokens, since, 'x')).rejects.toThrow(
        'more than 100 pages',
      );
    });
  });

  describe('confirmGone', () => {
    it('does nothing for an empty list', async () => {
      expect(await service.confirmGone(tokens, [], 'x')).toEqual([]);
      expect(request).not.toHaveBeenCalled();
    });

    it('reports an email gone when Graph says 404', async () => {
      request
        .mockResolvedValueOnce({ id: 'inbox-1' })
        .mockRejectedValueOnce(
          new GraphRequestError(404, 'ErrorItemNotFound', 'r', 'c'),
        );

      expect(await service.confirmGone(tokens, ['a'], 'x')).toEqual(['a']);
    });

    it('reports an email gone when it moved to another folder', async () => {
      request
        .mockResolvedValueOnce({ id: 'inbox-1' })
        .mockResolvedValueOnce({ parentFolderId: 'archive-9' });

      expect(await service.confirmGone(tokens, ['a'], 'x')).toEqual(['a']);
    });

    it('keeps an email that is still in the Inbox', async () => {
      request
        .mockResolvedValueOnce({ id: 'inbox-1' })
        .mockResolvedValueOnce({ parentFolderId: 'inbox-1' });

      expect(await service.confirmGone(tokens, ['a'], 'x')).toEqual([]);
    });

    it('asks for the message by its encoded id, with immutable ids', async () => {
      request
        .mockResolvedValueOnce({ id: 'inbox-1' })
        .mockResolvedValueOnce({ parentFolderId: 'inbox-1' });

      await service.confirmGone(tokens, ['a/b+c='], 'sync-1');

      const [, url, opts] = call(1);
      expect(url).toBe('/me/messages/a%2Fb%2Bc%3D?$select=parentFolderId');
      expect(opts.headers.Prefer).toContain('IdType="ImmutableId"');
      expect(opts.clientRequestId).toBe('sync-1');
    });

    it('passes other errors up, so nothing is deleted on a guess', async () => {
      request
        .mockResolvedValueOnce({ id: 'inbox-1' })
        .mockRejectedValueOnce(new GraphRequestError(503, null, 'r', 'c'));

      await expect(service.confirmGone(tokens, ['a'], 'x')).rejects.toThrow();
    });
  });

  describe('fetchBodyHtml', () => {
    it('asks for the HTML body of one message by its immutable id', async () => {
      request.mockResolvedValue({
        body: { contentType: 'html', content: '<p>Hi</p>' },
      });

      await expect(
        service.fetchBodyHtml(tokens, 'AAMk/1=', 'req-1'),
      ).resolves.toBe('<p>Hi</p>');

      const [, url, opts] = call();
      expect(url).toBe('/me/messages/AAMk%2F1%3D?$select=body');
      expect(opts.headers.Prefer).toContain('IdType="ImmutableId"');
      expect(opts.headers.Prefer).toContain('outlook.body-content-type="html"');
      expect(opts.clientRequestId).toBe('req-1');
    });

    it('returns null for a plain-text message', async () => {
      request.mockResolvedValue({
        body: { contentType: 'text', content: 'Hi' },
      });

      await expect(
        service.fetchBodyHtml(tokens, 'AAMk-1', 'req-1'),
      ).resolves.toBeNull();
    });

    it('returns null when the message is gone from Outlook (404)', async () => {
      request.mockRejectedValue(
        new GraphRequestError(404, 'ErrorItemNotFound', null, 'req-1'),
      );

      await expect(
        service.fetchBodyHtml(tokens, 'AAMk-1', 'req-1'),
      ).resolves.toBeNull();
    });

    it('rethrows other Graph errors', async () => {
      const failure = new GraphRequestError(
        500,
        'InternalServerError',
        null,
        'req-1',
      );
      request.mockRejectedValue(failure);

      await expect(
        service.fetchBodyHtml(tokens, 'AAMk-1', 'req-1'),
      ).rejects.toBe(failure);
    });
  });
});
