import { ApiProperty } from '@nestjs/swagger';
import { JobEventType } from '../../jobs/job-event-type.enum';
import { JobStatus } from '../../jobs/job-status.enum';

export class StatusCountDto {
  @ApiProperty({ enum: JobStatus }) status!: JobStatus;
  @ApiProperty() count!: number;
}

export class UpcomingInterviewDto {
  @ApiProperty() eventId!: string;
  @ApiProperty() jobId!: string;
  @ApiProperty() companyName!: string;
  @ApiProperty() jobTitle!: string;
  @ApiProperty() description!: string;
  @ApiProperty() eventDate!: Date;
}

export class RecentEventDto {
  @ApiProperty() eventId!: string;
  @ApiProperty() jobId!: string;
  @ApiProperty() companyName!: string;
  @ApiProperty() jobTitle!: string;
  @ApiProperty({ enum: JobEventType }) eventType!: JobEventType;
  @ApiProperty() description!: string;
  @ApiProperty() createdAt!: Date;
}

export class EmailCountsDto {
  @ApiProperty() totalEmails!: number;
  @ApiProperty({
    description:
      'Latest category is JOB_OPPORTUNITY, INTERVIEW or APPLICATION_UPDATE',
  })
  jobRelatedEmails!: number;
  @ApiProperty({
    description:
      'Emails that need an action. Will exclude drafted replies once drafting exists.',
  })
  awaitingReply!: number;
  @ApiProperty() needsReview!: number;
}

export class DashboardSummaryResponseDto extends EmailCountsDto {
  @ApiProperty({ type: [StatusCountDto] })
  applicationsByStatus!: StatusCountDto[];
  @ApiProperty({ type: [UpcomingInterviewDto] })
  upcomingInterviews!: UpcomingInterviewDto[];
  @ApiProperty({ type: [RecentEventDto] })
  recentEvents!: RecentEventDto[];
}
