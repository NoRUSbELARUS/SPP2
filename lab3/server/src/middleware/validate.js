import { HttpError } from '../errors.js';

/**
 * Проверяет часть запроса (body / params / query) по Zod-схеме.
 * При ошибке передаёт 422 (Unprocessable Entity) с подробностями по каждому полю.
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'form',
        message: issue.message,
      }));
      return next(
        new HttpError(
          422,
          'Проверьте правильность заполнения полей',
          details,
          'VALIDATION_ERROR',
        ),
      );
    }

    req[source] = result.data;
    next();
  };
}

/** Проверяет параметр маршрута :id (отдельно от остальных params). */
export function validateId(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params.id);
    if (!result.success) {
      return next(
        new HttpError(
          422,
          'Некорректный ID товара',
          result.error.issues.map((issue) => ({
            field: 'id',
            message: issue.message,
          })),
          'VALIDATION_ERROR',
        ),
      );
    }
    req.params.id = result.data;
    next();
  };
}
