import { ClientError } from '../errors/clientError.js';

const describeInvalidBody = (details) => {
  // Joi's own messages are not used because some of them repeat submitted values.
  const fields = new Set(details.map(({ path }) => path[0]).filter((field) => field !== undefined));

  return fields.size > 0
    ? `Invalid fields: ${[...fields].join(', ')}`
    : 'Request body must be a JSON object';
};

export const createBodyValidator = (schema) => {
  return (req, res, next) => {
    // Express leaves the body undefined when the request does not contain JSON.
    const { value, error } = schema.validate(req.body ?? {}, {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      throw new ClientError(400, 'VALIDATION_ERROR', describeInvalidBody(error.details));
    }

    req.body = value;
    next();
  };
};
