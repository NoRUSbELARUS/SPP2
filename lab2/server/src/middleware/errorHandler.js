import multer from 'multer';
import { HttpError } from '../errors.js';

export function notFound(req, res, next) {
  next(new HttpError(404, `Маршрут ${req.method} ${req.originalUrl} не найден`));
}

export function errorHandler(error, req, res, next) {
  let status = 500;
  let message = 'Внутренняя ошибка сервера';
  let details = [];

  if (error instanceof HttpError) {
    status = error.status;
    message = error.message;
    details = error.details;
  } else if (error instanceof multer.MulterError) {
    status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message =
      error.code === 'LIMIT_FILE_SIZE'
        ? 'Файл слишком большой (максимум 5 МБ)'
        : `Ошибка загрузки файла: ${error.message}`;
    details = [{ field: 'image', message }];
  } else if (error instanceof SyntaxError && error.type === 'entity.parse.failed') {
    status = 400;
    message = 'Некорректный JSON в теле запроса';
  }

  if (status >= 500) console.error(error);

  if (res.headersSent) return next(error);

  res.status(status).json({ error: { message, details } });
}
