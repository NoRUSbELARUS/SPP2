import { mkdirSync } from 'node:fs';
import { createApp } from './app.js';
import { config } from './config.js';
import { initDb } from './db.js';

mkdirSync(config.uploadDir, { recursive: true });

try {
  await initDb();
} catch (error) {
  console.error('Не удалось подключиться к базе данных:', error);
  process.exit(1);
}

const app = createApp();

const server = app.listen(config.port, '0.0.0.0', () => {
  console.log(`REST API запущен: http://localhost:${config.port}`);
  console.log(`Swagger UI: http://localhost:${config.port}/api-docs`);
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
