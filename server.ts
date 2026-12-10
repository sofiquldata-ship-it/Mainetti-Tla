import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { checkSqlHealth, closeSqlPool } from './server/db/sqlServer.ts';
import { erpRouter } from './server/routes/erpRoutes.ts';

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
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = app.listen(port, '0.0.0.0', async () => {
    const health = await checkSqlHealth();
    console.log(`[Mainetti ERP Server] Running at http://localhost:${port}`);
    if (health.connected) {
      const updatedNote =
        health.appliedScripts && health.appliedScripts.length > 0
          ? ` Auto-updated: ${health.appliedScripts.join(', ')}.`
          : ' Schema up to date.';
      console.log(
        `[Mainetti ERP DB] Microsoft SQL Server Express CONNECTED (${health.server}/${health.database}, source=${health.configSource}) — ${health.tableCount} tables ready.${updatedNote}`
      );
    } else {
      console.warn(
        `[Mainetti ERP DB] Microsoft SQL Server Express UNAVAILABLE (${health.server}/${health.database}) [${health.errorCode || 'ERROR'}] — ${health.message}`
      );
    }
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
