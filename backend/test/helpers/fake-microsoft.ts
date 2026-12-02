import { INestApplication } from '@nestjs/common';
import { TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { CryptoService } from '../../src/common/crypto/crypto.service';
import { GraphClient } from '../../src/integrations/microsoft-graph/graph-client';
import { OutlookReconnectRequiredException } from '../../src/common/errors/outlook-reconnect-required.exception';
import { MicrosoftAccountStatus } from '../../src/modules/auth/microsoft-account-status.enum';
import { MicrosoftAccountsRepository } from '../../src/modules/auth/microsoft-accounts.repository';
import { MsalService } from '../../src/modules/auth/msal.service';

export type Agent = ReturnType<typeof request.agent>;

/** The secret inside the fake token cache. Tests check it never reaches the database. */
export const FAKE_CACHE_SECRET = 'fake-cache-secret-value';

export interface Profile {
  email: string;
  homeAccountId: string;
  displayName?: string;
}

/**
 * A stand-in for Microsoft: no MSAL, no network. The real controllers,
 * sessions, guard, services and database run around it.
 */
export function createFakeMicrosoft() {
  let loginCount = 0;
  let app: INestApplication<App> | undefined;

  const msal = {
    startLogin: jest.fn(),
    completeLogin: jest.fn(),
    connect: jest.fn(),
    forUser: jest.fn(),
    assertConnected: jest.fn(),
    findConnectedUserIds: jest.fn(),
  };
  const graphRequest = jest.fn();

  /** Puts every fake back to its defaults. Call it in beforeEach. */
  function reset(): void {
    loginCount = 0;
    msal.startLogin.mockReset().mockImplementation(() => {
      const n = ++loginCount;
      return Promise.resolve({
        url: `https://login.example/authorize?state=state-${n}`,
        state: `state-${n}`,
        codeVerifier: `verifier-${n}`,
      });
    });
    msal.completeLogin.mockReset().mockResolvedValue({
      homeAccountId: 'e2e-home-default',
      accessToken: 'fake-access-token',
      serializedCache: `{"cache":"${FAKE_CACHE_SECRET}"}`,
    });
    msal.connect
      .mockReset()
      .mockImplementation(
        (userId: string, homeAccountId: string, cache: string) => {
          if (!app) throw new Error('Call attach(app) first');
          // The real encryption and the real table, so tests see real rows.
          return app
            .get(MicrosoftAccountsRepository)
            .upsert(
              userId,
              homeAccountId,
              app.get(CryptoService, { strict: false }).encrypt(cache, userId),
            );
        },
      );
    msal.forUser.mockReset().mockImplementation(() => ({
      getAccessToken: () => Promise.resolve('fake-access-token'),
    }));
    // Same rules as MsalService, read from the real table.
    msal.assertConnected
      .mockReset()
      .mockImplementation(async (userId: string) => {
        if (!app) throw new Error('Call attach(app) first');
        const row = await app.get(MicrosoftAccountsRepository).find(userId);
        if (!row) {
          throw new OutlookReconnectRequiredException(
            'Outlook is not connected',
          );
        }
        if (row.status === MicrosoftAccountStatus.NEEDS_RECONNECT) {
          throw new OutlookReconnectRequiredException();
        }
      });
    msal.findConnectedUserIds.mockReset().mockImplementation(() => {
      if (!app) throw new Error('Call attach(app) first');
      return app.get(MicrosoftAccountsRepository).findConnectedUserIds();
    });
    graphRequest.mockReset().mockResolvedValue({
      displayName: 'E2E User',
      mail: 'e2e-user@e2e-ms.test',
    });
  }
  reset();

  return {
    msal,
    graphRequest,
    reset,
    /** Hands the fake the running app, so connect() can write real rows. */
    attach(running: INestApplication<App>): void {
      app = running;
    },
    /** For createTestApp({ override }). */
    override: (builder: TestingModuleBuilder): TestingModuleBuilder =>
      builder
        .overrideProvider(MsalService)
        .useValue(msal)
        .overrideProvider(GraphClient)
        .useValue({ request: graphRequest }),
  };
}

export type FakeMicrosoft = ReturnType<typeof createFakeMicrosoft>;

/** Runs the whole login flow through the real routes. Returns the callback response. */
export async function signIn(
  agent: Agent,
  fake: FakeMicrosoft,
  profile: Profile,
): Promise<request.Response> {
  fake.msal.completeLogin.mockResolvedValueOnce({
    homeAccountId: profile.homeAccountId,
    accessToken: 'fake-access-token',
    serializedCache: `{"cache":"${FAKE_CACHE_SECRET}"}`,
  });
  fake.graphRequest.mockResolvedValueOnce({
    displayName: profile.displayName ?? 'E2E User',
    mail: profile.email,
  });

  const login = await agent.get('/api/v1/auth/microsoft/login').expect(302);
  const state = new URL(login.header.location).searchParams.get('state');
  return agent
    .get(`/api/v1/auth/microsoft/callback?code=fake-code&state=${state}`)
    .expect(302);
}
