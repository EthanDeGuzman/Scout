import { Module } from '@nestjs/common';
import { AiModule } from '../../ai/ai.module';
import { MicrosoftGraphModule } from '../../integrations/microsoft-graph/microsoft-graph.module';
import { AuthModule } from '../auth/auth.module';
import { ProfileModule } from '../profile/profile.module';
import { DraftsController } from './drafts.controller';
import { DraftsRepository } from './drafts.repository';
import { DraftsService } from './drafts.service';

@Module({
  imports: [AiModule, ProfileModule, AuthModule, MicrosoftGraphModule],
  controllers: [DraftsController],
  providers: [DraftsService, DraftsRepository],
})
export class DraftsModule {}
