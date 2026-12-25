import createError from 'http-errors';
import { SESSION_COOKIE_NAME } from '../config/session.js';
import { findSessionUser } from '../services/authService.js';

export const authenticateMiddleware = async (req, res, next) => {
  const token = req.cookies[SESSION_COOKIE_NAME];
  // cookie-parser turns values with the j: prefix into objects.
  const user = typeof token === 'string' ? await findSessionUser(token) : null;

  if (!user) {
    throw createError(401, 'Authentication is required', { errorCode: 'UNAUTHENTICATED' });
  }

  req.user = user;
  next();
};
