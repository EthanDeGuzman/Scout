import type { OpenAPIObject } from '@nestjs/swagger';
import { COOKIE_AUTH, documentAuth } from '../../src/swagger';

function fakeDocument(): OpenAPIObject {
  return {
    openapi: '3.0.0',
    info: { title: 't', version: '1' },
    paths: {
      '/api/v1/health': { get: { responses: { '200': { description: '' } } } },
      '/api/v1/emails': { get: { responses: { '200': { description: '' } } } },
      '/api/v1/jobs/{id}': {
        delete: {
          responses: {
            '204': { description: '' },
            '401': { description: 'already documented' },
          },
        },
      },
    },
  };
}

describe('documentAuth', () => {
  it('declares the session cookie as a security scheme', () => {
    const doc = documentAuth(fakeDocument());

    expect(doc.components?.securitySchemes?.[COOKIE_AUTH]).toEqual({
      type: 'apiKey',
      in: 'cookie',
      name: 'scout.sid',
    });
  });

  it('requires the cookie and documents a 401 on every non-public route', () => {
    const doc = documentAuth(fakeDocument());

    const list = doc.paths['/api/v1/emails'].get!;
    expect(list.security).toEqual([{ [COOKIE_AUTH]: [] }]);
    expect(list.responses['401']).toMatchObject({
      description: 'No valid session (UNAUTHENTICATED)',
    });
  });

  it('leaves public routes alone', () => {
    const doc = documentAuth(fakeDocument());

    const health = doc.paths['/api/v1/health'].get!;
    expect(health.security).toBeUndefined();
    expect(health.responses['401']).toBeUndefined();
  });

  it('keeps a 401 that a controller already documented', () => {
    const doc = documentAuth(fakeDocument());

    expect(doc.paths['/api/v1/jobs/{id}'].delete!.responses['401']).toEqual({
      description: 'already documented',
    });
  });
});
