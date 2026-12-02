import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AuthGuard } from '../../../../src/common/guards/auth.guard';
import { AuthenticatedRequest } from '../../../../src/common/guards/authenticated-request';
import { AuthMode } from '../../../../src/config/auth-mode.enum';
import { EnvironmentVariables } from '../../../../src/config/env.validation';

describe('AuthGuard', () => {
  const getAllAndOverride = jest.fn();
  const configGet = jest.fn();
  const query = jest.fn();
  let guard: AuthGuard;

  /** Minimal fake of the ExecutionContext the guard reads from. */
  const contextFor = (request: Partial<AuthenticatedRequest>) =>
    ({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => request }),
    }) as unknown as ExecutionContext;

  beforeEach(() => {
    jest.resetAllMocks();
    getAllAndOverride.mockReturnValue(false);
    configGet.mockReturnValue(AuthMode.DEMO);

    guard = new AuthGuard(
      { getAllAndOverride } as unknown as Reflector,
      { get: configGet } as unknown as ConfigService<
        EnvironmentVariables,
        true
      >,
      { query } as unknown as DataSource,
    );
  });

  it('lets @Public() routes through without touching the database', async () => {
    getAllAndOverride.mockReturnValue(true);

    await expect(guard.canActivate(contextFor({}))).resolves.toBe(true);
    expect(query).not.toHaveBeenCalled();
  });

  it('in demo mode, puts the demo user id on the request', async () => {
    query.mockResolvedValue([{ id: 'user-1' }]);
    const request: Partial<AuthenticatedRequest> = {};

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.userId).toBe('user-1');
  });

  it('looks the demo user up with a parameterised query', async () => {
    query.mockResolvedValue([{ id: 'user-1' }]);

    await guard.canActivate(contextFor({}));

    expect(query).toHaveBeenCalledWith(expect.stringContaining('$1'), [
      'demo@scout.local',
    ]);
  });

  it('picks up a re-seeded demo user, because the id is not cached', async () => {
    query
      .mockResolvedValueOnce([{ id: 'user-1' }])
      .mockResolvedValueOnce([{ id: 'user-2' }]);
    const first: Partial<AuthenticatedRequest> = {};
    const second: Partial<AuthenticatedRequest> = {};

    await guard.canActivate(contextFor(first));
    await guard.canActivate(contextFor(second));

    expect(first.userId).toBe('user-1');
    expect(second.userId).toBe('user-2');
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('throws ServiceUnavailable when the demo user is not seeded', async () => {
    query.mockResolvedValue([]);

    await expect(guard.canActivate(contextFor({}))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  describe('in microsoft mode', () => {
    beforeEach(() => configGet.mockReturnValue(AuthMode.MICROSOFT));

    it('throws Unauthorized when there is no session at all', async () => {
      await expect(guard.canActivate(contextFor({}))).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(query).not.toHaveBeenCalled();
    });

    it('throws Unauthorized when the session has no user', async () => {
      const request = { session: {} } as unknown as AuthenticatedRequest;

      await expect(
        guard.canActivate(contextFor(request)),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('puts the session user on the request', async () => {
      const request = {
        session: { userId: 'user-7' },
      } as unknown as AuthenticatedRequest;

      await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
      expect(request.userId).toBe('user-7');
    });

    it('never falls back to the demo user, and never queries the database', async () => {
      const request = {} as AuthenticatedRequest;

      await guard.canActivate(contextFor(request)).catch(() => undefined);

      expect(request.userId).toBeUndefined();
      expect(query).not.toHaveBeenCalled();
    });

    it('still lets @Public() routes through without a session', async () => {
      getAllAndOverride.mockReturnValue(true);

      await expect(guard.canActivate(contextFor({}))).resolves.toBe(true);
    });
  });
});
