import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 10,
});

pool.on('error', (error) => {
  console.error('Неожиданная ошибка пула PostgreSQL:', error);
});

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS products (
      id          SERIAL PRIMARY KEY,
      name        VARCHAR(100)   NOT NULL,
      description VARCHAR(500),
      price       NUMERIC(12, 2) NOT NULL CHECK (price > 0),
      category    VARCHAR(30)    NOT NULL,
      image_file  VARCHAR(255),
      created_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
    )
  `);
  console.log('База данных готова (таблица products).');
}
