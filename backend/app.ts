import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import { seedDatabase } from './database/seed.ts';
import { verifySameOrigin } from './middleware/auth.ts';
import { ownerRouter } from './routes/ownerRoutes.ts';
import { publicRouter } from './routes/publicRoutes.ts';
import { getUploadsDir } from './utils/storagePaths.ts';

export function createApiApp(options: { attachApi404?: boolean } = {}): express.Express {
  seedDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Enforce same-origin / custom header on API mutations
  app.use('/api', verifySameOrigin);

  // Serve owner-uploaded product images safely from /uploads
  const uploadsDir = getUploadsDir();
  app.use('/uploads', express.static(uploadsDir));

  // Register API routers
  app.use('/api', publicRouter);
  app.use('/api', ownerRouter);

  if (options.attachApi404 !== false) {
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
  }

  return app;
}
