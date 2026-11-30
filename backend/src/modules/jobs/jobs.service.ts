import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUniqueViolation } from '../../database/pg-errors';
import { CreateJobRequestDto } from './dto/create-job-request.dto';
import {
  GetJobResponseDto,
  JobEventDto,
  ListJobsResponseDto,
} from './dto/job-response.dto';
import { ListJobsRequestDto } from './dto/list-jobs-request.dto';
import { JobsRepository } from './jobs.repository';
import { UpdateJobRequestDto } from './dto/update-job-request.dto';
import { CreateJobEventRequestDto } from './dto/create-job-event-request.dto';

@Injectable()
export class JobsService {
  constructor(private readonly repo: JobsRepository) {}

  async create(
    userId: string,
    dto: CreateJobRequestDto,
  ): Promise<GetJobResponseDto> {
    if (
      dto.sourceEmailId &&
      !(await this.repo.emailExists(userId, dto.sourceEmailId))
    ) {
      throw new NotFoundException('Email not found');
    }
    try {
      const job = await this.repo.create(userId, dto);
      return { ...job, events: [] };
    } catch (err) {
      if (isUniqueViolation(err, 'uq_jobs_user_source_email')) {
        throw new ConflictException(
          'An application already exists for this email',
        );
      }
      throw err;
    }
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

  async update(
    userId: string,
    id: string,
    dto: UpdateJobRequestDto,
  ): Promise<GetJobResponseDto> {
    // PartialType lets null through validation, but these columns are NOT NULL.
    for (const field of ['companyName', 'jobTitle', 'status'] as const) {
      if ((dto[field] as unknown) === null) {
        throw new BadRequestException([`${field} cannot be null`]);
      }
    }
    if (Object.values(dto).every((v) => v === undefined)) {
      throw new BadRequestException('No fields to update');
    }

    const job = await this.repo.update(userId, id, dto);
    if (!job) throw new NotFoundException('Job application not found');
    const events = await this.repo.findEvents(userId, job.id);
    return { ...job, events };
  }

  async createEvent(
    userId: string,
    jobId: string,
    dto: CreateJobEventRequestDto,
  ): Promise<JobEventDto> {
    const event = await this.repo.createEvent(userId, jobId, dto);
    if (!event) throw new NotFoundException('Job application not found');
    return event;
  }
}
