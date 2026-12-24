import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createCapturingLogger } from './helpers/capturingLogger.js';

describe('request logging', () => {
  it('logs the method, URL and status without credentials', async () => {
    const { lines, logger } = createCapturingLogger();

    await request(createApp({ logger }))
      .get('/unknown')
      .set('Authorization', 'Bearer secret-token')
      .set('Cookie', 'session=secret-cookie');

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      req: { method: 'GET', url: '/unknown' },
      res: { statusCode: 404 },
    });
    expect(lines[0]).not.toContain('secret-token');
    expect(lines[0]).not.toContain('secret-cookie');
  });

  it('logs a rejected request to /health', async () => {
    const { lines, logger } = createCapturingLogger();

    await request(createApp({ logger })).post('/health');

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      req: { method: 'POST', url: '/health' },
      res: { statusCode: 404 },
    });
  });
});
