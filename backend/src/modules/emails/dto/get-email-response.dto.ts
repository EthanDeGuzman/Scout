import { ApiProperty } from '@nestjs/swagger';
import { EmailListItemDto } from './list-emails-response.dto';

export class GetEmailResponseDto extends EmailListItemDto {
  @ApiProperty({ nullable: true, type: String }) toAddresses!: string | null;
  @ApiProperty() bodyText!: string;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ nullable: true, type: Object })
  extracted!: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: String }) lastError!: string | null;
}
