import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { errorHandlerMiddleware } from '../src/middlewares/errorHandlerMiddleware.js';

describe('error responses', () => {
  it('answers an unknown route without a Session with a JSON 401', async () => {
    const response = await request(createApp({ logger: createLogger('silent') })).get('/unknown');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Authentication is required' },
    });
  });

  it('answers an unexpected error with a JSON 500 that hides the details', async () => {
    const app = express();
    app.get('/boom', async () => {
      throw new Error('secret database detail');
    });
    app.use(errorHandlerMiddleware);

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });
});
