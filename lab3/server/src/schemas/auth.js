import { z } from 'zod';

const email = z
  .string({ error: 'Email обязателен' })
  .trim()
  .toLowerCase()
  .email('Некорректный адрес электронной почты');

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Введите пароль').max(200),
});

export const forgotSchema = z.object({ email });

export const resetSchema = z.object({
  token: z.string().min(10, 'Некорректный токен восстановления'),
  password: z
    .string()
    .min(8, 'Пароль должен быть не короче 8 символов')
    .max(200, 'Пароль слишком длинный'),
});
