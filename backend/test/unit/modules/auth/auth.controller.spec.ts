import { Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { EnvironmentVariables } from '../../../../src/config/env.validation';
import { AuthController } from '../../../../src/modules/auth/auth.controller';
import { AuthService } from '../../../../src/modules/auth/auth.service';
import { SESSION_COOKIE_NAME } from '../../../../src/modules/auth/session';

const FRONTEND = 'http://localhost:5173';

interface FakeSession {
  oauth?: { state: string; codeVerifier: string };
  userId?: string;
  save: jest.Mock;
  regenerate: jest.Mock;
  destroy: jest.Mock;
}

describe('AuthController', () => {
  const auth = {
    assertMicrosoftMode: jest.fn(),
    beginLogin: jest.fn(),
    completeLogin: jest.fn(),
    getMe: jest.fn(),
    disconnect: jest.fn(),
  };
  const redirect = jest.fn();
  const clearCookie = jest.fn();
  let session: FakeSession;
  let req: Request;
  let res: Response;
  let controller: AuthController;

  /** express-session regenerate() swaps in an empty session. */
  const makeSession = (oauth?: FakeSession['oauth']): FakeSession => {
    const created: FakeSession = {
      oauth,
      save: jest.fn((cb: (err?: unknown) => void) => cb()),
      regenerate: jest.fn((cb: (err?: unknown) => void) => {
        // The new session has no oauth data and no user yet.
        const fresh = makeSession();
        fresh.regenerate = created.regenerate;
        session = fresh;
        (req as unknown as { session: FakeSession }).session = fresh;
        cb();
      }),
      destroy: jest.fn((cb: (err?: unknown) => void) => cb()),
    };
    return created;
  };

  const callback = (query: {
    code?: unknown;
    state?: unknown;
    error?: unknown;
  }) => controller.callback(query.code, query.state, query.error, req, res);

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    session = makeSession({ state: 'good-state', codeVerifier: 'verifier-1' });
    req = { session } as unknown as Request;
    res = { redirect, clearCookie } as unknown as Response;
    auth.beginLogin.mockResolvedValue({
      url: 'https://login.microsoftonline.com/authorize?x=1',
      state: 'good-state',
      codeVerifier: 'verifier-1',
    });
    auth.completeLogin.mockResolvedValue('user-1');

    controller = new AuthController(
      auth as unknown as AuthService,
      {
        get: () => FRONTEND,
      } as unknown as ConfigService<EnvironmentVariables, true>,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('login', () => {
    it('keeps the state and verifier in the session, then redirects to Microsoft', async () => {
      session = makeSession();
      req = { session } as unknown as Request;

      await controller.login(req, res);

      expect(session.oauth).toEqual({
        state: 'good-state',
        codeVerifier: 'verifier-1',
      });
      expect(session.save).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(
        'https://login.microsoftonline.com/authorize?x=1',
      );
    });

    it('saves the session before redirecting', async () => {
      session = makeSession();
      req = { session } as unknown as Request;
      const order: string[] = [];
      session.save.mockImplementation((cb: () => void) => {
        order.push('save');
        cb();
      });
      redirect.mockImplementation(() => order.push('redirect'));

      await controller.login(req, res);

      expect(order).toEqual(['save', 'redirect']);
    });

    it('does nothing in demo mode', async () => {
      auth.assertMicrosoftMode.mockImplementation(() => {
        throw new NotFoundException();
      });

      await expect(controller.login(req, res)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(auth.beginLogin).not.toHaveBeenCalled();
    });
  });

  describe('callback: the state check', () => {
    it('rejects a wrong state, and does not exchange the code', async () => {
      await callback({ code: 'c', state: 'wrong-state' });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
      expect(session.userId).toBeUndefined();
    });

    it('rejects a missing state', async () => {
      await callback({ code: 'c' });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('rejects a state of the wrong type, such as a repeated query value', async () => {
      await callback({ code: 'c', state: ['good-state', 'good-state'] });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('rejects a callback when no login was started in this session', async () => {
      session = makeSession(undefined);
      req = { session } as unknown as Request;

      await callback({ code: 'c', state: 'good-state' });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('lets each login attempt be used once only', async () => {
      await callback({ code: 'c', state: 'good-state' });
      // Same browser session, same state, second time. regenerate() gave it a
      // new session without the saved login data.
      await callback({ code: 'c', state: 'good-state' });

      expect(auth.completeLogin).toHaveBeenCalledTimes(1);
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('uses up the login data even when the state is wrong', async () => {
      await callback({ code: 'c', state: 'wrong' });

      expect(session.oauth).toBeUndefined();
    });

    it('does not touch Microsoft in demo mode', async () => {
      auth.assertMicrosoftMode.mockImplementation(() => {
        throw new NotFoundException();
      });

      await expect(
        callback({ code: 'c', state: 'good-state' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(auth.completeLogin).not.toHaveBeenCalled();
    });
  });

  describe('callback: a good login', () => {
    it('exchanges the code with the saved verifier', async () => {
      await callback({ code: 'the-code', state: 'good-state' });

      expect(auth.completeLogin).toHaveBeenCalledWith('the-code', 'verifier-1');
    });

    it('starts a new session id, puts the user in it, saves, and goes to the frontend', async () => {
      const original = session;

      await callback({ code: 'c', state: 'good-state' });

      expect(original.regenerate).toHaveBeenCalled();
      expect(session).not.toBe(original);
      expect(session.userId).toBe('user-1');
      expect(session.save).toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/`);
    });

    it('rejects a missing or empty code', async () => {
      await callback({ state: 'good-state' });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('rejects a code that is not a string', async () => {
      await callback({ code: ['a', 'b'], state: 'good-state' });

      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });
  });

  describe('callback: when sign-in does not work', () => {
    it('sends the browser back to the frontend when the user says no', async () => {
      await callback({ state: 'good-state', error: 'access_denied' });

      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=denied`);
      expect(auth.completeLogin).not.toHaveBeenCalled();
      expect(session.userId).toBeUndefined();
    });

    it('checks the state before it looks at an error', async () => {
      await callback({ state: 'wrong', error: 'access_denied' });

      expect(redirect).toHaveBeenCalledTimes(1);
      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
    });

    it('sends the browser to the frontend, not a JSON page, when the exchange fails', async () => {
      auth.completeLogin.mockRejectedValue(
        new Error('Microsoft sign-in failed'),
      );

      await callback({ code: 'c', state: 'good-state' });

      expect(redirect).toHaveBeenCalledWith(`${FRONTEND}/?login=failed`);
      expect(session.userId).toBeUndefined();
    });

    it('does not put anything from the failure in the redirect URL', async () => {
      auth.completeLogin.mockRejectedValue(
        new Error('secret-token-in-message'),
      );

      await callback({ code: 'c', state: 'good-state' });

      expect(String((redirect.mock.calls as unknown[][])[0][0])).not.toContain(
        'secret',
      );
    });
  });

  describe('me, logout and disconnect', () => {
    it('me returns the service answer', async () => {
      auth.getMe.mockResolvedValue({ id: 'user-1' });

      await expect(controller.me('user-1')).resolves.toEqual({ id: 'user-1' });
    });

    it('logout destroys the session and clears the cookie', async () => {
      await controller.logout(req, res);

      expect(session.destroy).toHaveBeenCalled();
      expect(clearCookie).toHaveBeenCalledWith(SESSION_COOKIE_NAME);
    });

    it('disconnect deletes the stored tokens', async () => {
      await controller.disconnect('user-1');

      expect(auth.disconnect).toHaveBeenCalledWith('user-1');
    });
  });
});
