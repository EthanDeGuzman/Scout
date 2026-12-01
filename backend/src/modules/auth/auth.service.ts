import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthError } from '@azure/msal-node';
import { AuthMode } from '../../config/auth-mode.enum';
import { EnvironmentVariables } from '../../config/env.validation';
import { GraphClient } from '../../integrations/microsoft-graph/graph-client';
import { MeResponseDto } from './dto/me-response.dto';
import { LoginResult, LoginStart, MsalService } from './msal.service';
import { MicrosoftAccountsRepository } from './microsoft-accounts.repository';
import { UsersRepository } from './users.repository';

interface GraphProfile {
  displayName?: string | null;
  mail?: string | null;
  userPrincipalName?: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly users: UsersRepository,
    private readonly accounts: MicrosoftAccountsRepository,
    private readonly msal: MsalService,
    private readonly graph: GraphClient,
  ) {}

  /** Login only exists in microsoft mode. In demo mode it behaves as if absent. */
  assertMicrosoftMode(): void {
    if (this.authMode() !== AuthMode.MICROSOFT) {
      throw new NotFoundException('Microsoft sign-in is not enabled');
    }
  }

  beginLogin(): Promise<LoginStart> {
    return this.msal.startLogin();
  }

  /** Exchanges the code, loads the Outlook profile, stores the tokens. Returns the user id. */
  async completeLogin(code: string, codeVerifier: string): Promise<string> {
    let login: LoginResult;
    try {
      login = await this.msal.completeLogin(code, codeVerifier);
    } catch (error) {
      this.logger.warn(
        `Microsoft sign-in failed (${error instanceof AuthError ? error.errorCode : 'unknown'})`,
      );
      throw new UnauthorizedException('Microsoft sign-in failed');
    }

    let profile: GraphProfile;
    try {
      profile = await this.graph.request<GraphProfile>(
        { getAccessToken: () => Promise.resolve(login.accessToken) },
        '/me?$select=displayName,mail,userPrincipalName',
      );
    } catch {
      throw new BadGatewayException('Could not read the Outlook profile');
    }

    // A returning account keeps its user even if its email changed at Microsoft.
    // Email is only used to create a user the first time, and it is only a safe
    // identity because MS_AUTHORITY is /consumers: in a work tenant the `mail`
    // field is not verified.
    const userId =
      (await this.accounts.findUserId(login.homeAccountId)) ??
      (await this.createUser(profile));
    await this.msal.connect(userId, login.homeAccountId, login.serializedCache);
    return userId;
  }

  private async createUser(profile: GraphProfile): Promise<string> {
    const email = (profile.mail ?? profile.userPrincipalName)
      ?.trim()
      .toLowerCase();
    if (!email) {
      throw new BadGatewayException('Microsoft returned no email address');
    }
    return this.users.upsertUser(email, profile.displayName ?? null);
  }

  async getMe(userId: string): Promise<MeResponseDto> {
    const user = await this.users.findUser(userId);
    if (!user) throw new NotFoundException('User not found');
    const account = await this.accounts.find(userId);
    return {
      ...user,
      authMode: this.authMode(),
      outlookStatus: account ? account.status : 'NOT_CONNECTED',
    };
  }

  /** Deletes the stored tokens. Does not revoke the grant at Microsoft. */
  disconnect(userId: string): Promise<void> {
    return this.accounts.delete(userId);
  }

  async deleteAccount(userId: string): Promise<void> {
    if (this.authMode() === AuthMode.DEMO) {
      throw new ForbiddenException('Not available in demo mode');
    }
    await this.users.deleteUser(userId);
  }

  private authMode(): AuthMode {
    return this.config.get('AUTH_MODE', { infer: true });
  }
}
