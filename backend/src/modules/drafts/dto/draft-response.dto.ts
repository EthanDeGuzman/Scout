import { ApiProperty } from '@nestjs/swagger';
import { ReplyTone } from '../../../domain/reply-tone.enum';
import { DraftStatus } from '../draft-status.enum';

export class DraftDto {
  @ApiProperty() id!: string;
  @ApiProperty() emailId!: string;
  @ApiProperty({ enum: ReplyTone }) tone!: ReplyTone;
  @ApiProperty({ description: 'What the model wrote. Never changes.' })
  generatedBody!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Your edit, if any',
  })
  editedBody!: string | null;
  @ApiProperty({
    enum: DraftStatus,
    description:
      'SAVED_TO_OUTLOOK until you edit the draft, which sets it back to DRAFT',
  })
  status!: DraftStatus;
  @ApiProperty({ nullable: true, type: String }) graphDraftId!: string | null;
  @ApiProperty() modelName!: string;
  @ApiProperty() promptVersion!: string;
  @ApiProperty() durationMs!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ nullable: true, type: Date }) updatedAt!: Date | null;
}
