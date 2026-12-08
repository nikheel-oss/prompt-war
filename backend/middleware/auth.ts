import { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from '../database/db.ts';
import { hashToken } from '../utils/crypto.ts';

export interface AuthenticatedOwner {
  id: number;
  email: string;
  name: string;
  store_name: string;
}

declare global {
  namespace Express {
    interface Request {
      owner?: AuthenticatedOwner;
    }
  }
}

export const OWNER_SESSION_COOKIE = 'nas_owner_session';

export function getCookieOptions(req?: Request) {
  const origin = typeof req?.headers?.origin === 'string' ? req.headers.origin : '';
  const proto = req?.headers?.['x-forwarded-proto'];
  const isHttps =
    Boolean(req?.secure) ||
    proto === 'https' ||
    origin.startsWith('https://');

  if (isHttps) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: 'none' as const,
      partitioned: true,
      path: '/',
      maxAge: 1000 * 60 * 60 * 12, // 12 hours
    };
  }

  return {
    httpOnly: true,
    secure: false,
    sameSite: 'lax' as const,
    path: '/',
    maxAge: 1000 * 60 * 60 * 12, // 12 hours
  };
}

export function extractSessionToken(req: Request): string | null {
  const cookieToken = req.cookies?.[OWNER_SESSION_COOKIE];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer.length > 0) return bearer;
  }
  return null;
}

export function verifySameOrigin(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'MarketMate-Client') {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
  }
  res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
}

export function requireOwnerAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractSessionToken(req);
  if (!token) {
    res.status(401).json({ error: 'Owner authentication required.' });
    return;
  }

  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT o.id, o.email, o.name, o.store_name
       FROM owner_sessions s
       JOIN owners o ON o.id = s.owner_id
       WHERE s.token_hash = ? AND s.expires_at > datetime('now')`,
    )
    .get(tokenHash) as AuthenticatedOwner | undefined;

  if (!row) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  req.owner = row;
  next();
}

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please try again in a few minutes.' },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI requests. Please wait a moment before sending another message.' },
});

export const orderLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many order requests. Please wait a few minutes.' },
});
