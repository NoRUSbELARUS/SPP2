import { Router } from 'express';
import { loginGuard, recoveryStore } from '../auth/guards.js';
import { signToken } from '../auth/jwt.js';
import {
  createSession,
  listSessionsForUser,
  revokeAllForUser,
  revokeSession,
} from '../auth/sessions.js';
import { config } from '../config.js';
import { asyncHandler, HttpError } from '../errors.js';
import { logger } from '../logger.js';
import { sendRecoveryEmail } from '../mailer.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { forgotSchema, loginSchema, resetSchema } from '../schemas/auth.js';
import {
  findUserByEmail,
  publicUser,
  setUserPassword,
  verifyCredentials,
} from '../store/users.js';

const router = Router();

function locked(res, guard) {
  res.set('Retry-After', String(Math.max(1, guard.retryAfter)));
  throw new HttpError(
    429,
    'Слишком много попыток. Попробуйте позже',
    [],
    'TOO_MANY_REQUESTS',
  );
}

// POST /api/auth/login — получить временный ключ (JWT, 15 минут)
router.post(
  '/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const key = `${req.ip}:${email}`;
    const guard = loginGuard.check(key);
    if (guard.blocked) locked(res, guard);

    const user = await verifyCredentials(email, password);
    if (!user) {
      const failed = loginGuard.fail(key);
      logger.warn('auth.login.failed', {
        requestId: req.id,
        email,
        ip: req.ip,
        attempts: failed.attempts,
      });
      if (failed.blocked) locked(res, failed); // 429 + Retry-After
      throw new HttpError(
        401,
        'Неверные учётные данные',
        [],
        'INVALID_CREDENTIALS',
      );
    }

    loginGuard.clear(key);
    const jti = createSession(user);
    const token = signToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      jti,
    });

    logger.info('auth.login.success', {
      requestId: req.id,
      userId: user.id,
      role: user.role,
    });
    res.json({
      token,
      tokenType: 'Bearer',
      expiresIn: config.tokenTtlSeconds,
      user: publicUser(user),
    });
  }),
);

// POST /api/auth/logout — отозвать текущий ключ
router.post('/logout', authenticate, (req, res) => {
  revokeSession(req.user.jti);
  logger.info('auth.logout', { requestId: req.id, userId: req.user.id });
  res.status(204).end();
});

// GET /api/auth/me — данные текущего пользователя и его роль
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

// GET /api/auth/sessions — список активных подключений пользователя
router.get('/sessions', authenticate, (req, res) => {
  const sessions = listSessionsForUser(req.user.id);
  res.json({ limit: config.maxSessionsPerUser, count: sessions.length, sessions });
});

// DELETE /api/auth/sessions — закрыть все свои подключения
router.delete('/sessions', authenticate, (req, res) => {
  revokeAllForUser(req.user.id);
  res.json({ message: 'Все активные подключения закрыты' });
});

// POST /api/auth/forgot — запросить восстановление доступа
router.post(
  '/forgot',
  validate(forgotSchema),
  asyncHandler(async (req, res) => {
    const { email } = req.body;
    const key = `forgot:${req.ip}:${email}`;
    const guard = loginGuard.check(key, 5, 60 * 60 * 1000);
    if (guard.blocked) locked(res, guard);
    loginGuard.fail(key, 5, 60 * 60 * 1000);

    const user = await findUserByEmail(email);
    let recoveryToken;
    if (user) {
      recoveryToken = recoveryStore.create(user.id);
      await sendRecoveryEmail(user.email, recoveryToken);
    }

    logger.info('auth.forgot.requested', { requestId: req.id, email });
    res.status(202).json({
      message:
        'Если такой аккаунт существует, ссылка для восстановления отправлена на почту',
      // Только для демо и тестов: в продакшене поле отсутствует.
      ...(config.revealRecoveryToken && recoveryToken
        ? { recoveryToken }
        : {}),
    });
  }),
);

// POST /api/auth/reset — установить новый пароль по одноразовому токену
router.post(
  '/reset',
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body;
    const recovery = recoveryStore.consume(token);
    if (!recovery) {
      throw new HttpError(
        400,
        'Ссылка восстановления недействительна или истекла',
        [],
        'INVALID_RECOVERY_TOKEN',
      );
    }

    await setUserPassword(recovery.userId, password);
    revokeAllForUser(recovery.userId); // старые ключи сразу недействительны
    logger.info('auth.password.reset', {
      requestId: req.id,
      userId: recovery.userId,
    });
    res.json({ message: 'Пароль изменён. Выполните вход с новым паролем.' });
  }),
);

export default router;
