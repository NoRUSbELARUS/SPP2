/** Ошибка с кодом, соответствующим семантике HTTP-статуса. */
export class HttpError extends Error {
  constructor(status, message, details = [], code = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
    this.code = code || defaultCode(status);
  }
}

function defaultCode(status) {
  return (
    {
      400: 'BAD_REQUEST',
      401: 'UNAUTHORIZED',
      403: 'FORBIDDEN',
      404: 'NOT_FOUND',
      405: 'METHOD_NOT_ALLOWED',
      409: 'CONFLICT',
      413: 'PAYLOAD_TOO_LARGE',
      415: 'UNSUPPORTED_MEDIA_TYPE',
      422: 'VALIDATION_ERROR',
      429: 'TOO_MANY_REQUESTS',
      500: 'INTERNAL_ERROR',
    }[status] || 'ERROR'
  );
}

export const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);
