import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { ReplyTone } from '../../../domain/reply-tone.enum';

export class GenerateDraftRequestDto {
  @ApiPropertyOptional({
    enum: ReplyTone,
    description: "Defaults to the career profile's preferred tone",
  })
  @IsOptional()
  @IsEnum(ReplyTone)
  tone?: ReplyTone;
}
