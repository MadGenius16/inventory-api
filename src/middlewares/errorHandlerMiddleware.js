import { ClientError } from '../errors/clientError.js';

const toClientError = (err) => {
  if (err instanceof ClientError) {
    return err;
  }

  if (err.type === 'entity.parse.failed') {
    return new ClientError(400, 'MALFORMED_JSON', 'Request body is not valid JSON');
  }

  // Express and its body parser mark the other errors caused by the request
  // with a 4xx status.
  if (err.status >= 400 && err.status < 500) {
    return new ClientError(err.status, 'BAD_REQUEST', 'Request could not be processed');
  }

  return null;
};

// Express recognizes error handlers by their four parameters.
export const errorHandlerMiddleware = (err, req, res, next) => {
  const clientError = toClientError(err);

  // Client errors are not passed to the request logger: a body parser error
  // contains the raw body, which may include a password.
  if (clientError && !res.headersSent) {
    const { status, code, message } = clientError;
    res.status(status).json({ error: { code, message } });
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
