import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { errorHandlerMiddleware } from '../src/middlewares/errorHandlerMiddleware.js';

describe('error responses', () => {
  it('answers an unknown route with a JSON 404', async () => {
    const response = await request(createApp({ logger: createLogger('silent') })).get('/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found' },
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
