import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthError,
  ConfidentialClientApplication,
  CryptoProvider,
  ICachePlugin,
  InteractionRequiredAuthError,
} from '@azure/msal-node';
import {
  CryptoService,
  DecryptionError,
} from '../../common/crypto/crypto.service';
import { OutlookReconnectRequiredException } from '../../common/errors/outlook-reconnect-required.exception';
import { EnvironmentVariables } from '../../config/env.validation';
import { GraphTokenSource } from '../../integrations/microsoft-graph/graph-token-source';
import { MicrosoftAccountStatus } from './microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from './microsoft-accounts.repository';

/** Read mail and manage drafts. Never Mail.Send: Scout does not send. */
const SCOPES = ['User.Read', 'Mail.Read', 'Mail.ReadWrite', 'offline_access'];

/** Errors that mean "Microsoft will not give us a token without the user". */
const RECONNECT_ERROR_CODES = new Set([
  'invalid_grant',
  'interaction_required',
  'consent_required',
  'login_required',
  'no_tokens_found',
  'refresh_token_expired',
  'bad_token',
]);

function needsReconnect(error: unknown): boolean {
  return (
    error instanceof InteractionRequiredAuthError ||
    (error instanceof AuthError && RECONNECT_ERROR_CODES.has(error.errorCode))
  );
}

export interface LoginStart {
  url: string;
  state: string;
  codeVerifier: string;
}

export interface LoginResult {
  homeAccountId: string;
  accessToken: string;
  /** Plain MSAL cache. Encrypt it with connect() once the user is known. */
  serializedCache: string;
}

@Injectable()
export class MsalService {
  private readonly logger = new Logger(MsalService.name);
  private readonly cryptoProvider = new CryptoProvider();
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly crypto: CryptoService,
    private readonly accounts: MicrosoftAccountsRepository,
  ) {}

  /** Step 1 of login: the Microsoft URL to send the browser to. */
  async startLogin(): Promise<LoginStart> {
    const { verifier, challenge } =
      await this.cryptoProvider.generatePkceCodes();
    const state = randomBytes(32).toString('base64url');
    const app = this.buildApp();
    const url = await app.getAuthCodeUrl({
      scopes: SCOPES,
      redirectUri: this.config.get('MS_REDIRECT_URI', { infer: true }),
      state,
      codeChallenge: challenge,
      codeChallengeMethod: 'S256',
      prompt: 'select_account',
    });
    return { url, state, codeVerifier: verifier };
  }

  /** Step 2 of login: trade the code (plus the PKCE verifier) for tokens. */
  async completeLogin(
    code: string,
    codeVerifier: string,
  ): Promise<LoginResult> {
    const app = this.buildApp(); // fresh app, so its cache holds only this login
    const result = await app.acquireTokenByCode({
      code,
      codeVerifier,
      scopes: SCOPES,
      redirectUri: this.config.get('MS_REDIRECT_URI', { infer: true }),
    });
    if (!result.account) {
      throw new Error('Microsoft returned no account');
    }
    return {
      homeAccountId: result.account.homeAccountId,
      accessToken: result.accessToken,
      serializedCache: app.getTokenCache().serialize(),
    };
  }

  /** Stores (or replaces) the user's encrypted cache and clears any reconnect flag. */
  connect(
    userId: string,
    homeAccountId: string,
    serializedCache: string,
  ): Promise<void> {
    // In the user's queue, so an older refresh still in flight can't overwrite
    // the new cache or flip the fresh account back to NEEDS_RECONNECT.
    return this.withUserLock(userId, () =>
      this.accounts.upsert(
        userId,
        homeAccountId,
        this.crypto.encrypt(serializedCache, userId),
      ),
    );
  }

  /** What GraphClient calls to get a token for this user. */
  forUser(userId: string): GraphTokenSource {
    return {
      getAccessToken: (forceRefresh) =>
        this.getAccessToken(userId, forceRefresh),
    };
  }

  getAccessToken(userId: string, forceRefresh = false): Promise<string> {
    return this.withUserLock(userId, () =>
      this.getAccessTokenLocked(userId, forceRefresh),
    );
  }

  /** Throws 409 unless the user has a Microsoft login that works. */
  async assertConnected(userId: string): Promise<void> {
    await this.connectedAccount(userId);
  }

  /** Ids of users whose Outlook login works, for the interval sync. */
  findConnectedUserIds(): Promise<string[]> {
    return this.accounts.findConnectedUserIds();
  }

  /** The user's account row, or a 409 if there is none or it needs a new login. */
  private async connectedAccount(userId: string) {
    const row = await this.accounts.find(userId);
    if (!row) {
      throw new OutlookReconnectRequiredException('Outlook is not connected');
    }
    if (row.status === MicrosoftAccountStatus.NEEDS_RECONNECT) {
      throw new OutlookReconnectRequiredException();
    }
    return row;
  }

  private async getAccessTokenLocked(
    userId: string,
    forceRefresh: boolean,
  ): Promise<string> {
    const row = await this.connectedAccount(userId);

    let cache: string;
    try {
      cache = this.crypto.decrypt(row.encryptedTokenCache, userId);
    } catch (error) {
      if (error instanceof DecryptionError) {
        this.logger.warn('Stored token cache could not be decrypted');
        await this.accounts.markNeedsReconnect(userId);
        throw new OutlookReconnectRequiredException();
      }
      throw error;
    }

    const app = this.buildApp({
      beforeCacheAccess: (context) => {
        context.tokenCache.deserialize(cache);
        return Promise.resolve();
      },
      afterCacheAccess: async (context) => {
        if (!context.cacheHasChanged) return;
        cache = context.tokenCache.serialize();
        await this.accounts.saveCache(
          userId,
          this.crypto.encrypt(cache, userId),
        );
      },
    });

    const account = await app
      .getTokenCache()
      .getAccountByHomeId(row.homeAccountId);
    if (!account) {
      await this.accounts.markNeedsReconnect(userId);
      throw new OutlookReconnectRequiredException();
    }

    try {
      const result = await app.acquireTokenSilent({
        account,
        scopes: SCOPES,
        forceRefresh,
      });
      return result.accessToken;
    } catch (error) {
      if (!needsReconnect(error)) throw error; // network trouble etc.: no reconnect
      // Log the code only.
      this.logger.warn(
        `Microsoft refused the refresh (${(error as AuthError).errorCode})`,
      );
      await this.accounts.markNeedsReconnect(userId);
      throw new OutlookReconnectRequiredException();
    }
  }

  private buildApp(cachePlugin?: ICachePlugin): ConfidentialClientApplication {
    return new ConfidentialClientApplication({
      auth: {
        clientId: this.config.get('MS_CLIENT_ID', { infer: true }),
        authority: this.config.get('MS_AUTHORITY', { infer: true }),
        clientSecret: this.config.get('MS_CLIENT_SECRET', { infer: true }),
      },
      cache: { cachePlugin },
    });
  }

  /** Runs `task` after every earlier task for the same user has finished. */
  private async withUserLock<T>(
    userId: string,
    task: () => Promise<T>,
  ): Promise<T> {
    const previous = this.locks.get(userId) ?? Promise.resolve();
    const run = previous.then(task);
    const tail = run.catch(() => undefined); // a failure must not block the queue
    this.locks.set(userId, tail);
    try {
      return await run;
    } finally {
      if (this.locks.get(userId) === tail) this.locks.delete(userId);
    }
  }
}
