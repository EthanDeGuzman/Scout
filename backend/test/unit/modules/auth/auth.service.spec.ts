import {
  BadGatewayException,
  ForbiddenException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthError } from '@azure/msal-node';
import { AuthMode } from '../../../../src/config/auth-mode.enum';
import { EnvironmentVariables } from '../../../../src/config/env.validation';
import { GraphClient } from '../../../../src/integrations/microsoft-graph/graph-client';
import { GraphRequestError } from '../../../../src/integrations/microsoft-graph/graph-request.error';
import { AuthService } from '../../../../src/modules/auth/auth.service';
import { MicrosoftAccountStatus } from '../../../../src/modules/auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../../../../src/modules/auth/microsoft-accounts.repository';
import { MsalService } from '../../../../src/modules/auth/msal.service';
import { UsersRepository } from '../../../../src/modules/auth/users.repository';

describe('AuthService', () => {
  const users = {
    upsertUser: jest.fn(),
    findUser: jest.fn(),
    deleteUser: jest.fn(),
  };
  const accounts = {
    find: jest.fn(),
    findUserId: jest.fn(),
    delete: jest.fn(),
  };
  const msal = {
    startLogin: jest.fn(),
    completeLogin: jest.fn(),
    connect: jest.fn(),
  };
  const request = jest.fn();
  let authMode: AuthMode;
  let service: AuthService;

  const login = {
    homeAccountId: 'home-1',
    accessToken: 'login-access-token',
    serializedCache: '{"cache":true}',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    authMode = AuthMode.MICROSOFT;
    msal.completeLogin.mockResolvedValue(login);
    request.mockResolvedValue({
      displayName: 'Ethan D',
      mail: 'Ethan@Outlook.com',
      userPrincipalName: 'upn@live.com',
    });
    accounts.findUserId.mockResolvedValue(null);
    users.upsertUser.mockResolvedValue('user-1');

    service = new AuthService(
      { get: () => authMode } as unknown as ConfigService<
        EnvironmentVariables,
        true
      >,
      users as unknown as UsersRepository,
      accounts as unknown as MicrosoftAccountsRepository,
      msal as unknown as MsalService,
      { request } as unknown as GraphClient,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('assertMicrosoftMode', () => {
    it('passes in microsoft mode', () => {
      expect(() => service.assertMicrosoftMode()).not.toThrow();
    });

    it('answers as if the route did not exist in demo mode', () => {
      authMode = AuthMode.DEMO;

      expect(() => service.assertMicrosoftMode()).toThrow(NotFoundException);
    });
  });

  describe('completeLogin for a new account', () => {
    it('creates the user from the Outlook email, lower-cased, and returns the id', async () => {
      await expect(service.completeLogin('code', 'verifier')).resolves.toBe(
        'user-1',
      );

      expect(msal.completeLogin).toHaveBeenCalledWith('code', 'verifier');
      expect(users.upsertUser).toHaveBeenCalledWith(
        'ethan@outlook.com',
        'Ethan D',
      );
    });

    it('reads the profile with the new access token and a fixed $select', async () => {
      await service.completeLogin('code', 'verifier');

      const [source, path] = request.mock.calls[0] as [
        { getAccessToken: () => Promise<string> },
        string,
      ];
      await expect(source.getAccessToken()).resolves.toBe('login-access-token');
      expect(path).toBe('/me?$select=displayName,mail,userPrincipalName');
    });

    it('stores the encrypted cache for the user it just made', async () => {
      await service.completeLogin('code', 'verifier');

      expect(msal.connect).toHaveBeenCalledWith(
        'user-1',
        'home-1',
        '{"cache":true}',
      );
    });

    it('falls back to the user principal name when there is no mail', async () => {
      request.mockResolvedValue({
        mail: null,
        userPrincipalName: ' UPN@Live.com ',
      });

      await service.completeLogin('code', 'verifier');

      expect(users.upsertUser).toHaveBeenCalledWith('upn@live.com', null);
    });

    it('answers 502 when Microsoft gives no email at all', async () => {
      request.mockResolvedValue({ displayName: 'No Mail' });

      await expect(service.completeLogin('c', 'v')).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(users.upsertUser).not.toHaveBeenCalled();
      expect(msal.connect).not.toHaveBeenCalled();
    });
  });

  describe('completeLogin for an account we already know', () => {
    it('reuses the user and ignores a changed email', async () => {
      accounts.findUserId.mockResolvedValue('user-9');
      request.mockResolvedValue({ mail: 'brand-new-alias@outlook.com' });

      await expect(service.completeLogin('c', 'v')).resolves.toBe('user-9');

      expect(accounts.findUserId).toHaveBeenCalledWith('home-1');
      expect(users.upsertUser).not.toHaveBeenCalled();
      expect(msal.connect).toHaveBeenCalledWith(
        'user-9',
        'home-1',
        '{"cache":true}',
      );
    });

    it('does not need an email from Microsoft for a returning account', async () => {
      accounts.findUserId.mockResolvedValue('user-9');
      request.mockResolvedValue({});

      await expect(service.completeLogin('c', 'v')).resolves.toBe('user-9');
    });
  });

  describe('completeLogin failures', () => {
    it('answers 401 when Microsoft rejects the code, and logs only the code', async () => {
      msal.completeLogin.mockRejectedValue(
        new AuthError('invalid_grant', 'cid', 'secret details of the failure'),
      );

      await expect(service.completeLogin('c', 'v')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );

      const logged = (Logger.prototype.warn as jest.Mock).mock.calls
        .flat()
        .map(String)
        .join('\n');
      expect(logged).toContain('invalid_grant');
      expect(logged).not.toContain('secret details');
      expect(request).not.toHaveBeenCalled();
    });

    it('answers 502 when the profile cannot be read, and stores nothing', async () => {
      request.mockRejectedValue(new GraphRequestError(503, null, null, 'c'));

      await expect(service.completeLogin('c', 'v')).rejects.toBeInstanceOf(
        BadGatewayException,
      );
      expect(users.upsertUser).not.toHaveBeenCalled();
      expect(msal.connect).not.toHaveBeenCalled();
    });
  });

  describe('getMe', () => {
    const user = { id: 'user-1', email: 'me@outlook.com', displayName: 'Me' };

    it('reports a connected account', async () => {
      users.findUser.mockResolvedValue(user);
      accounts.find.mockResolvedValue({
        status: MicrosoftAccountStatus.CONNECTED,
      });

      await expect(service.getMe('user-1')).resolves.toEqual({
        ...user,
        authMode: AuthMode.MICROSOFT,
        outlookStatus: 'CONNECTED',
      });
    });

    it('reports an account that needs reconnecting', async () => {
      users.findUser.mockResolvedValue(user);
      accounts.find.mockResolvedValue({
        status: MicrosoftAccountStatus.NEEDS_RECONNECT,
      });

      const me = await service.getMe('user-1');

      expect(me.outlookStatus).toBe('NEEDS_RECONNECT');
    });

    it('reports NOT_CONNECTED when there is no account', async () => {
      users.findUser.mockResolvedValue(user);
      accounts.find.mockResolvedValue(null);

      const me = await service.getMe('user-1');

      expect(me.outlookStatus).toBe('NOT_CONNECTED');
    });

    it('reports the auth mode', async () => {
      authMode = AuthMode.DEMO;
      users.findUser.mockResolvedValue(user);
      accounts.find.mockResolvedValue(null);

      const me = await service.getMe('user-1');

      expect(me.authMode).toBe(AuthMode.DEMO);
    });

    it('answers 404 when the user is gone', async () => {
      users.findUser.mockResolvedValue(null);

      await expect(service.getMe('user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('never includes token data', async () => {
      users.findUser.mockResolvedValue(user);
      accounts.find.mockResolvedValue({
        status: MicrosoftAccountStatus.CONNECTED,
        encryptedTokenCache: 'v1.secret',
        homeAccountId: 'home',
      });

      const me = await service.getMe('user-1');

      expect(JSON.stringify(me)).not.toMatch(/secret|home/);
    });
  });

  describe('disconnect', () => {
    it('deletes the stored Microsoft account', async () => {
      await service.disconnect('user-1');

      expect(accounts.delete).toHaveBeenCalledWith('user-1');
    });
  });

  describe('deleteAccount', () => {
    it('deletes the user', async () => {
      await service.deleteAccount('user-1');

      expect(users.deleteUser).toHaveBeenCalledWith('user-1');
    });

    it('refuses in demo mode, so the seeded user cannot be wiped', async () => {
      authMode = AuthMode.DEMO;

      await expect(service.deleteAccount('user-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(users.deleteUser).not.toHaveBeenCalled();
    });
  });
});
