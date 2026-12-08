import 'dotenv/config';
import cookieParser from 'cookie-parser';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { seedDatabase } from './backend/database/seed.ts';
import { verifySameOrigin } from './backend/middleware/auth.ts';
import { ownerRouter } from './backend/routes/ownerRoutes.ts';
import { publicRouter } from './backend/routes/publicRoutes.ts';

async function startServer() {
  seedDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Enforce same-origin / custom header on API mutations
  app.use('/api', verifySameOrigin);

  // Serve owner-uploaded product images safely from /uploads
  const uploadsDir = path.resolve(process.cwd(), 'uploads');
  app.use('/uploads', express.static(uploadsDir));

  // Register API routers
  app.use('/api', publicRouter);
  app.use('/api', ownerRouter);

  // API 404 handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distAssets = path.join(distDir, 'src/assets');
    app.use('/src/assets', express.static(distAssets));
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarketMate AI – NAS Grocery Store server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MarketMate AI server:', err);
  process.exit(1);
});
