import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GetEmailHtmlResponseDto } from './dto/get-email-html-response.dto';
import { GetEmailResponseDto } from './dto/get-email-response.dto';
import { ListEmailsRequestDto } from './dto/list-emails-request.dto';
import { ListEmailsResponseDto } from './dto/list-emails-response.dto';
import { EmailsRepository } from './emails.repository';
import { OutlookReconnectRequiredException } from '../../common/errors/outlook-reconnect-required.exception';
import { GraphRequestError } from '../../integrations/microsoft-graph/graph-request.error';
import { MAIL_SOURCE } from '../../integrations/microsoft-graph/mail-source';
import type {
  MailMessage,
  MailSource,
  MailState,
} from '../../integrations/microsoft-graph/mail-source';
import { MsalService } from '../auth/msal.service';

@Injectable()
export class EmailsService {
  constructor(
    private readonly repo: EmailsRepository,
    private readonly msal: MsalService,
    @Inject(MAIL_SOURCE) private readonly mailSource: MailSource,
  ) {}

  async list(
    userId: string,
    query: ListEmailsRequestDto,
  ): Promise<ListEmailsResponseDto> {
    const { rows, total } = await this.repo.findAll(userId, query);
    return { data: rows, page: query.page, pageSize: query.pageSize, total };
  }

  async getById(userId: string, id: string): Promise<GetEmailResponseDto> {
    const email = await this.repo.findById(userId, id);
    if (!email) throw new NotFoundException('Email not found');
    return email;
  }

  /**
   * The original HTML, fetched from Outlook when the email is opened. Anything
   * that means "no HTML to show" (demo mode, Outlook not connected, a
   * plain-text message, a message deleted in Outlook) returns null, so the
   * caller falls back to the stored text. Real Graph failures still throw.
   */
  async getHtml(userId: string, id: string): Promise<GetEmailHtmlResponseDto> {
    const graphMessageId = await this.repo.findGraphMessageId(userId, id);
    if (!graphMessageId) throw new NotFoundException('Email not found');

    try {
      await this.msal.assertConnected(userId);
    } catch (error) {
      if (error instanceof OutlookReconnectRequiredException) {
        return { html: null };
      }
      throw error;
    }

    try {
      const html = await this.mailSource.fetchBodyHtml(
        this.msal.forUser(userId),
        graphMessageId,
        randomUUID(),
      );
      return { html };
    } catch (error) {
      // A GraphRequestError is not an HttpException, so left alone it would
      // become a 500. The message is fixed: nothing from Graph reaches the client.
      if (error instanceof GraphRequestError) {
        throw new BadGatewayException('Outlook could not return this email');
      }
      throw error;
    }
  }

  saveSynced(
    userId: string,
    messages: MailMessage[],
  ): Promise<{ created: number; updated: number }> {
    if (messages.length === 0)
      return Promise.resolve({ created: 0, updated: 0 });
    return this.repo.upsertSynced(userId, messages);
  }

  updateReadFlags(userId: string, states: MailState[]): Promise<number> {
    return this.repo.updateReadFlags(userId, states);
  }

  findMissing(
    userId: string,
    since: Date,
    listedIds: string[],
  ): Promise<string[]> {
    return this.repo.findMissing(userId, since, listedIds);
  }

  removeSynced(userId: string, graphMessageIds: string[]): Promise<number> {
    if (graphMessageIds.length === 0) return Promise.resolve(0);
    return this.repo.deleteSynced(userId, graphMessageIds);
  }
}
