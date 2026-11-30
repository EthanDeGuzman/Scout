import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateJobRequestDto } from './dto/create-job-request.dto';
import { GetJobResponseDto, ListJobsResponseDto } from './dto/job-response.dto';
import { ListJobsRequestDto } from './dto/list-jobs-request.dto';
import { JobsRepository } from './jobs.repository';

@Injectable()
export class JobsService {
  constructor(private readonly repo: JobsRepository) {}

  async create(
    userId: string,
    dto: CreateJobRequestDto,
  ): Promise<GetJobResponseDto> {
    const job = await this.repo.create(userId, dto);
    return { ...job, events: [] };
  }

  async list(
    userId: string,
    query: ListJobsRequestDto,
  ): Promise<ListJobsResponseDto> {
    const { rows, total } = await this.repo.findAll(userId, query);
    return { data: rows, page: query.page, pageSize: query.pageSize, total };
  }

  async getById(userId: string, id: string): Promise<GetJobResponseDto> {
    const job = await this.repo.findById(userId, id);
    if (!job) throw new NotFoundException('Job application not found');
    const events = await this.repo.findEvents(userId, job.id);
    return { ...job, events };
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.repo.delete(userId, id);
    if (!deleted) throw new NotFoundException('Job application not found');
  }
}
