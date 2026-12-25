import createError from 'http-errors';

// Must run after authentication, which sets req.user.
export const authorizeAdminMiddleware = (req, res, next) => {
  if (req.user.role !== 'admin') {
    throw createError(403, 'This action requires an Admin', { errorCode: 'FORBIDDEN' });
  }

  next();
};
