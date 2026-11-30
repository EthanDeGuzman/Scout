import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ErrorResponseDto } from '../../common/dto/error-response.dto';
import { CreateJobRequestDto } from './dto/create-job-request.dto';
import { IdParamDto } from '../../common/dto/id-param.dto';
import {
  GetJobResponseDto,
  JobEventDto,
  ListJobsResponseDto,
} from './dto/job-response.dto';
import { ListJobsRequestDto } from './dto/list-jobs-request.dto';
import { JobsService } from './jobs.service';
import { UpdateJobRequestDto } from './dto/update-job-request.dto';
import { CreateJobEventRequestDto } from './dto/create-job-event-request.dto';

@ApiTags('jobs')
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a job application' })
  @ApiCreatedResponse({ type: GetJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto })
  create(
    @CurrentUser() userId: string,
    @Body() body: CreateJobRequestDto,
  ): Promise<GetJobResponseDto> {
    return this.jobs.create(userId, body);
  }

  @Get()
  @ApiOperation({ summary: 'List job applications, newest first' })
  @ApiOkResponse({ type: ListJobsResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  list(
    @CurrentUser() userId: string,
    @Query() query: ListJobsRequestDto,
  ): Promise<ListJobsResponseDto> {
    return this.jobs.list(userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one job application with its events' })
  @ApiOkResponse({ type: GetJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  getById(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
  ): Promise<GetJobResponseDto> {
    return this.jobs.getById(userId, dto.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a job application and its events' })
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  delete(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
  ): Promise<void> {
    return this.jobs.delete(userId, dto.id);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Update fields or status. A status change also records a history event',
  })
  @ApiOkResponse({ type: GetJobResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  update(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
    @Body() body: UpdateJobRequestDto,
  ): Promise<GetJobResponseDto> {
    return this.jobs.update(userId, dto.id, body);
  }

  @Post(':id/events')
  @ApiOperation({ summary: 'Add an interview or a note to an application' })
  @ApiCreatedResponse({ type: JobEventDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  createEvent(
    @CurrentUser() userId: string,
    @Param() dto: IdParamDto,
    @Body() body: CreateJobEventRequestDto,
  ): Promise<JobEventDto> {
    return this.jobs.createEvent(userId, dto.id, body);
  }
}
