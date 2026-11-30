import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { trim, trimToNull } from '../../../common/dto/transforms';
import { JobStatus } from '../job-status.enum';

export class CreateJobRequestDto {
  @ApiProperty({ example: 'Northwind' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  companyName!: string;

  @ApiProperty({ example: 'Software Engineer' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  jobTitle!: string;

  @ApiPropertyOptional({ example: 'Remote' })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(200)
  location?: string;

  @ApiPropertyOptional({ example: '€70–80k' })
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(100)
  salaryText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(200)
  recruiterName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimToNull)
  @IsEmail()
  @MaxLength(320)
  recruiterEmail?: string;

  @ApiPropertyOptional({ enum: JobStatus, default: JobStatus.DISCOVERED })
  @IsOptional()
  @IsEnum(JobStatus)
  status?: JobStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimToNull)
  @IsString()
  @MaxLength(5000)
  notes?: string;

  @ApiPropertyOptional({ example: '2026-11-30', description: 'YYYY-MM-DD' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'appliedAt must be YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  appliedAt?: string;

  @ApiPropertyOptional({
    description:
      'Email this application was created from. One application per email.',
  })
  @IsOptional()
  @IsUUID()
  sourceEmailId?: string;
}
