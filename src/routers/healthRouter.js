import { Router } from 'express';
import { showHealth } from '../controllers/healthController.js';

export const healthRouter = Router();

healthRouter.get('/health', showHealth);
