import { ApiProperty } from '@nestjs/swagger';

export class GetEmailHtmlResponseDto {
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'The original HTML body from Outlook, fetched on request and not stored. Null when there is none: plain-text mail, demo mode, Outlook not connected, or the message is gone from Outlook.',
  })
  html!: string | null;
}
