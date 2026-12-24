import { json, Router } from 'express';
import Joi from 'joi';
import { createRegisterHandler } from '../controllers/authController.js';
import { createBodyValidator } from '../middlewares/validateBodyMiddleware.js';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 64;

// Joi's min and max count UTF-16 units, so an emoji would count as two characters.
const checkPasswordLength = (password, helpers) => {
  const { length } = [...password];

  return length >= MIN_PASSWORD_LENGTH && length <= MAX_PASSWORD_LENGTH
    ? password
    : helpers.error('any.invalid');
};

const registrationSchema = Joi.object({
  // Joi's bundled list of top-level domains goes out of date, so any is allowed.
  email: Joi.string()
    .trim()
    .lowercase()
    .email({ tlds: { allow: false } })
    .required(),
  name: Joi.string().trim().required(),
  password: Joi.string().custom(checkPasswordLength).required(),
  inviteCode: Joi.string().required(),
});

export const createAuthRouter = ({ inviteCode }) => {
  const router = Router();

  router.use(json());
  router.post(
    '/register',
    createBodyValidator(registrationSchema),
    createRegisterHandler({ inviteCode }),
  );

  return router;
};
