import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { EmailCategory } from '../../../domain/email-category';

export class SetCategoryRequestDto {
  @ApiProperty({ enum: EmailCategory })
  @IsEnum(EmailCategory)
  category!: EmailCategory;
}
