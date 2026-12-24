// Express recognizes error handlers by their four parameters.
export const errorHandlerMiddleware = (err, req, res, next) => {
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
