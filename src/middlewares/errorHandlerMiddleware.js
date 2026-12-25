import createError, { isHttpError } from 'http-errors';

const toClientError = (err) => {
  // Only the application's own errors have an errorCode, so only their messages
  // are known to be safe to send. Library errors may use code for internal details.
  if (isHttpError(err) && err.expose && err.errorCode) {
    return err;
  }

  if (err.type === 'entity.parse.failed') {
    return createError(400, 'Request body is not valid JSON', { errorCode: 'MALFORMED_JSON' });
  }

  // Express and its body parser mark the other errors caused by the request
  // with a 4xx status.
  if (err.status >= 400 && err.status < 500) {
    return createError(err.status, 'Request could not be processed', { errorCode: 'BAD_REQUEST' });
  }

  return null;
};

// Express recognizes error handlers by their four parameters.
export const errorHandlerMiddleware = (err, req, res, next) => {
  const clientError = toClientError(err);

  // Client errors are not passed to the request logger: a body parser error
  // contains the raw body, which may include a password.
  if (clientError && !res.headersSent) {
    const { status, errorCode, message } = clientError;
    res.status(status).json({ error: { code: errorCode, message } });
    return;
  }

  // The request logger picks up res.err and logs it with its stack trace.
  res.err = err;

  if (res.headersSent) {
    next(err);
    return;
  }

  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
  });
};
