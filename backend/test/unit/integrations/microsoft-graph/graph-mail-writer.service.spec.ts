import { Logger } from '@nestjs/common';
import { GraphClient } from '../../../../src/integrations/microsoft-graph/graph-client';
import { GraphMailWriter } from '../../../../src/integrations/microsoft-graph/graph-mail-writer.service';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { GraphTokenSource } from '../../../../src/integrations/microsoft-graph/graph-token-source';

const tokens: GraphTokenSource = {
  getAccessToken: () => Promise.resolve('token'),
};

const quote =
  '<html><body><div id="divRplyFwdMsg">Original</div></body></html>';
const notFound = () =>
  new GraphRequestError(404, 'ErrorItemNotFound', 'r', 'c');

interface Call {
  url: string;
  options: {
    method?: string;
    body?: { body: { contentType: string; content: string } };
    headers?: Record<string, string>;
    idempotent?: boolean;
    clientRequestId?: string;
  };
}

describe('GraphMailWriter', () => {
  const request = jest.fn();
  let writer: GraphMailWriter;

  const calls = (): Call[] =>
    (request.mock.calls as [GraphTokenSource, string, Call['options']][]).map(
      ([, url, options]) => ({ url, options }),
    );

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    writer = new GraphMailWriter({ request } as unknown as GraphClient);
  });

  afterEach(() => jest.restoreAllMocks());

  describe('createReplyDraft', () => {
    beforeEach(() => {
      request.mockImplementation((_t: unknown, url: string) =>
        Promise.resolve(
          url.endsWith('/createReply')
            ? { id: 'draft-1', body: { content: quote } }
            : undefined,
        ),
      );
    });

    it('creates the reply, then PATCHes the body with our text above the quote', async () => {
      const id = await writer.createReplyDraft(
        tokens,
        'AAMk-1',
        'Thanks!',
        'req-1',
      );

      expect(id).toBe('draft-1');
      const [create, patch] = calls();
      expect(create.url).toBe('/me/messages/AAMk-1/createReply');
      expect(create.options.method).toBe('POST');
      expect(patch.url).toBe('/me/messages/draft-1');
      expect(patch.options.method).toBe('PATCH');
      expect(patch.options.body?.body.contentType).toBe('html');
      expect(patch.options.body?.body.content).toContain(
        '<body><div id="scout-reply">Thanks!</div><div id="divRplyFwdMsg">',
      );
    });

    it('asks for immutable ids and sends the client-request-id on both calls', async () => {
      await writer.createReplyDraft(tokens, 'AAMk-1', 'Hi', 'req-1');

      for (const { options } of calls()) {
        expect(options.headers?.Prefer).toBe('IdType="ImmutableId"');
        expect(options.clientRequestId).toBe('req-1');
      }
    });

    it('does not let GraphClient retry the POST, but allows retrying the PATCH', async () => {
      await writer.createReplyDraft(tokens, 'AAMk-1', 'Hi', 'req-1');

      const [create, patch] = calls();
      expect(create.options.idempotent).toBeUndefined(); // POST: never retried
      expect(patch.options.idempotent).toBe(true);
    });

    it('url-encodes the message id', async () => {
      await writer.createReplyDraft(tokens, 'AAMk/1+2=', 'Hi', 'req-1');

      expect(calls()[0].url).toBe(
        `/me/messages/${encodeURIComponent('AAMk/1+2=')}/createReply`,
      );
    });

    it('deletes the new draft and rethrows when the PATCH fails', async () => {
      const failure = new GraphRequestError(500, null, 'r', 'c');
      request.mockImplementation(
        (_t: unknown, url: string, options: Call['options']) => {
          if (url.endsWith('/createReply')) {
            return Promise.resolve({ id: 'draft-1', body: { content: quote } });
          }
          return options.method === 'PATCH'
            ? Promise.reject(failure)
            : Promise.resolve(undefined);
        },
      );

      await expect(
        writer.createReplyDraft(tokens, 'AAMk-1', 'Hi', 'req-1'),
      ).rejects.toBe(failure);

      const last = calls().at(-1);
      expect(last?.url).toBe('/me/messages/draft-1');
      expect(last?.options.method).toBe('DELETE');
    });

    it('still reports the original failure when the cleanup also fails', async () => {
      const failure = new GraphRequestError(500, null, 'r', 'c');
      request.mockImplementation((_t: unknown, url: string) =>
        url.endsWith('/createReply')
          ? Promise.resolve({ id: 'draft-1', body: { content: quote } })
          : Promise.reject(failure),
      );

      await expect(
        writer.createReplyDraft(tokens, 'AAMk-1', 'Hi', 'req-1'),
      ).rejects.toBe(failure);
    });

    it('does not PATCH or delete anything when createReply itself fails', async () => {
      request.mockRejectedValue(notFound());

      await expect(
        writer.createReplyDraft(tokens, 'AAMk-1', 'Hi', 'req-1'),
      ).rejects.toBeInstanceOf(GraphRequestError);
      expect(request).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateReplyDraft', () => {
    const withBlock = `<html><body><div id="scout-reply">Old text</div><div id="divRplyFwdMsg">Original</div></body></html>`;

    /** Answers the draft read, the Drafts folder lookup and the PATCH. */
    function outlookHas(
      draft: Record<string, unknown> | Error,
      patch: unknown = undefined,
    ) {
      request.mockImplementation(
        (_t: unknown, url: string, options: Call['options']) => {
          if (url.startsWith('/me/mailFolders/drafts')) {
            return Promise.resolve({ id: 'folder-drafts' });
          }
          if (options.method === 'PATCH') {
            return patch instanceof Error
              ? Promise.reject(patch)
              : Promise.resolve(patch);
          }
          return draft instanceof Error
            ? Promise.reject(draft)
            : Promise.resolve(draft);
        },
      );
    }

    const liveDraft = (content = withBlock) => ({
      id: 'd',
      isDraft: true,
      parentFolderId: 'folder-drafts',
      body: { content },
    });

    const patches = () => calls().filter((c) => c.options.method === 'PATCH');

    it('swaps our block for the new text and keeps the quote', async () => {
      outlookHas(liveDraft());

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'New text', 'req-1'),
      ).resolves.toBe(true);

      const content = patches()[0].options.body?.body.content ?? '';
      expect(content).toContain('New text');
      expect(content).not.toContain('Old text');
      expect(content).toContain('Original');
      expect(content.match(/id="scout-reply"/g)).toHaveLength(1);
    });

    it('reads the draft with $select and immutable ids', async () => {
      outlookHas(liveDraft());

      await writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1');

      expect(calls()[0].url).toBe(
        '/me/messages/draft-1?$select=id,isDraft,parentFolderId,body',
      );
      expect(calls()[0].options.headers?.Prefer).toBe('IdType="ImmutableId"');
    });

    it('replaces the whole body when our block is no longer in the draft', async () => {
      outlookHas(liveDraft(quote));

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'New text', 'req-1'),
      ).resolves.toBe(true);

      expect(patches()[0].options.body?.body.content).toBe(
        '<div id="scout-reply">New text</div>',
      );
    });

    it('replaces the whole block when Outlook split it into one <div> per line', async () => {
      const edited = `<html><body><div id="scout-reply"><div>line1</div><div>line2</div></div><div id="divRplyFwdMsg">Original</div></body></html>`;
      outlookHas(liveDraft(edited));

      await writer.updateReplyDraft(tokens, 'draft-1', 'New text', 'req-1');

      const content = patches()[0].options.body?.body.content ?? '';
      expect(content).not.toContain('line1');
      expect(content).not.toContain('line2');
      expect(content).toContain('New text');
      expect(content).toContain('Original');
    });

    it('returns false without a PATCH when the draft was already sent', async () => {
      outlookHas({ ...liveDraft(), isDraft: false });

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1'),
      ).resolves.toBe(false);
      expect(patches()).toHaveLength(0);
    });

    it('returns false without a PATCH when the draft was deleted (moved to Deleted Items)', async () => {
      outlookHas({ ...liveDraft(), parentFolderId: 'folder-deleted' });

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1'),
      ).resolves.toBe(false);
      expect(patches()).toHaveLength(0);
    });

    it('returns false when reading the draft gives 404 (emptied from Deleted Items)', async () => {
      outlookHas(notFound());

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1'),
      ).resolves.toBe(false);
    });

    it('returns false when the PATCH gives 404 (deleted in between)', async () => {
      outlookHas(liveDraft(), notFound());

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1'),
      ).resolves.toBe(false);
    });

    it('rethrows any other failure', async () => {
      const failure = new GraphRequestError(503, null, 'r', 'c');
      outlookHas(failure);

      await expect(
        writer.updateReplyDraft(tokens, 'draft-1', 'Hi', 'req-1'),
      ).rejects.toBe(failure);
    });
  });

  describe('discardDraft', () => {
    it('deletes the draft', async () => {
      request.mockResolvedValue(undefined);

      await writer.discardDraft(tokens, 'draft-1', 'req-1');

      expect(calls()[0].url).toBe('/me/messages/draft-1');
      expect(calls()[0].options.method).toBe('DELETE');
      expect(calls()[0].options.clientRequestId).toBe('req-1');
    });

    it('never throws, even when Graph fails', async () => {
      request.mockRejectedValue(new GraphRequestError(500, null, 'r', 'c'));

      await expect(
        writer.discardDraft(tokens, 'draft-1', 'req-1'),
      ).resolves.toBeUndefined();
    });
  });
});
