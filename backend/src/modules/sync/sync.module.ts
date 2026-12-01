import { Module } from '@nestjs/common';
import { MicrosoftGraphModule } from '../../integrations/microsoft-graph/microsoft-graph.module';
import { AuthModule } from '../auth/auth.module';
import { EmailsModule } from '../emails/emails.module';
import { SyncController } from './sync.controller';
import { SyncRepository } from './sync.repository';
import { SyncService } from './sync.service';

@Module({
  imports: [AuthModule, EmailsModule, MicrosoftGraphModule],
  controllers: [SyncController],
  providers: [SyncService, SyncRepository],
})
export class SyncModule {}
