import { getHealth } from '../services/healthService.js';

export const showHealth = (req, res) => {
  const health = getHealth();

  res.status(health.status === 'ok' ? 200 : 503).json(health);
};
