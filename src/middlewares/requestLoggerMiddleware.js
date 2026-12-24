import { pinoHttp } from 'pino-http';

const chooseLogLevel = (req, res, err) => {
  if (err || res.statusCode >= 500) {
    return 'error';
  }

  // Monitoring may poll /health every minute, so its successes are not logged.
  const isHealthy = req.path === '/health' && res.statusCode < 400;

  return isHealthy ? 'silent' : 'info';
};

export const createRequestLogger = (logger) => {
  return pinoHttp({ logger, customLogLevel: chooseLogLevel });
};
