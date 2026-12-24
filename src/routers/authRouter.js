import { json, Router } from 'express';
import { createRegisterHandler } from '../controllers/authController.js';
import { validateBody } from '../middlewares/validateBodyMiddleware.js';
import { registrationSchema } from '../validation/auth.js';

export const createAuthRouter = ({ inviteCode }) => {
  const router = Router();

  router.use(json());
  router.post('/register', validateBody(registrationSchema), createRegisterHandler({ inviteCode }));

  return router;
};
