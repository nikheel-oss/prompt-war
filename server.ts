import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiApp } from './backend/app.ts';

async function startServer() {
  const app = createApiApp({ attachApi404: true });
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
