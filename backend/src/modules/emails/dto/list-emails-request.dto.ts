import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { toBoolean, trim } from '../../../common/dto/transforms';
import { EmailCategory } from '../../../domain/email-category';

export class ListEmailsRequestDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EmailCategory })
  @IsOptional()
  @IsEnum(EmailCategory)
  category?: EmailCategory;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  requiresAction?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  needsReview?: boolean;

  @ApiPropertyOptional({
    description: 'Searches subject, sender name and sender address',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  q?: string;
}
