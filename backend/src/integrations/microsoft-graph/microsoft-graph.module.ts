import { Module } from '@nestjs/common';
import { GraphClient } from './graph-client';
import { GraphMailService } from './graph-mail.service';
import { GraphMailWriter } from './graph-mail-writer.service';
import { MAIL_SOURCE } from './mail-source';
import { MAIL_WRITER } from './mail-writer';

@Module({
  providers: [
    GraphClient,
    { provide: MAIL_SOURCE, useClass: GraphMailService },
    { provide: MAIL_WRITER, useClass: GraphMailWriter },
  ],
  exports: [GraphClient, MAIL_SOURCE, MAIL_WRITER],
})
export class MicrosoftGraphModule {}
