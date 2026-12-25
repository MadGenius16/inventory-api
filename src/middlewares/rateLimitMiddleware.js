import { rateLimit } from 'express-rate-limit';
import createError from 'http-errors';

const MINUTE_MS = 60 * 1000;

const rejectRequest = (req, res, next) => {
  next(createError(429, 'Too many attempts, try again later', { errorCode: 'TOO_MANY_REQUESTS' }));
};

// Counters are kept in the memory of each limiter, so every application
// instance must create its own.
const createRateLimiter = (options) => {
  return rateLimit({
    legacyHeaders: false,
    handler: rejectRequest,
    ...options,
  });
};

export const createLoginRateLimiter = ({ logger }) => {
  return createRateLimiter({
    logger,
    windowMs: 15 * MINUTE_MS,
    limit: 20,
    skipSuccessfulRequests: true,
    // Server errors are not counted either. Otherwise a database outage would
    // keep everyone at the same IP address locked out after it ends.
    requestWasSuccessful: (req, res) => res.statusCode < 400 || res.statusCode >= 500,
  });
};

export const createRegistrationRateLimiter = ({ logger }) => {
  return createRateLimiter({ logger, windowMs: 60 * MINUTE_MS, limit: 10 });
};
