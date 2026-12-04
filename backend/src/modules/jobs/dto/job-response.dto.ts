import { ApiProperty } from '@nestjs/swagger';
import { JobStatus } from '../job-status.enum';
import { JobEventType } from '../job-event-type.enum';

export class JobDto {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) sourceEmailId!: string | null;
  @ApiProperty() companyName!: string;
  @ApiProperty() jobTitle!: string;
  @ApiProperty({ nullable: true, type: String }) location!: string | null;
  @ApiProperty({ nullable: true, type: String }) salaryText!: string | null;
  @ApiProperty({ nullable: true, type: String }) recruiterName!: string | null;
  @ApiProperty({ nullable: true, type: String }) recruiterEmail!: string | null;
  @ApiProperty({ enum: JobStatus }) status!: JobStatus;
  @ApiProperty({ nullable: true, type: String }) notes!: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-11-30' })
  appliedAt!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ nullable: true, type: Date }) updatedAt!: Date | null;
}

// A row of GET /jobs: a job plus its soonest upcoming interview, so the board needs no extra request.
export class JobListItemDto extends JobDto {
  @ApiProperty({ nullable: true, type: Date }) nextInterviewAt!: Date | null;
}

export class JobEventDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: JobEventType }) eventType!: JobEventType;
  @ApiProperty() description!: string;
  @ApiProperty() eventDate!: Date;
  @ApiProperty() createdAt!: Date;
}

export class GetJobResponseDto extends JobDto {
  @ApiProperty({ type: [JobEventDto] }) events!: JobEventDto[];
}

export class ListJobsResponseDto {
  @ApiProperty({ type: [JobListItemDto] }) data!: JobListItemDto[];
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() total!: number;
}
