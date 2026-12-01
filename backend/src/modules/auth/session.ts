import type { Request } from 'express';
import 'express-session';

export const SESSION_COOKIE_NAME = 'scout.sid';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    /** Set when login starts, consumed (once) by the callback. */
    oauth?: { state: string; codeVerifier: string };
  }
}

export function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((err) => (err ? reject(err as Error) : resolve()));
  });
}

/** Issues a new session id and drops the old data. Call it right after login. */
export function regenerateSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err as Error) : resolve()));
  });
}

export function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err as Error) : resolve()));
  });
}
