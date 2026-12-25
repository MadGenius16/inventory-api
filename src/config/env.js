import Joi from 'joi';

const envSchema = Joi.object({
  PORT: Joi.number().port().required(),
  MONGODB_URI: Joi.string()
    .pattern(/^mongodb(\+srv)?:\/\/\S+$/)
    .required()
    // Joi's default message includes the value, which may contain a password.
    .messages({
      'string.pattern.base': '"MONGODB_URI" must start with mongodb:// or mongodb+srv://',
    }),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace')
    .empty('')
    .default('info'),
  INVITE_CODE: Joi.string().min(16).required(),
  COOKIE_SECURE: Joi.boolean().empty('').default(true),
  TRUST_PROXY: Joi.number().integer().min(0).empty('').default(0),
});

export const loadEnv = (source) => {
  const { value, error } = envSchema.validate(source, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    // Joi's error object keeps the raw input, so only its message is passed on.
    throw new Error(`Invalid environment variables: ${error.message}`);
  }

  return value;
};
