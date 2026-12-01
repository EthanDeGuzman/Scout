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
