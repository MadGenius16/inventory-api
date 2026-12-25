import 'dotenv/config';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';

let logger = createLogger('info');

const startServer = ({ port, inviteCode, cookieSecure, trustProxy }) => {
  const app = createApp({ logger, inviteCode, cookieSecure, trustProxy });
  const server = app.listen(port, (err) => {
    if (err) {
      logger.fatal({ err }, 'Server failed to start');
      process.exit(1);
    }

    logger.info(`Server listening on port ${port}`);
  });

  const shutDown = (signal) => {
    logger.info(`${signal} received, shutting down`);

    server.close(async () => {
      await disconnectDatabase();
      logger.info('Server stopped');
    });
  };

  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
};

try {
  const env = loadEnv(process.env);
  logger = createLogger(env.LOG_LEVEL);

  await connectDatabase(env.MONGODB_URI, logger);
  startServer({
    port: env.PORT,
    inviteCode: env.INVITE_CODE,
    cookieSecure: env.COOKIE_SECURE,
    trustProxy: env.TRUST_PROXY,
  });
} catch (err) {
  logger.fatal({ err }, 'Server failed to start');
  process.exit(1);
}
