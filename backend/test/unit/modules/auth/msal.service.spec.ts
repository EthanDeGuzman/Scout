import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AuthError,
  ConfidentialClientApplication,
  ICachePlugin,
  InteractionRequiredAuthError,
} from '@azure/msal-node';
import {
  CryptoService,
  DecryptionError,
} from '../../../../src/common/crypto/crypto.service';
import { OutlookReconnectRequiredException } from '../../../../src/common/errors/outlook-reconnect-required.exception';
import { EnvironmentVariables } from '../../../../src/config/env.validation';
import { MicrosoftAccountStatus } from '../../../../src/modules/auth/microsoft-account-status.enum';
import {
  MicrosoftAccountRow,
  MicrosoftAccountsRepository,
} from '../../../../src/modules/auth/microsoft-accounts.repository';
import { MsalService } from '../../../../src/modules/auth/msal.service';

// Replace only the app class. The real error classes stay, because the
// service decides what to do by their type.
jest.mock('@azure/msal-node', () => ({
  ...jest.requireActual<object>('@azure/msal-node'),
  ConfidentialClientApplication: jest.fn(),
}));

const settings: Record<string, string> = {
  MS_CLIENT_ID: 'client-id',
  MS_CLIENT_SECRET: 'client-secret',
  MS_AUTHORITY: 'https://login.microsoftonline.com/consumers',
  MS_REDIRECT_URI: 'http://localhost:3001/api/v1/auth/microsoft/callback',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'),
};
const config = {
  get: (key: string) => settings[key],
} as unknown as ConfigService<EnvironmentVariables, true>;

const USER = 'user-1';
const HOME_ACCOUNT = 'home-1';
const ACCOUNT = { homeAccountId: HOME_ACCOUNT, username: 'me@outlook.com' };

/** A promise we resolve by hand, to hold a refresh open. */
function deferred<T = void>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

/** The first argument of the nth call to a mock, typed. */
const firstArg = <T = unknown>(mock: jest.Mock, n = 0): T =>
  (mock.mock.calls as unknown[][])[n][0] as T;

