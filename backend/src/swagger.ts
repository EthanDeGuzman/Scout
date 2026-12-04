import type { OpenAPIObject } from '@nestjs/swagger';
import { SESSION_COOKIE_NAME } from './modules/auth/session';

/** Name of the cookie security scheme in the OpenAPI document. */
export const COOKIE_AUTH = 'cookie';

/**
 * Routes marked @Public(): they work without a session. Keep in step with the
 * @Public() decorators (test/unit/swagger.spec.ts checks the list).
 */
export const PUBLIC_OPERATIONS = [
  'GET /api/v1/health',
  'GET /api/v1/auth/microsoft/login',
  'GET /api/v1/auth/microsoft/callback',
  'POST /api/v1/auth/logout',
];

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;

/**
 * Every route except the public ones needs the session cookie, and answers 401
 * UNAUTHENTICATED without it. This is added here, once, so the 24 controller
 * methods don't each repeat it.
 */
export function documentAuth(document: OpenAPIObject): OpenAPIObject {
  document.components ??= {};
  document.components.securitySchemes = {
    ...document.components.securitySchemes,
    [COOKIE_AUTH]: { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE_NAME },
  };

  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (!operation) continue;
      if (PUBLIC_OPERATIONS.includes(`${method.toUpperCase()} ${path}`))
        continue;

      operation.security = [{ [COOKIE_AUTH]: [] }];
      operation.responses['401'] ??= {
        description: 'No valid session (UNAUTHENTICATED)',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ErrorResponseDto' },
          },
        },
      };
    }
  }
  return document;
}
