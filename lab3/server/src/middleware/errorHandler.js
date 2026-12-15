import multer from 'multer';
import { HttpError } from '../errors.js';
import { logger } from '../logger.js';

// Известные маршруты и поддерживаемые методы: запрос, попавший сюда,
// либо не прошёл по методу (405), либо указывает на несуществующий путь (404).
const ROUTES = [
  ['/health', ['GET']],
  ['/api/auth/login', ['POST']],
  ['/api/auth/logout', ['POST']],
  ['/api/auth/me', ['GET']],
  ['/api/auth/sessions', ['GET', 'DELETE']],
  ['/api/auth/forgot', ['POST']],
  ['/api/auth/reset', ['POST']],
  ['/api/admin/users', ['GET']],
  ['/api/admin/sessions', ['GET']],
  ['/api/products', ['GET', 'POST']],
  ['/api/products/', ['GET', 'PUT', 'PATCH', 'DELETE']],
  ['/api-docs', ['GET']],
];

export function methodNotAllowed(req, res, next) {
  const match = ROUTES.find(
    ([prefix]) =>
      req.path === prefix ||
      req.path.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`),
  );
  if (!match || match[1].includes(req.method)) return next();

  res.set('Allow', match[1].join(', '));
  next(
    new HttpError(
      405,
      `Метод ${req.method} не поддерживается для ${req.path}`,
      [],
      'METHOD_NOT_ALLOWED',
    ),
  );
}

export function notFound(req, res, next) {
  next(
    new HttpError(
      404,
      `Маршрут ${req.method} ${req.originalUrl} не найден`,
      [],
      'NOT_FOUND',
    ),
  );
}

export function errorHandler(error, req, res, next) {
  let status = 500;
  let message = 'Внутренняя ошибка сервера';
  let details = [];
  let code = 'INTERNAL_ERROR';

  if (error instanceof HttpError) {
    ({ status, message, details, code } = error);
  } else if (error instanceof multer.MulterError) {
    status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    code = status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    message =
      status === 413
        ? 'Файл слишком большой (максимум 5 МБ)'
        : `Ошибка загрузки файла: ${error.message}`;
    details = [{ field: 'image', message }];
  } else if (error instanceof SyntaxError && error.type === 'entity.parse.failed') {
    status = 400;
    code = 'MALFORMED_JSON';
    message = 'Некорректный JSON в теле запроса';
  }

  logger[status >= 500 ? 'error' : 'warn']('http.error', {
    requestId: req.id,
    method: req.method,
    path: req.originalUrl.split('?')[0],
    status,
    code,
    message,
    ...(status >= 500 ? { stack: error.stack } : {}),
  });

  if (res.headersSent) return next(error);
  res.status(status).json({ error: { code, message, details, requestId: req.id } });
}
