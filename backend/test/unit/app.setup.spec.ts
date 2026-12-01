import { isSecureCookie } from '../../src/app.setup';
import { NodeEnv } from '../../src/config/node-env.enum';

describe('isSecureCookie', () => {
  it('is secure in production behind https', () => {
    expect(
      isSecureCookie(NodeEnv.PRODUCTION, 'https://scout.example/callback'),
    ).toBe(true);
  });

  it('is not secure in production over plain http, which would drop the cookie', () => {
    expect(
      isSecureCookie(NodeEnv.PRODUCTION, 'http://localhost:3000/callback'),
    ).toBe(false);
  });

  it('is not secure in development, even with an https redirect', () => {
    expect(
      isSecureCookie(NodeEnv.DEVELOPMENT, 'https://scout.example/callback'),
    ).toBe(false);
  });
});
