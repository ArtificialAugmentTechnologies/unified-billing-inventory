// # API Server Entrypoint: loads validated env, initializes DbRegistry, and starts Express on HOST:PORT
import { pino } from 'pino';
import { env } from './config';
import { DbRegistry } from './db';
import { createApp } from './app';

// # Initialize structured logger (redacts cookies/auth headers) and database registry
const e = env();
const logger = pino({ level: e.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization'] });
const registry = new DbRegistry(e);
const app = createApp({ env: e, registry, logger });

// # Bind HTTP server to configured LAN/local host and port
const server = app.listen(e.PORT, e.HOST, () => {
  logger.info(`API listening on http://${e.HOST}:${e.PORT} (docs: /api/docs)`);
});

// # Graceful shutdown: close HTTP server and disconnect all Prisma database pools
const shutdown = (): void => {
  logger.info('shutting down');
  server.close(() => {
    void registry.disconnectAll().then(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
