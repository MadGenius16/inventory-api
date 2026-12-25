import { json, Router } from 'express';
import {
  createLoginHandler,
  createLogoutHandler,
  createRegisterHandler,
  showCurrentUser,
} from '../controllers/authController.js';
import {
  createLoginRateLimiter,
  createRegistrationRateLimiter,
} from '../middlewares/rateLimitMiddleware.js';
import { validateBody } from '../middlewares/validateBodyMiddleware.js';
import { loginSchema, registrationSchema } from '../validation/auth.js';

export const createPublicAuthRouter = ({ logger, inviteCode, cookieSecure }) => {
  const router = Router();

  // The body is parsed per route, so that requests to other /auth paths reach
  // authentication with their body unread.
  router.post(
    '/register',
    createRegistrationRateLimiter({ logger }),
    json(),
    validateBody(registrationSchema),
    createRegisterHandler({ inviteCode, cookieSecure }),
  );
  router.post(
    '/login',
    createLoginRateLimiter({ logger }),
    json(),
    validateBody(loginSchema),
    createLoginHandler({ cookieSecure }),
  );

  return router;
};

export const createProtectedAuthRouter = ({ cookieSecure }) => {
  const router = Router();

  router.post('/logout', createLogoutHandler({ cookieSecure }));
  router.get('/me', showCurrentUser);

  return router;
};
