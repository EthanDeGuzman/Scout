import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import connectPgSimple from 'connect-pg-simple';
import session from 'express-session';
import type { Pool } from 'pg';
import { DataSource } from 'typeorm';
import { EnvironmentVariables } from './config/env.validation';
import { NodeEnv } from './config/node-env.enum';
import { SESSION_COOKIE_NAME } from './modules/auth/session';

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Setup that must be applied to the app instance itself (providers such as
 * the filter and pipe live in AppModule). Shared by main.ts and the e2e
 * tests so the two can't drift apart.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api/v1');

  const config =
    app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  // Reuse TypeORM's connection pool instead of opening a second one.
  const pool = (app.get(DataSource).driver as unknown as { master?: Pool })
    .master;
  if (!pool) {
    // Without a pool the store would quietly connect to a default database.
    throw new Error('Could not get the database pool for the session store');
  }
  const PgStore = connectPgSimple(session);

  app.use(
    session({
      name: SESSION_COOKIE_NAME,
      store: new PgStore({ pool }),
      secret: config.get('SESSION_SECRET', { infer: true }),
      resave: false,
      saveUninitialized: false, // no cookie until we put something in the session
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: config.get('NODE_ENV', { infer: true }) === NodeEnv.PRODUCTION,
        maxAge: SESSION_MAX_AGE_MS,
      },
    }),
  );
}
