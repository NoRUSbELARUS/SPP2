import cors from 'cors';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { openapi } from './docs/openapi.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import products from './routes/products.js';

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.use('/api/products', products);
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openapi));

  app.use('/api', notFound);
  app.use(errorHandler);

  return app;
}
