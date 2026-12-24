import express from 'express';
import { errorHandlerMiddleware } from './middlewares/errorHandlerMiddleware.js';
import { notFoundMiddleware } from './middlewares/notFoundMiddleware.js';
import { createRequestLogger } from './middlewares/requestLoggerMiddleware.js';
import { healthRouter } from './routers/healthRouter.js';

export const createApp = ({ logger }) => {
  const app = express();

  app.use(createRequestLogger(logger));
  app.use(healthRouter);

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
};
