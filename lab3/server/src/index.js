import { mkdirSync } from 'node:fs';
import { createApp } from './app.js';
import { config } from './config.js';
import { initDb } from './db.js';
import { logger } from './logger.js';
import { initUsers } from './store/users.js';

// В проде подпись обязана быть настроена: отсутствие JWT_SECRET подставляет
// короткий дефолт, поэтому достаточно проверить длину. Старт — до подключения к БД.
if (config.isProduction && config.jwtSecret.length < 32) {
  logger.error('startup.missing_jwt_secret', {
    message: 'JWT_SECRET обязателен в production (минимум 32 символа)',
  });
  process.exit(1);
}

if (config.jwtSecret.startsWith('dev-only-secret')) {
  logger.warn('startup.demo_jwt_secret', {
    note: 'Используется демонстрационный JWT_SECRET — задайте свой в .env для реального прода',
  });
}

mkdirSync(config.uploadDir, { recursive: true });

try {
  await initDb();
  await initUsers();
} catch (error) {
  logger.error('startup.failed', { message: error.message, stack: error.stack });
  process.exit(1);
}

const app = createApp();
const server = app.listen(config.port, '0.0.0.0', () => {
  logger.info('server.started', {
    port: config.port,
    docs: `http://localhost:${config.port}/api-docs`,
    roles: ['viewer', 'editor', 'admin'],
  });
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
