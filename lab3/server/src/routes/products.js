import path from 'node:path';
import { access, unlink } from 'node:fs/promises';
import { Router } from 'express';
import { config } from '../config.js';
import { pool } from '../db.js';
import { asyncHandler, HttpError } from '../errors.js';
import { logger } from '../logger.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { parseBody } from '../middleware/upload.js';
import { validate, validateId } from '../middleware/validate.js';
import { createProductSchema, idSchema } from '../schemas/product.js';

const router = Router();

// Изображение отдаётся без ключа и регистрируется ДО authenticate:
// тег <img> в браузере не может отправить заголовок Authorization,
// поэтому файл — публичный ресурс (id товара секретом не является).
router.get(
  '/:id/image',
  validateId(idSchema),
  asyncHandler(async (req, res) => {
    const product = await findProduct(req.params.id);
    if (!product.image_file) {
      throw new HttpError(404, 'У товара нет изображения');
    }

    const filePath = path.join(config.uploadDir, path.basename(product.image_file));
    try {
      await access(filePath);
    } catch {
      throw new HttpError(404, 'Файл изображения не найден');
    }
    res.sendFile(filePath);
  }),
);

// Чтение доступно всем авторизованным ролям; изменение — editor и admin.
router.use(authenticate);
const canWrite = authorize('editor', 'admin');

function toDto(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    price: Number(row.price),
    category: row.category,
    imageUrl: row.image_file ? `/api/products/${row.id}/image` : null,
    createdAt: row.created_at,
  };
}

async function findProduct(id) {
  const { rows } = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
  if (!rows[0]) {
    throw new HttpError(404, `Товар с id ${id} не найден`);
  }
  return rows[0];
}

async function removeFile(filename) {
  if (!filename) return;
  try {
    await unlink(path.join(config.uploadDir, path.basename(filename)));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      logger.error('file.delete.failed', { message: error.message });
    }
  }
}

// GET /api/products — список товаров
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query('SELECT * FROM products ORDER BY id');
    res.json(rows.map(toDto));
  }),
);

// GET /api/products/:id — один товар
router.get(
  '/:id',
  validateId(idSchema),
  asyncHandler(async (req, res) => {
    res.json(toDto(await findProduct(req.params.id)));
  }),
);

// POST /api/products — создать (JSON или multipart/form-data)
router.post(
  '/',
  canWrite,
  parseBody,
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    const { name, description, price, category } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO products (name, description, price, category, image_file)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [name, description, price, category, req.file?.filename ?? null],
    );
    res.status(201).json(toDto(rows[0]));
  }),
);

// PUT /api/products/:id — полное обновление (JSON или multipart/form-data)
router.put(
  '/:id',
  canWrite,
  parseBody,
  validateId(idSchema),
  validate(createProductSchema),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const existing = await findProduct(id);
    const { name, description, price, category } = req.body;
    const imageFile = req.file ? req.file.filename : existing.image_file;

    const { rows } = await pool.query(
      `UPDATE products
       SET name = $1, description = $2, price = $3, category = $4, image_file = $5
       WHERE id = $6
       RETURNING *`,
      [name, description, price, category, imageFile, id],
    );

    if (req.file && existing.image_file) {
      await removeFile(existing.image_file);
    }
    res.json(toDto(rows[0]));
  }),
);

// DELETE /api/products/:id — удалить товар и его файл
router.delete(
  '/:id',
  canWrite,
  validateId(idSchema),
  asyncHandler(async (req, res) => {
    const id = req.params.id;
    const product = await findProduct(id);

    await pool.query('DELETE FROM products WHERE id = $1', [id]);
    await removeFile(product.image_file);
    res.json({ message: 'Товар удалён', id });
  }),
);

export default router;
