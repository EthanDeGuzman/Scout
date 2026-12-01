import { ConfigService } from '@nestjs/config';
import {
  CryptoService,
  DecryptionError,
} from '../../../../src/common/crypto/crypto.service';
import { EnvironmentVariables } from '../../../../src/config/env.validation';

const keyOf = (bytes: number, fill = 7) =>
  Buffer.alloc(bytes, fill).toString('base64');

const serviceWith = (key: string) =>
  new CryptoService({
    get: () => key,
  } as unknown as ConfigService<EnvironmentVariables, true>);

const USER = 'user-1';
const OTHER_USER = 'user-2';
const SECRET = '{"AccessToken":{"a":"super-secret-token"}}';

/** Changes one byte inside one dot-separated part of a stored value. */
function tamper(stored: string, partIndex: number): string {
  const parts = stored.split('.');
  const bytes = Buffer.from(parts[partIndex], 'base64url');
  bytes[0] = bytes[0] ^ 0xff;
  parts[partIndex] = bytes.toString('base64url');
  return parts.join('.');
}

describe('CryptoService', () => {
  let crypto: CryptoService;

  beforeEach(() => {
    crypto = serviceWith(keyOf(32));
  });

  describe('the key', () => {
    it('accepts a key that decodes to 32 bytes', () => {
      expect(() => serviceWith(keyOf(32))).not.toThrow();
    });

    it.each([0, 16, 31, 33, 64])(
      'refuses to start with a key of %i bytes',
      (bytes) => {
        expect(() => serviceWith(keyOf(bytes))).toThrow(
          /TOKEN_ENCRYPTION_KEY must decode to 32 bytes/,
        );
      },
    );

    it('does not put the key in the error message', () => {
      const key = keyOf(16, 9);
      let message = '';
      try {
        serviceWith(key);
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).toContain('got 16');
      expect(message).not.toContain(key);
    });
  });

  describe('encrypt and decrypt', () => {
    it('gives back what was encrypted', () => {
      expect(crypto.decrypt(crypto.encrypt(SECRET, USER), USER)).toBe(SECRET);
    });

    it('handles an empty string and non-ASCII text', () => {
      expect(crypto.decrypt(crypto.encrypt('', USER), USER)).toBe('');
      const text = 'Zoë café 日本語 🔐';
      expect(crypto.decrypt(crypto.encrypt(text, USER), USER)).toBe(text);
    });

    it('stores a version, a 12 byte IV, a 16 byte tag and the ciphertext', () => {
      const [version, iv, tag, ciphertext, ...rest] = crypto
        .encrypt(SECRET, USER)
        .split('.');

      expect(version).toBe('v1');
      expect(Buffer.from(iv, 'base64url')).toHaveLength(12);
      expect(Buffer.from(tag, 'base64url')).toHaveLength(16);
      expect(ciphertext.length).toBeGreaterThan(0);
      expect(rest).toHaveLength(0);
    });

    it('never stores the plaintext', () => {
      expect(crypto.encrypt(SECRET, USER)).not.toContain('super-secret-token');
    });

    it('uses a new random IV every time, so equal input gives different output', () => {
      const first = crypto.encrypt(SECRET, USER);
      const second = crypto.encrypt(SECRET, USER);

      expect(first).not.toBe(second);
      expect(first.split('.')[1]).not.toBe(second.split('.')[1]);
    });
  });

  describe('rejecting bad input', () => {
    it("fails for another user's id (the user id is authenticated)", () => {
      const stored = crypto.encrypt(SECRET, USER);

      expect(() => crypto.decrypt(stored, OTHER_USER)).toThrow(DecryptionError);
    });

    it('fails when the ciphertext was changed', () => {
      const stored = crypto.encrypt(SECRET, USER);

      expect(() => crypto.decrypt(tamper(stored, 3), USER)).toThrow(
        DecryptionError,
      );
    });

    it('fails when the tag was changed', () => {
      const stored = crypto.encrypt(SECRET, USER);

      expect(() => crypto.decrypt(tamper(stored, 2), USER)).toThrow(
        DecryptionError,
      );
    });

    it('fails when the IV was changed', () => {
      const stored = crypto.encrypt(SECRET, USER);

      expect(() => crypto.decrypt(tamper(stored, 1), USER)).toThrow(
        DecryptionError,
      );
    });

    it('fails with a different key', () => {
      const stored = crypto.encrypt(SECRET, USER);
      const other = serviceWith(keyOf(32, 8));

      expect(() => other.decrypt(stored, USER)).toThrow(DecryptionError);
    });

    it('fails for an unknown version', () => {
      const stored = crypto.encrypt(SECRET, USER).replace(/^v1\./, 'v2.');

      expect(() => crypto.decrypt(stored, USER)).toThrow(DecryptionError);
    });

    it('fails when a part is missing or extra, or the text is not ours', () => {
      const stored = crypto.encrypt(SECRET, USER);
      const [version, iv, tag] = stored.split('.');

      expect(() => crypto.decrypt(`${version}.${iv}.${tag}`, USER)).toThrow(
        DecryptionError,
      );
      expect(() => crypto.decrypt(`${stored}.extra`, USER)).toThrow(
        DecryptionError,
      );
      expect(() => crypto.decrypt('', USER)).toThrow(DecryptionError);
      expect(() => crypto.decrypt('not encrypted at all', USER)).toThrow(
        DecryptionError,
      );
    });

    it('fails when the tag or IV has the wrong length', () => {
      const [version, iv, tag, ciphertext] = crypto
        .encrypt(SECRET, USER)
        .split('.');
      const shortTag = Buffer.from(tag, 'base64url')
        .subarray(0, 8)
        .toString('base64url');
      const shortIv = Buffer.from(iv, 'base64url')
        .subarray(0, 8)
        .toString('base64url');

      expect(() =>
        crypto.decrypt([version, iv, shortTag, ciphertext].join('.'), USER),
      ).toThrow(DecryptionError);
      expect(() =>
        crypto.decrypt([version, shortIv, tag, ciphertext].join('.'), USER),
      ).toThrow(DecryptionError);
    });

    it('uses the same fixed message for every failure, with no details', () => {
      const stored = crypto.encrypt(SECRET, USER);
      const messages = [
        () => crypto.decrypt(stored, OTHER_USER),
        () => crypto.decrypt('garbage', USER),
      ].map((attempt) => {
        try {
          attempt();
          return '';
        } catch (error) {
          return (error as Error).message;
        }
      });

      expect(new Set(messages).size).toBe(1);
      expect(messages[0]).not.toContain('super-secret-token');
    });
  });
});
