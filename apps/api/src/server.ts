import { pino } from 'pino';
import { env } from './config';
import { DbRegistry } from './db';
import { createApp } from './app';

const e = env();
const logger = pino({ level: e.LOG_LEVEL, redact: ['req.headers.cookie', 'req.headers.authorization'] });
const registry = new DbRegistry(e);
const app = createApp({ env: e, registry, logger });

const server = app.listen(e.PORT, e.HOST, () => {
  logger.info(`API listening on http://${e.HOST}:${e.PORT} (docs: /api/docs)`);
});

const shutdown = (): void => {
  logger.info('shutting down');
  server.close(() => {
    void registry.disconnectAll().then(() => process.exit(0));
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
