import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { MAX_REPLY_CHARS } from '../../../ai/reply-validation';
import { trim } from '../../../common/dto/transforms';

export class UpdateDraftRequestDto {
  @ApiProperty({ description: 'Your edited reply text' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REPLY_CHARS)
  editedBody!: string;
}
