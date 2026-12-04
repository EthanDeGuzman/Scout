import {
  BadGatewayException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { OutlookReconnectRequiredException } from '../../../../src/common/errors/outlook-reconnect-required.exception';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { MailSource } from '../../../../src/integrations/microsoft-graph/mail-source';
import { MsalService } from '../../../../src/modules/auth/msal.service';
import { GetEmailResponseDto } from '../../../../src/modules/emails/dto/get-email-response.dto';
import { ListEmailsRequestDto } from '../../../../src/modules/emails/dto/list-emails-request.dto';
import { EmailListItemDto } from '../../../../src/modules/emails/dto/list-emails-response.dto';
import { EmailsRepository } from '../../../../src/modules/emails/emails.repository';
import { EmailsService } from '../../../../src/modules/emails/emails.service';

describe('EmailsService', () => {
  let findAll: jest.Mock;
  let findById: jest.Mock;
  let findGraphMessageId: jest.Mock;
  let assertConnected: jest.Mock;
  let fetchBodyHtml: jest.Mock;
  let service: EmailsService;

  beforeEach(() => {
    findAll = jest.fn();
    findById = jest.fn();
    findGraphMessageId = jest.fn();
    assertConnected = jest.fn().mockResolvedValue(undefined);
    fetchBodyHtml = jest.fn();
    service = new EmailsService(
      { findAll, findById, findGraphMessageId } as unknown as EmailsRepository,
      {
        assertConnected,
        forUser: () => ({ getAccessToken: () => Promise.resolve('token') }),
      } as unknown as MsalService,
      { fetchBodyHtml } as unknown as MailSource,
    );
  });

  describe('list', () => {
    it('wraps the repository rows with paging details', async () => {
      const rows = [{ id: 'e1' }, { id: 'e2' }] as EmailListItemDto[];
      findAll.mockResolvedValue({ rows, total: 42 });
      const query = { page: 3, pageSize: 2 } as ListEmailsRequestDto;

      await expect(service.list('user-1', query)).resolves.toEqual({
        data: rows,
        page: 3,
        pageSize: 2,
        total: 42,
      });
    });

    it('passes the user id and the query to the repository', async () => {
      findAll.mockResolvedValue({ rows: [], total: 0 });
      const query = {
        page: 1,
        pageSize: 20,
        q: 'offer',
      } as ListEmailsRequestDto;

      await service.list('user-1', query);

      expect(findAll).toHaveBeenCalledWith('user-1', query);
    });

    it('returns an empty page when nothing matches', async () => {
      findAll.mockResolvedValue({ rows: [], total: 0 });
      const query = { page: 1, pageSize: 20 } as ListEmailsRequestDto;

      await expect(service.list('user-1', query)).resolves.toMatchObject({
        data: [],
        total: 0,
      });
    });
  });

  describe('getById', () => {
    it('returns the email when it exists', async () => {
      const email = { id: 'e1', subject: 'Hi' } as GetEmailResponseDto;
      findById.mockResolvedValue(email);

      await expect(service.getById('user-1', 'e1')).resolves.toBe(email);
      expect(findById).toHaveBeenCalledWith('user-1', 'e1');
    });

    it('throws NotFoundException when the repository finds nothing', async () => {
      findById.mockResolvedValue(null);

      await expect(service.getById('user-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getHtml', () => {
    beforeEach(() => {
      findGraphMessageId.mockResolvedValue('AAMk-1');
    });

    it('returns the HTML Outlook has for the email', async () => {
      fetchBodyHtml.mockResolvedValue('<p>Hello</p>');

      await expect(service.getHtml('user-1', 'e1')).resolves.toEqual({
        html: '<p>Hello</p>',
      });
      expect(findGraphMessageId).toHaveBeenCalledWith('user-1', 'e1');
      expect(fetchBodyHtml).toHaveBeenCalledWith(
        expect.anything(),
        'AAMk-1',
        expect.any(String),
      );
    });

    it('throws NotFoundException for an email the user does not have', async () => {
      findGraphMessageId.mockResolvedValue(null);

      await expect(service.getHtml('user-1', 'missing')).rejects.toThrow(
        NotFoundException,
      );
      expect(fetchBodyHtml).not.toHaveBeenCalled();
    });

    it('returns null html when Outlook is not connected (demo mode)', async () => {
      assertConnected.mockRejectedValue(
        new OutlookReconnectRequiredException('Outlook is not connected'),
      );

      await expect(service.getHtml('user-1', 'e1')).resolves.toEqual({
        html: null,
      });
      expect(fetchBodyHtml).not.toHaveBeenCalled();
    });

    it('returns null html when the message is plain text or gone from Outlook', async () => {
      fetchBodyHtml.mockResolvedValue(null);

      await expect(service.getHtml('user-1', 'e1')).resolves.toEqual({
        html: null,
      });
    });

    it('turns a Graph failure into a 502 with a fixed message', async () => {
      fetchBodyHtml.mockRejectedValue(
        new GraphRequestError(500, 'generalException', 'req-1', 'client-1'),
      );

      const result = service.getHtml('user-1', 'e1');

      await expect(result).rejects.toThrow(BadGatewayException);
      await expect(result).rejects.toThrow(
        'Outlook could not return this email',
      );
    });

    it('lets other errors through', async () => {
      assertConnected.mockRejectedValue(new ConflictException('other'));

      await expect(service.getHtml('user-1', 'e1')).rejects.toThrow(
        ConflictException,
      );
    });
  });
});
