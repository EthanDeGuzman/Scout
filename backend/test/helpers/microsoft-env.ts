/**
 * Switches the app to real session login. Import this file FIRST in a test
 * file (before anything that loads AppModule): ConfigModule reads the
 * environment at import time, so setting these later changes nothing.
 * Jest gives every test file its own process.env, so this stays in that file.
 */
process.env.AUTH_MODE = 'microsoft';
process.env.MS_CLIENT_ID = 'e2e-client-id';
process.env.MS_CLIENT_SECRET = 'e2e-client-secret';

export {};
