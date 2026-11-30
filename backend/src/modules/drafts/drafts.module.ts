import { Module } from '@nestjs/common';
import { AiModule } from '../../ai/ai.module';
import { ProfileModule } from '../profile/profile.module';
import { DraftsController } from './drafts.controller';
import { DraftsRepository } from './drafts.repository';
import { DraftsService } from './drafts.service';

@Module({
  imports: [AiModule, ProfileModule],
  controllers: [DraftsController],
  providers: [DraftsService, DraftsRepository],
})
export class DraftsModule {}
