import createError from 'http-errors';

export const validateQuery = (schema) => (req, res, next) => {
  const { value, error } = schema.validate(req.query, { abortEarly: false, stripUnknown: true });

  if (error) {
    // Joi's own messages are not used because some of them repeat submitted values.
    const parameters = new Set(error.details.map(({ path }) => path[0]));

    throw createError(400, `Invalid query parameters: ${[...parameters].join(', ')}`, {
      errorCode: 'VALIDATION_ERROR',
    });
  }

  // Express defines req.query as a getter, so it cannot be replaced.
  req.validatedQuery = value;
  next();
};
