import { Injectable, NotFoundException } from '@nestjs/common';
import { GetEmailResponseDto } from './dto/get-email-response.dto';
import { ListEmailsRequestDto } from './dto/list-emails-request.dto';
import { ListEmailsResponseDto } from './dto/list-emails-response.dto';
import { EmailsRepository } from './emails.repository';
import {
  MailMessage,
  MailState,
} from '../../integrations/microsoft-graph/mail-source';

@Injectable()
export class EmailsService {
  constructor(private readonly repo: EmailsRepository) {}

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
