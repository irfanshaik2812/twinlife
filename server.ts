import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import configRoutes from './server/routes/configRoutes.ts';
import profileRoutes from './server/routes/profileRoutes.ts';
import healthRoutes from './server/routes/healthRoutes.ts';
import importRoutes from './server/routes/importRoutes.ts';
import aiRoutes from './server/routes/aiRoutes.ts';
import experimentRoutes from './server/routes/experimentRoutes.ts';
import voiceRoutes from './server/routes/voiceRoutes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;

  app.set('trust proxy', true);
  app.use(express.json({ limit: '4mb' }));

  // Simple in-memory rate limiter for AI & sensitive API endpoints
  const requestCounts = new Map<string, { count: number; resetAt: number }>();
  app.use('/api/ai', (req, res, next) => {
    const key = req.ip || 'unknown';
    const now = Date.now();
    const bucket = requestCounts.get(key);
    if (!bucket || now > bucket.resetAt) {
      requestCounts.set(key, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    if (bucket.count >= 40) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment before sending more requests.' });
      return;
    }
    bucket.count += 1;
    next();
  });

  // API routes
  app.use('/api/config', configRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/health', healthRoutes);
  app.use('/api/import', importRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/experiments', experimentRoutes);
  app.use('/api/voice', voiceRoutes);

  // Also mount /api/sensors/esp32 and /api/notifications directly for convenience
  app.use('/api', healthRoutes);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`LifeTwin AI server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LifeTwin AI server:', err);
  process.exit(1);
});
