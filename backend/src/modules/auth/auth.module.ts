import { Module } from '@nestjs/common';
import { CryptoModule } from '../../common/crypto/crypto.module';
import { MicrosoftGraphModule } from '../../integrations/microsoft-graph/microsoft-graph.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MeController } from './me.controller';
import { MicrosoftAccountsRepository } from './microsoft-accounts.repository';
import { MsalService } from './msal.service';
import { UsersRepository } from './users.repository';

@Module({
  imports: [CryptoModule, MicrosoftGraphModule],
  controllers: [AuthController, MeController],
  providers: [
    AuthService,
    UsersRepository,
    MsalService,
    MicrosoftAccountsRepository,
  ],
  exports: [MsalService, MicrosoftAccountsRepository],
})
export class AuthModule {}
