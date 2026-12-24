import { isDatabaseConnected } from '../config/database.js';

export const getHealth = () => {
  return isDatabaseConnected()
    ? { status: 'ok', database: 'connected' }
    : { status: 'error', database: 'disconnected' };
};
