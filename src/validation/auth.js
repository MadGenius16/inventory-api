import Joi from 'joi';

const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 64;

// Joi's min and max count UTF-16 units, so an emoji would count as two characters.
const checkPasswordLength = (password, helpers) => {
  const { length } = [...password];

  return length >= MIN_PASSWORD_LENGTH && length <= MAX_PASSWORD_LENGTH
    ? password
    : helpers.error('any.invalid');
};

export const emailSchema = Joi.string()
  .trim()
  .lowercase()
  // Joi's bundled list of top-level domains goes out of date, so any is allowed.
  .email({ tlds: { allow: false } })
  .required();

export const registrationSchema = Joi.object({
  email: emailSchema,
  name: Joi.string().trim().required(),
  password: Joi.string().custom(checkPasswordLength).required(),
  inviteCode: Joi.string().required(),
});

export const loginSchema = Joi.object({
  email: emailSchema,
  // The length rule applies only when a password is chosen.
  password: Joi.string().required(),
});
