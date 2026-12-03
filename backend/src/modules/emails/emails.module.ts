import { Module } from '@nestjs/common';
import { MicrosoftGraphModule } from '../../integrations/microsoft-graph/microsoft-graph.module';
import { AuthModule } from '../auth/auth.module';
import { EmailsController } from './emails.controller';
import { EmailsRepository } from './emails.repository';
import { EmailsService } from './emails.service';

@Module({
  imports: [AuthModule, MicrosoftGraphModule],
  controllers: [EmailsController],
  providers: [EmailsService, EmailsRepository],
  exports: [EmailsService],
})
export class EmailsModule {}
