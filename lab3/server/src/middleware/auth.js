import { verifyToken } from '../auth/jwt.js';
import { getSession } from '../auth/sessions.js';
import { HttpError } from '../errors.js';

/** Требует действительный временный ключ (JWT) и активную сессию. */
export function authenticate(req, res, next) {
  const [scheme, token] = (req.get('authorization') || '').split(' ');

  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    res.set('WWW-Authenticate', 'Bearer');
    return next(new HttpError(401, 'Требуется авторизация', [], 'UNAUTHORIZED'));
  }

  const claims = verifyToken(token);
  const session = claims && getSession(claims.jti);
  if (
    !claims ||
    !session ||
    session.sub !== claims.sub ||
    session.role !== claims.role
  ) {
    res.set('WWW-Authenticate', 'Bearer error="invalid_token"');
    return next(
      new HttpError(401, 'Токен недействителен или истёк', [], 'INVALID_TOKEN'),
    );
  }

  req.user = {
    id: session.sub,
    email: session.email,
    role: session.role,
    jti: claims.jti,
  };
  next();
}

/** Проверяет роль: authorize('editor', 'admin'). */
export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new HttpError(401, 'Требуется авторизация', [], 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new HttpError(403, 'Недостаточно прав для операции', [], 'FORBIDDEN'),
      );
    }
    next();
  };
}
