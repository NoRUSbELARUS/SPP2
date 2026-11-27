import { z } from 'zod';

export const CATEGORIES = ['электроника', 'одежда', 'продукты', 'другое'];

export const idSchema = z.coerce
  .number({ error: 'ID должен быть числом' })
  .int('ID должен быть целым числом')
  .positive('ID должен быть положительным числом');

export const productSchema = z.object({
  name: z
    .string({ error: 'Название должно быть строкой, обязательно для заполнения' })
    .trim()
    .min(1, 'Название не может быть пустым')
    .max(100, 'Название слишком длинное (максимум 100 символов)'),

  description: z
    .string({ error: 'Описание должно быть строкой' })
    .trim()
    .max(500, 'Описание слишком длинное (максимум 500 символов)')
    .optional()
    .default(''),

  price: z.coerce
    .number({ error: 'Цена должна быть числом' })
    .finite('Цена должна быть числом')
    .positive('Цена должна быть больше нуля'),

  category: z
    .string({ error: 'Категория обязательна и должна быть строкой' })
    .refine(
      (value) => CATEGORIES.includes(value),
      { message: `Категория должна быть одной из: ${CATEGORIES.join(', ')}` },
    ),
});

export const createProductSchema = productSchema;
export const updateProductSchema = productSchema;
