import pg from 'pg';
import { config } from './config.js';
import { logger } from './logger.js';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 10,
});

pool.on('error', (error) => {
  logger.error('db.pool.error', { message: error.message });
});

// Демо-позиции: вставляются только в пустую таблицу, повторный старт не дублирует их.
const demoProducts = [
  {
    id: 1,
    name: 'Смартфон X200',
    description: 'Телефон с хорошей камерой и ёмким аккумулятором',
    price: 19990,
    category: 'электроника',
  },
  {
    id: 2,
    name: 'Футболка «SPP»',
    description: 'Хлопковая футболка, унисекс',
    price: 1290,
    category: 'одежда',
  },
  {
    id: 3,
    name: 'Кофе в зёрнах, 1 кг',
    description: 'Средняя обжарка, поставка с фермы',
    price: 890,
    category: 'продукты',
  },
];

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

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM products');
  if (rows[0].count === 0) {
    // Один INSERT на все демо-позиции; ON CONFLICT защищает от дублей.
    const columns = demoProducts.flatMap((p) => [
      p.id,
      p.name,
      p.description,
      p.price,
      p.category,
    ]);
    const tuples = demoProducts
      .map(
        (_, index) =>
          `($${index * 5 + 1}, $${index * 5 + 2}, $${index * 5 + 3}, ` +
          `$${index * 5 + 4}, $${index * 5 + 5})`,
      )
      .join(', ');
    await pool.query(
      `INSERT INTO products (id, name, description, price, category)
       VALUES ${tuples}
       ON CONFLICT (id) DO NOTHING`,
      columns,
    );
    logger.info('db.seeded', { products: demoProducts.length });
  }

  // Явные id не двигают счётчик SERIAL — синхронизируем его для новых товаров.
  await pool.query(`
    SELECT setval(
      pg_get_serial_sequence('products', 'id'),
      COALESCE((SELECT MAX(id) FROM products), 1)
    )
  `);
  logger.info('db.ready', { table: 'products' });
}
