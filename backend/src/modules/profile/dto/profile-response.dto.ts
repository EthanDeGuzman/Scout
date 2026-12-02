import { ApiProperty } from '@nestjs/swagger';
import { ReplyTone } from '../../../domain/reply-tone.enum';

export class ProfileResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() currentTitle!: string;
  @ApiProperty() yearsExperience!: number;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: [String] }) skills!: string[];
  @ApiProperty({ type: [String] }) preferredTitles!: string[];
  @ApiProperty({ type: [String] }) preferredLocations!: string[];
  @ApiProperty({ enum: ReplyTone }) preferredTone!: ReplyTone;
  @ApiProperty() updatedAt!: Date;
}
