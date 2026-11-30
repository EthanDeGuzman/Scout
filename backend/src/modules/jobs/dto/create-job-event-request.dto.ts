import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { trim } from '../../../common/dto/transforms';
import { JobEventType, MANUAL_EVENT_TYPES } from '../job-event-type.enum';
import type { ManualEventType } from '../job-event-type.enum';

export class CreateJobEventRequestDto {
  @ApiProperty({ enum: MANUAL_EVENT_TYPES })
  @IsIn(MANUAL_EVENT_TYPES)
  eventType!: ManualEventType;

  @ApiProperty({ example: 'Technical interview with the platform team' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description!: string;

  @ApiPropertyOptional({
    example: '2026-12-10T14:00:00Z',
    description:
      'ISO 8601 with timezone. Required for INTERVIEW. Defaults to now for NOTE.',
  })
  // Skipped for a NOTE with no date. Otherwise it must be a valid date with a timezone.
  @ValidateIf(
    (o: CreateJobEventRequestDto) =>
      o.eventType === JobEventType.INTERVIEW || o.eventDate !== undefined,
  )
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, {
    message: 'eventDate must include a timezone, e.g. 2026-12-10T14:00:00Z',
  })
  eventDate?: string;
}
