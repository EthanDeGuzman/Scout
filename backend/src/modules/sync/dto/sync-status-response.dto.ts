import { ApiProperty } from '@nestjs/swagger';
import { SyncStatus } from '../sync-status.enum';

export class SyncStatusResponseDto {
  @ApiProperty({ enum: [...Object.values(SyncStatus), 'NEVER'] })
  status!: SyncStatus | 'NEVER';

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  lastSyncedAt!: Date | null;

  @ApiProperty({ nullable: true, type: String })
  lastError!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    example: 'OUTLOOK_RECONNECT_REQUIRED',
  })
  lastErrorCode!: string | null;
}
