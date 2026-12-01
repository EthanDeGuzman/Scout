import { ApiProperty } from '@nestjs/swagger';
import { AuthMode } from '../../../config/auth-mode.enum';
import { MicrosoftAccountStatus } from '../microsoft-account-status.enum';

export class MeResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'you@outlook.com' })
  email!: string;

  @ApiProperty({ nullable: true, type: String })
  displayName!: string | null;

  @ApiProperty({ enum: AuthMode })
  authMode!: AuthMode;

  @ApiProperty({
    enum: [...Object.values(MicrosoftAccountStatus), 'NOT_CONNECTED'],
    description:
      'NEEDS_RECONNECT means Microsoft rejected the stored login. Connect Outlook again.',
  })
  outlookStatus!: MicrosoftAccountStatus | 'NOT_CONNECTED';
}
