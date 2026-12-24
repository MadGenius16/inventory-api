import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { createCapturingLogger } from './helpers/capturingLogger.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;

describe('GET /health', () => {
  const { lines, logger } = createCapturingLogger();
  const app = createApp({ logger });
  let mongoServer;

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), createLogger('silent'));
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  it('answers 200 while the database is connected, without logging the request', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', database: 'connected' });
    expect(lines).toEqual([]);
  });

  it('answers 503 and logs the request after the database connection is lost', async () => {
    await mongoServer.stop();

    await vi.waitFor(async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(503);
      expect(response.body).toEqual({ status: 'error', database: 'disconnected' });
    }, 4000);

    expect(JSON.parse(lines.at(-1))).toMatchObject({
      req: { url: '/health' },
      res: { statusCode: 503 },
    });
  });
});
