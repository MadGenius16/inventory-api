import cookieParser from 'cookie-parser';
import express from 'express';
import { authenticateMiddleware } from './middlewares/authenticateMiddleware.js';
import { errorHandlerMiddleware } from './middlewares/errorHandlerMiddleware.js';
import { notFoundMiddleware } from './middlewares/notFoundMiddleware.js';
import { createRequestLogger } from './middlewares/requestLoggerMiddleware.js';
import { createProtectedAuthRouter, createPublicAuthRouter } from './routers/authRouter.js';
import { healthRouter } from './routers/healthRouter.js';
import { productRouter } from './routers/productRouter.js';

export const createApp = ({ logger, inviteCode, cookieSecure = true, trustProxy = 0 }) => {
  const app = express();

  // Express's own default is kept when there are no proxies, because only then
  // does express-rate-limit warn about an unexpected X-Forwarded-For header.
  if (trustProxy > 0) {
    app.set('trust proxy', trustProxy);
  }

  app.use(createRequestLogger(logger));
  app.use(cookieParser());

  // Express answers OPTIONS itself on every path that has a route, which would
  // bypass authentication on the public ones. No endpoint supports OPTIONS.
  app.options(/.*/, authenticateMiddleware, notFoundMiddleware);

  // Public routes. Everything registered after authentication requires a Session.
  app.use(healthRouter);
  app.use('/auth', createPublicAuthRouter({ logger, inviteCode, cookieSecure }));

  app.use(authenticateMiddleware);

  app.use('/auth', createProtectedAuthRouter({ cookieSecure }));
  app.use('/products', productRouter);

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
};