describe('MsalService', () => {
  const AppMock = ConfidentialClientApplication as unknown as jest.Mock;
  const crypto = new CryptoService(config);

  const accounts = {
    find: jest.fn<Promise<MicrosoftAccountRow | null>, [string]>(),
    upsert: jest.fn(),
    saveCache: jest.fn(),
    markNeedsReconnect: jest.fn(),
    findConnectedUserIds: jest.fn(),
  };

  // What the fake MSAL app does. Tests change these.
  const getAccountByHomeId = jest.fn();
  const acquireTokenSilent = jest.fn();
  const acquireTokenByCode = jest.fn();
  const getAuthCodeUrl = jest.fn();
  const serialize = jest.fn();
  let plugin: ICachePlugin | undefined;
  /** What MSAL's cache holds after the fake refresh. */
  let tokenCache: { deserialize: jest.Mock; serialize: jest.Mock };

  let service: MsalService;

  const storedRow = (
    overrides: Partial<MicrosoftAccountRow> = {},
  ): MicrosoftAccountRow => ({
    homeAccountId: HOME_ACCOUNT,
    encryptedTokenCache: crypto.encrypt('{"old":"cache"}', USER),
    status: MicrosoftAccountStatus.CONNECTED,
    ...overrides,
  });

  /** Runs the cache plugin hooks around a fake refresh, like MSAL does. */
  const runWithPlugin = async <T>(
    changed: boolean,
    work: () => Promise<T>,
  ): Promise<T> => {
    const context = {
      tokenCache,
      cacheHasChanged: changed,
    } as unknown as Parameters<ICachePlugin['beforeCacheAccess']>[0];
    await plugin?.beforeCacheAccess(context);
    const result = await work();
    await plugin?.afterCacheAccess(context);
    return result;
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    plugin = undefined;
    tokenCache = {
      deserialize: jest.fn(),
      serialize: jest.fn().mockReturnValue('{"new":"cache"}'),
    };

    AppMock.mockImplementation(
      (options: { cache?: { cachePlugin?: ICachePlugin } }) => {
        plugin = options.cache?.cachePlugin;
        return {
          getAuthCodeUrl,
          acquireTokenByCode,
          acquireTokenSilent: (request: unknown) =>
            runWithPlugin(
              true,
              () => acquireTokenSilent(request) as Promise<unknown>,
            ),
          getTokenCache: () => ({ getAccountByHomeId, serialize }),
        };
      },
    );

    getAccountByHomeId.mockResolvedValue(ACCOUNT);
    acquireTokenSilent.mockResolvedValue({ accessToken: 'access-1' });
    getAuthCodeUrl.mockResolvedValue('https://login.example/authorize?x=1');
    serialize.mockReturnValue('{"login":"cache"}');
    accounts.find.mockResolvedValue(storedRow());

    service = new MsalService(
      config,
      crypto,
      accounts as unknown as MicrosoftAccountsRepository,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('startLogin', () => {
    it('builds a PKCE sign-in URL with the right scopes and redirect', async () => {
      const login = await service.startLogin();

      expect(login.url).toBe('https://login.example/authorize?x=1');
      expect(getAuthCodeUrl).toHaveBeenCalledWith(
        expect.objectContaining({
          scopes: [
            'User.Read',
            'Mail.Read',
            'Mail.ReadWrite',
            'offline_access',
          ],
          redirectUri: settings.MS_REDIRECT_URI,
          codeChallengeMethod: 'S256',
          state: login.state,
        }),
      );
    });

    it('asks for Mail.ReadWrite (drafts) but never Mail.Send', async () => {
      await service.startLogin();

      const { scopes } = firstArg<{ scopes: string[] }>(getAuthCodeUrl);
      expect(scopes).toContain('Mail.ReadWrite');
      expect(scopes.join(' ')).not.toMatch(/Send/);
    });

    it('sends the PKCE challenge, and keeps the verifier to itself', async () => {
      const login = await service.startLogin();

      const { codeChallenge } = firstArg<{ codeChallenge: string }>(
        getAuthCodeUrl,
      );
      expect(codeChallenge).toBeTruthy();
      expect(codeChallenge).not.toBe(login.codeVerifier);
      expect(login.codeVerifier.length).toBeGreaterThanOrEqual(43);
    });

    it('makes a fresh random state and verifier every time', async () => {
      const first = await service.startLogin();
      const second = await service.startLogin();

      expect(first.state).not.toBe(second.state);
      expect(first.codeVerifier).not.toBe(second.codeVerifier);
      expect(first.state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    });
  });

  describe('completeLogin', () => {
    it('trades the code and the verifier for tokens and returns the cache', async () => {
      acquireTokenByCode.mockResolvedValue({
        account: ACCOUNT,
        accessToken: 'access-login',
      });

      const result = await service.completeLogin('the-code', 'the-verifier');

      expect(acquireTokenByCode).toHaveBeenCalledWith(
        expect.objectContaining({
          code: 'the-code',
          codeVerifier: 'the-verifier',
          redirectUri: settings.MS_REDIRECT_URI,
        }),
      );
      expect(result).toEqual({
        homeAccountId: HOME_ACCOUNT,
        accessToken: 'access-login',
        serializedCache: '{"login":"cache"}',
      });
    });

    it('fails when Microsoft returns no account', async () => {
      acquireTokenByCode.mockResolvedValue({ account: null, accessToken: 'a' });

      await expect(service.completeLogin('c', 'v')).rejects.toThrow(
        'Microsoft returned no account',
      );
    });

    it('lets a rejected code through as an error', async () => {
      acquireTokenByCode.mockRejectedValue(
        new AuthError('invalid_grant', 'cid', 'code already used'),
      );

      await expect(service.completeLogin('c', 'v')).rejects.toBeInstanceOf(
        AuthError,
      );
    });
  });

  describe('connect', () => {
    it('stores the cache encrypted, bound to the user id', async () => {
      await service.connect(USER, HOME_ACCOUNT, '{"secret":"tokens"}');

      const [userId, home, stored] = accounts.upsert.mock.calls[0] as [
        string,
        string,
        string,
      ];
      expect(userId).toBe(USER);
      expect(home).toBe(HOME_ACCOUNT);
      expect(stored).not.toContain('tokens');
      expect(crypto.decrypt(stored, USER)).toBe('{"secret":"tokens"}');
      expect(() => crypto.decrypt(stored, 'someone-else')).toThrow(
        DecryptionError,
      );
    });
  });

  describe('getAccessToken', () => {
    it('returns the token MSAL gives', async () => {
      await expect(service.getAccessToken(USER)).resolves.toBe('access-1');
    });

    it('passes forceRefresh on to MSAL', async () => {
      await service.getAccessToken(USER, true);
      await service.getAccessToken(USER);

      expect(firstArg(acquireTokenSilent, 0)).toMatchObject({
        forceRefresh: true,
        account: ACCOUNT,
      });
      expect(firstArg(acquireTokenSilent, 1)).toMatchObject({
        forceRefresh: false,
      });
    });

    it('loads the decrypted cache into MSAL before use', async () => {
      await service.getAccessToken(USER);

      expect(tokenCache.deserialize).toHaveBeenCalledWith('{"old":"cache"}');
    });

    it('saves the cache, encrypted for this user, when MSAL changed it', async () => {
      await service.getAccessToken(USER);

      expect(accounts.saveCache).toHaveBeenCalledTimes(1);
      const [userId, stored] = accounts.saveCache.mock.calls[0] as [
        string,
        string,
      ];
      expect(userId).toBe(USER);
      expect(stored).not.toContain('new');
      expect(crypto.decrypt(stored, USER)).toBe('{"new":"cache"}');
    });

    it('does not write when the cache did not change', async () => {
      AppMock.mockImplementation(
        (options: { cache?: { cachePlugin?: ICachePlugin } }) => {
          plugin = options.cache?.cachePlugin;
          return {
            getTokenCache: () => ({ getAccountByHomeId }),
            acquireTokenSilent: () =>
              runWithPlugin(false, () =>
                Promise.resolve({ accessToken: 'access-2' }),
              ),
          };
        },
      );

      await service.getAccessToken(USER);

      expect(accounts.saveCache).not.toHaveBeenCalled();
    });

    it('asks MSAL for the account saved with this user', async () => {
      await service.getAccessToken(USER);

      expect(getAccountByHomeId).toHaveBeenCalledWith(HOME_ACCOUNT);
    });
  });

  describe('when Microsoft will not give a token without the user', () => {
    it.each([
      [
        'InteractionRequiredAuthError (invalid_grant)',
        () => new InteractionRequiredAuthError('invalid_grant', 'cid'),
      ],
      [
        'InteractionRequiredAuthError (interaction_required)',
        () => new InteractionRequiredAuthError('interaction_required', 'cid'),
      ],
      [
        'InteractionRequiredAuthError (refresh_token_expired)',
        () => new InteractionRequiredAuthError('refresh_token_expired', 'cid'),
      ],
      [
        'AuthError with code invalid_grant',
        () => new AuthError('invalid_grant', 'cid'),
      ],
      [
        'AuthError with code consent_required',
        () => new AuthError('consent_required', 'cid'),
      ],
    ])(
      'marks the account NEEDS_RECONNECT and throws on %s',
      async (_name, makeError) => {
        acquireTokenSilent.mockRejectedValue(makeError());

        await expect(service.getAccessToken(USER)).rejects.toBeInstanceOf(
          OutlookReconnectRequiredException,
        );
        expect(accounts.markNeedsReconnect).toHaveBeenCalledWith(USER);
      },
    );

    it('does not log the error message, only its code', async () => {
      acquireTokenSilent.mockRejectedValue(
        new InteractionRequiredAuthError(
          'invalid_grant',
          'cid',
          'refresh-token-value-here',
        ),
      );

      await service.getAccessToken(USER).catch(() => undefined);

      const logged = (Logger.prototype.warn as jest.Mock).mock.calls
        .flat()
        .map(String)
        .join('\n');
      expect(logged).toContain('invalid_grant');
      expect(logged).not.toContain('refresh-token-value-here');
    });

    it('marks it when the account is missing from the cache', async () => {
      getAccountByHomeId.mockResolvedValue(null);

      await expect(service.getAccessToken(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(accounts.markNeedsReconnect).toHaveBeenCalledWith(USER);
      expect(acquireTokenSilent).not.toHaveBeenCalled();
    });

    it('marks it when the stored cache cannot be decrypted', async () => {
      accounts.find.mockResolvedValue(
        storedRow({
          encryptedTokenCache: crypto.encrypt('{"a":1}', 'another-user'),
        }),
      );

      await expect(service.getAccessToken(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(accounts.markNeedsReconnect).toHaveBeenCalledWith(USER);
      expect(AppMock).not.toHaveBeenCalled();
    });

    it('refuses without calling Microsoft when no account is stored', async () => {
      accounts.find.mockResolvedValue(null);

      await expect(service.getAccessToken(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(AppMock).not.toHaveBeenCalled();
    });

    it('refuses without calling Microsoft when it is already flagged', async () => {
      accounts.find.mockResolvedValue(
        storedRow({ status: MicrosoftAccountStatus.NEEDS_RECONNECT }),
      );

      await expect(service.getAccessToken(USER)).rejects.toBeInstanceOf(
        OutlookReconnectRequiredException,
      );
      expect(AppMock).not.toHaveBeenCalled();
    });
  });

  describe('assertConnected', () => {
    it('resolves for a connected account', async () => {
      await expect(service.assertConnected(USER)).resolves.toBeUndefined();
    });

    it('says Outlook is not connected when there is no account', async () => {
      accounts.find.mockResolvedValue(null);

      const error: unknown = await service
        .assertConnected(USER)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(OutlookReconnectRequiredException);
      expect((error as Error).message).toBe('Outlook is not connected');
    });

    it('asks for a reconnect when the account is flagged', async () => {
      accounts.find.mockResolvedValue(
        storedRow({ status: MicrosoftAccountStatus.NEEDS_RECONNECT }),
      );

      const error: unknown = await service
        .assertConnected(USER)
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(OutlookReconnectRequiredException);
      expect((error as Error).message).toBe('Outlook needs to be reconnected');
    });
  });

  describe('findConnectedUserIds', () => {
    it('passes through the repository result', async () => {
      accounts.findConnectedUserIds.mockResolvedValue(['u1', 'u2']);

      await expect(service.findConnectedUserIds()).resolves.toEqual([
        'u1',
        'u2',
      ]);
    });
  });

  describe('when the trouble is not the login', () => {
    it.each([
      ['a network error', () => new Error('ECONNRESET')],
      ['an unrelated AuthError', () => new AuthError('network_error', 'cid')],
      ['a server error', () => new AuthError('temporarily_unavailable', 'cid')],
    ])(
      'rethrows %s and does not flag the account',
      async (_name, makeError) => {
        const failure = makeError();
        acquireTokenSilent.mockRejectedValue(failure);

        await expect(service.getAccessToken(USER)).rejects.toBe(failure);
        expect(accounts.markNeedsReconnect).not.toHaveBeenCalled();
      },
    );
  });

  describe('one refresh at a time per user', () => {
    /** Makes acquireTokenSilent slow, and records how many run together. */
    function trackConcurrency() {
      const stats = { active: 0, maxActive: 0, order: [] as string[] };
      const gates: ReturnType<typeof deferred<void>>[] = [];
      acquireTokenSilent.mockImplementation(async () => {
        stats.active++;
        stats.maxActive = Math.max(stats.maxActive, stats.active);
        const gate = deferred();
        gates.push(gate);
        const id = `call-${gates.length}`;
        stats.order.push(`start ${id}`);
        await gate.promise;
        stats.order.push(`end ${id}`);
        stats.active--;
        return { accessToken: id };
      });
      return { stats, gates };
    }

    it('runs two requests for the same user one after the other', async () => {
      const { stats, gates } = trackConcurrency();

      const first = service.getAccessToken(USER);
      const second = service.getAccessToken(USER);
      await tick();
      expect(gates).toHaveLength(1); // the second is still waiting

      gates[0].resolve();
      await first;
      await tick();
      gates[1].resolve();
      await second;

      expect(stats.maxActive).toBe(1);
      expect(stats.order).toEqual([
        'start call-1',
        'end call-1',
        'start call-2',
        'end call-2',
      ]);
    });

    it('lets different users refresh at the same time', async () => {
      const { stats, gates } = trackConcurrency();
      accounts.find.mockImplementation((userId) =>
        Promise.resolve(
          storedRow({
            encryptedTokenCache: crypto.encrypt('{"a":1}', userId),
          }),
        ),
      );

      const first = service.getAccessToken('user-1');
      const second = service.getAccessToken('user-2');
      await tick();
      expect(gates).toHaveLength(2);

      gates.forEach((gate) => gate.resolve());
      await Promise.all([first, second]);

      expect(stats.maxActive).toBe(2);
    });

    it('keeps going after a request fails', async () => {
      acquireTokenSilent
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce({ accessToken: 'second' });

      const first = service.getAccessToken(USER);
      const second = service.getAccessToken(USER);

      await expect(first).rejects.toThrow('network');
      await expect(second).resolves.toBe('second');
    });

    it('makes a reconnect wait for a refresh already in flight', async () => {
      const { gates } = trackConcurrency();

      const refresh = service.getAccessToken(USER);
      await tick();
      const connect = service.connect(USER, HOME_ACCOUNT, '{"fresh":"login"}');
      await tick();
      expect(accounts.upsert).not.toHaveBeenCalled();

      gates[0].resolve();
      await refresh;
      await connect;

      expect(accounts.upsert).toHaveBeenCalledTimes(1);
    });

    it('forUser hands out a token source that uses the same queue', async () => {
      const source = service.forUser(USER);

      await expect(source.getAccessToken(true)).resolves.toBe('access-1');
      expect(firstArg(acquireTokenSilent, 0)).toMatchObject({
        forceRefresh: true,
      });
    });
  });
});
