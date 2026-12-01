import { Module } from '@nestjs/common';
import { GraphClient } from './graph-client';
import { GraphMailService } from './graph-mail.service';
import { MAIL_SOURCE } from './mail-source';

@Module({
  providers: [
    GraphClient,
    { provide: MAIL_SOURCE, useClass: GraphMailService },
  ],
  exports: [GraphClient, MAIL_SOURCE],
})
export class MicrosoftGraphModule {}
