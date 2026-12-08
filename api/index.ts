import type { Express, Request, Response } from 'express';
import { createApiApp } from '../backend/app.ts';

let cachedApp: Express | null = null;

function getApp(): Express {
  if (!cachedApp) {
    cachedApp = createApiApp({ attachApi404: true });
  }
  return cachedApp;
}

export default function handler(req: Request, res: Response) {
  const app = getApp();
  return app(req, res);
}
