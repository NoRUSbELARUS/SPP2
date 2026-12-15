import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const numberFromEnv = (name, fallback, min, max) =>
  Math.min(max, Math.max(min, Number(process.env[name]) || fallback));

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  databaseUrl:
    process.env.DATABASE_URL || 'postgres://lab:lab@localhost:5432/spplab',
  uploadDir: path.join(__dirname, 'uploads'),
  maxFileSize: 5 * 1024 * 1024,
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],

  // Временные ключи доступа (JWT, HS256).
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  tokenTtlSeconds: numberFromEnv('TOKEN_TTL_SECONDS', 15 * 60, 30, 86400),
  recoveryTtlSeconds: numberFromEnv('RECOVERY_TTL_SECONDS', 15 * 60, 30, 86400),
  maxSessionsPerUser: numberFromEnv('MAX_SESSIONS_PER_USER', 3, 1, 20),

  // Защита от подбора учётных данных.
  loginMaxAttempts: numberFromEnv('LOGIN_MAX_ATTEMPTS', 5, 2, 50),
  loginLockMs: numberFromEnv('LOGIN_LOCK_MINUTES', 15, 1, 1440) * 60 * 1000,

  // Сложность scrypt (логарифм N). BCRYPT_ROUNDS поддерживается для CI.
  passwordCost: numberFromEnv('BCRYPT_ROUNDS', 14, 10, 16),

  // В демо/тестах токен восстановления показывается в ответе, чтобы
  // сценарий можно было проверить без настоящего SMTP-сервера.
  revealRecoveryToken:
    process.env.REVEAL_RECOVERY_TOKEN === 'true' ||
    (process.env.REVEAL_RECOVERY_TOKEN !== 'false' &&
      process.env.NODE_ENV !== 'production'),

  logDir: path.join(__dirname, '..', 'logs'),
  logLevel: process.env.LOG_LEVEL || 'info',
};
