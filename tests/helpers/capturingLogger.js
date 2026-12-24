import { Writable } from 'node:stream';
import { createLogger } from '../../src/config/logger.js';

export const createCapturingLogger = () => {
  const lines = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });

  return { lines, logger: createLogger('info', stream) };
};
