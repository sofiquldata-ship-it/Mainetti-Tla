import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { checkSqlHealth, closeSqlPool } from './server/db/sqlServer';
import { erpRouter } from './server/routes/erpRoutes';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.use(express.json({ limit: '15mb' }));

  // Mount SQL Server Express ERP API routes
  app.use('/api', erpRouter);

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(port, '0.0.0.0', async () => {
    const health = await checkSqlHealth();
    console.log(`[Mainetti ERP Server] Running at http://localhost:${port}`);
    console.log(
      `[Mainetti ERP DB] Mode: ${health.storageMode} (${health.server}/${health.database}) — ${health.message}`
    );
  });

  const gracefulShutdown = async () => {
    await closeSqlPool();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('[Mainetti ERP Server] Fatal startup error:', err);
  process.exit(1);
});
