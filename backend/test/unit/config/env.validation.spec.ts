import 'reflect-metadata';
import { validate } from '../../../src/config/env.validation';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '3001',
  DATABASE_URL: 'postgres://scout:scout@localhost:5432/scout_test',
  SESSION_SECRET: 'a-test-session-secret-of-at-least-32-characters',
  TOKEN_ENCRYPTION_KEY: 'key',
  AUTH_MODE: 'demo',
  OLLAMA_BASE_URL: 'http://localhost:11434',
  OLLAMA_MODEL: 'test-model',
  OLLAMA_TIMEOUT_MS: '60000',
  CLASSIFICATION_REVIEW_THRESHOLD: '0.7',
  MS_AUTHORITY: 'https://login.microsoftonline.com/consumers',
  MS_REDIRECT_URI: 'http://localhost:3001/api/v1/auth/microsoft/callback',
  FRONTEND_URL: 'http://localhost:5173',
  SYNC_LOOKBACK_DAYS: '30',
  SYNC_INTERVAL_MINUTES: '0',
};

describe('CLASSIFY_PROMPT_VERSION', () => {
  it('defaults to classify_v5 when it is not set', () => {
    expect(validate(validEnv).CLASSIFY_PROMPT_VERSION).toBe('classify_v5');
  });

  it('accepts a version name', () => {
    const result = validate({
      ...validEnv,
      CLASSIFY_PROMPT_VERSION: 'classify_v2',
    });

    expect(result.CLASSIFY_PROMPT_VERSION).toBe('classify_v2');
  });

  it.each(['../secrets', 'classify_v1.md', 'reply_v1', ''])(
    'rejects %p',
    (value) => {
      expect(() =>
        validate({ ...validEnv, CLASSIFY_PROMPT_VERSION: value }),
      ).toThrow('CLASSIFY_PROMPT_VERSION');
    },
  );
});

describe('SYNC_INTERVAL_MINUTES', () => {
  it.each(['0', '5', '15', '1440'])('accepts %s', (value) => {
    expect(
      validate({ ...validEnv, SYNC_INTERVAL_MINUTES: value })
        .SYNC_INTERVAL_MINUTES,
    ).toBe(Number(value));
  });

  it.each(['1', '4', '-5', '2.5', 'abc'])('rejects %p', (value) => {
    expect(() =>
      validate({ ...validEnv, SYNC_INTERVAL_MINUTES: value }),
    ).toThrow('SYNC_INTERVAL_MINUTES');
  });

  it('treats an empty value as 0, so a blank line in .env means manual sync only', () => {
    expect(
      validate({ ...validEnv, SYNC_INTERVAL_MINUTES: '' })
        .SYNC_INTERVAL_MINUTES,
    ).toBe(0);
  });

  it('rejects a missing value', () => {
    const withoutIt: Record<string, unknown> = { ...validEnv };
    delete withoutIt.SYNC_INTERVAL_MINUTES;

    expect(() => validate(withoutIt)).toThrow('SYNC_INTERVAL_MINUTES');
  });
});

describe('MS_AUTHORITY', () => {
  const microsoftEnv = {
    ...validEnv,
    AUTH_MODE: 'microsoft',
    MS_CLIENT_ID: 'client-id',
    MS_CLIENT_SECRET: 'client-secret',
  };

  it('is not checked in demo mode', () => {
    expect(() => validate({ ...validEnv, MS_AUTHORITY: '' })).not.toThrow();
    const withoutIt: Record<string, unknown> = { ...validEnv };
    delete withoutIt.MS_AUTHORITY;
    expect(() => validate(withoutIt)).not.toThrow();
  });

  it.each([
    'https://login.microsoftonline.com/consumers',
    'https://login.microsoftonline.com/consumers/',
  ])('accepts the personal accounts authority %s', (value) => {
    expect(() =>
      validate({ ...microsoftEnv, MS_AUTHORITY: value }),
    ).not.toThrow();
  });

  it.each([
    'https://login.microsoftonline.com/common',
    'https://login.microsoftonline.com/organizations',
    'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555',
    'http://login.microsoftonline.com/consumers',
    'https://login.microsoftonline.com.evil.example/consumers',
    'https://evil.example/https://login.microsoftonline.com/consumers',
    '',
  ])(
    'rejects %p, because matching users by email is only safe for personal accounts',
    (value) => {
      expect(() => validate({ ...microsoftEnv, MS_AUTHORITY: value })).toThrow(
        'MS_AUTHORITY',
      );
    },
  );
});

describe('SESSION_SECRET', () => {
  it('accepts 32 characters or more', () => {
    expect(() =>
      validate({ ...validEnv, SESSION_SECRET: 'x'.repeat(32) }),
    ).not.toThrow();
  });

  it.each(['', 'secret', 'x'.repeat(31)])('rejects %p', (value) => {
    expect(() => validate({ ...validEnv, SESSION_SECRET: value })).toThrow(
      'SESSION_SECRET',
    );
  });
});

describe('the Microsoft client settings', () => {
  const microsoftEnv = {
    ...validEnv,
    AUTH_MODE: 'microsoft',
    MS_CLIENT_ID: 'client-id',
    MS_CLIENT_SECRET: 'client-secret',
  };

  it('are not needed in demo mode', () => {
    expect(() => validate(validEnv)).not.toThrow();
  });

  it('are required in microsoft mode', () => {
    expect(() => validate(microsoftEnv)).not.toThrow();
    expect(() => validate({ ...microsoftEnv, MS_CLIENT_ID: '' })).toThrow(
      'MS_CLIENT_ID',
    );
    expect(() => validate({ ...microsoftEnv, MS_CLIENT_SECRET: '' })).toThrow(
      'MS_CLIENT_SECRET',
    );
  });
});
