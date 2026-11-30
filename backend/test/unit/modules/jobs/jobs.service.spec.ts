import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { CreateJobEventRequestDto } from '../../../../src/modules/jobs/dto/create-job-event-request.dto';
import { CreateJobRequestDto } from '../../../../src/modules/jobs/dto/create-job-request.dto';
import { JobDto } from '../../../../src/modules/jobs/dto/job-response.dto';
import { ListJobsRequestDto } from '../../../../src/modules/jobs/dto/list-jobs-request.dto';
import { UpdateJobRequestDto } from '../../../../src/modules/jobs/dto/update-job-request.dto';
import { JobsRepository } from '../../../../src/modules/jobs/jobs.repository';
import { JobsService } from '../../../../src/modules/jobs/jobs.service';

const job = { id: 'job-1', companyName: 'Northwind' } as JobDto;

function uniqueViolation(constraint: string): QueryFailedError {
  return new QueryFailedError(
    'INSERT ...',
    [],
    Object.assign(new Error('duplicate key'), { code: '23505', constraint }),
  );
}

describe('JobsService', () => {
  let repo: Record<
    | 'create'
    | 'findAll'
    | 'findById'
    | 'findEvents'
    | 'update'
    | 'delete'
    | 'createEvent'
    | 'emailExists',
    jest.Mock
  >;
  let service: JobsService;

  beforeEach(() => {
    repo = {
      create: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      findEvents: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      createEvent: jest.fn(),
      emailExists: jest.fn(),
    };
    service = new JobsService(repo as unknown as JobsRepository);
  });

  describe('create', () => {
    const dto = { companyName: 'Northwind' } as CreateJobRequestDto;

    it('returns the new job with an empty event list', async () => {
      repo.create.mockResolvedValue(job);

      await expect(service.create('user-1', dto)).resolves.toEqual({
        ...job,
        events: [],
      });
      expect(repo.emailExists).not.toHaveBeenCalled();
    });

    it("returns 404 when the source email is not the user's", async () => {
      repo.emailExists.mockResolvedValue(false);
      const withEmail = { ...dto, sourceEmailId: 'email-1' };

      await expect(service.create('user-1', withEmail)).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.emailExists).toHaveBeenCalledWith('user-1', 'email-1');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('returns 409 when the email already has an application', async () => {
      repo.emailExists.mockResolvedValue(true);
      repo.create.mockRejectedValue(
        uniqueViolation('uq_jobs_user_source_email'),
      );

      await expect(
        service.create('user-1', { ...dto, sourceEmailId: 'email-1' }),
      ).rejects.toThrow(ConflictException);
    });

    it('rethrows other database errors', async () => {
      const failure = uniqueViolation('some_other_index');
      repo.create.mockRejectedValue(failure);

      await expect(service.create('user-1', dto)).rejects.toBe(failure);
    });
  });

  describe('list', () => {
    it('wraps the rows with paging details', async () => {
      repo.findAll.mockResolvedValue({ rows: [job], total: 7 });
      const query = { page: 2, pageSize: 5 } as ListJobsRequestDto;

      await expect(service.list('user-1', query)).resolves.toEqual({
        data: [job],
        page: 2,
        pageSize: 5,
        total: 7,
      });
    });
  });

  describe('getById', () => {
    it('returns the job with its events, scoped to the user', async () => {
      const events = [{ id: 'ev-1' }];
      repo.findById.mockResolvedValue(job);
      repo.findEvents.mockResolvedValue(events);

      await expect(service.getById('user-1', 'job-1')).resolves.toEqual({
        ...job,
        events,
      });
      expect(repo.findEvents).toHaveBeenCalledWith('user-1', 'job-1');
    });

    it('returns 404 and skips the events query when not found', async () => {
      repo.findById.mockResolvedValue(null);

      await expect(service.getById('user-1', 'job-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(repo.findEvents).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it.each(['companyName', 'jobTitle', 'status'])(
      'rejects null for %s with the reason in the details list',
      async (field) => {
        const dto = { [field]: null } as unknown as UpdateJobRequestDto;

        const error = (await service
          .update('user-1', 'job-1', dto)
          .catch((e: unknown) => e)) as BadRequestException;

        expect(error).toBeInstanceOf(BadRequestException);
        expect(error.getResponse()).toMatchObject({
          message: [`${field} cannot be null`],
        });
        expect(repo.update).not.toHaveBeenCalled();
      },
    );

    it('rejects an empty update', async () => {
      await expect(service.update('user-1', 'job-1', {})).rejects.toThrow(
        BadRequestException,
      );
    });

    it('allows null on optional fields', async () => {
      repo.update.mockResolvedValue(job);
      repo.findEvents.mockResolvedValue([]);
      const dto = { location: null } as unknown as UpdateJobRequestDto;

      await service.update('user-1', 'job-1', dto);

      expect(repo.update).toHaveBeenCalledWith('user-1', 'job-1', dto);
    });

    it('returns 404 when the job does not exist', async () => {
      repo.update.mockResolvedValue(null);

      await expect(
        service.update('user-1', 'job-1', { notes: 'x' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns the updated job with its events', async () => {
      const events = [{ id: 'ev-1' }];
      repo.update.mockResolvedValue(job);
      repo.findEvents.mockResolvedValue(events);

      await expect(
        service.update('user-1', 'job-1', { notes: 'x' }),
      ).resolves.toEqual({ ...job, events });
    });
  });

  describe('createEvent', () => {
    const dto = {
      eventType: 'NOTE',
      description: 'hi',
    } as CreateJobEventRequestDto;

    it('returns the new event', async () => {
      repo.createEvent.mockResolvedValue({ id: 'ev-1' });

      await expect(
        service.createEvent('user-1', 'job-1', dto),
      ).resolves.toEqual({ id: 'ev-1' });
      expect(repo.createEvent).toHaveBeenCalledWith('user-1', 'job-1', dto);
    });

    it('returns 404 when the job is not found', async () => {
      repo.createEvent.mockResolvedValue(null);

      await expect(service.createEvent('user-1', 'job-1', dto)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('delete', () => {
    it('resolves when a row was deleted', async () => {
      repo.delete.mockResolvedValue(true);

      await expect(service.delete('user-1', 'job-1')).resolves.toBeUndefined();
    });

    it('returns 404 when nothing was deleted', async () => {
      repo.delete.mockResolvedValue(false);

      await expect(service.delete('user-1', 'job-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
