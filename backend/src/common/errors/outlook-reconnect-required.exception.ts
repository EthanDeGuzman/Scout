import { ConflictException } from '@nestjs/common';

/**
 * The stored Microsoft login no longer works (refresh token expired, revoked
 * or rejected). The user must connect Outlook again.
 */
export class OutlookReconnectRequiredException extends ConflictException {
  constructor(message = 'Outlook needs to be reconnected') {
    super(message);
  }
}
