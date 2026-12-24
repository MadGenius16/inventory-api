import pino from 'pino';

const redactedPaths = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export const createLogger = (level, destination) => {
  return pino({ level, redact: redactedPaths }, destination);
};
