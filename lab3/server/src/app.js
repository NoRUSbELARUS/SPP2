import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './docs/openapi.js';
import { errorHandler, methodNotAllowed, notFound } from './middleware/errorHandler.js';
import { requestLogger } from './logger.js';
import admin from './routes/admin.js';
import auth from './routes/auth.js';
import products from './routes/products.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1); // за один прокси (docker/nginx): корректный req.ip
  app.use(cors());
  app.use(requestLogger);
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', auth);
  app.use('/api/admin', admin);
  app.use('/api/products', products);
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

  // Любой необработанный запрос: 405 с Allow для известных путей,
  // иначе JSON-404 — для всех маршрутов, а не только /api.
  app.use(methodNotAllowed);
  app.use(notFound);
  app.use(errorHandler);

  return app;
}
