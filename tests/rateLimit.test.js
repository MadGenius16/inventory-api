import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { User } from '../src/models/userModel.js';
import { createCapturingLogger } from './helpers/capturingLogger.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;
// Each login hashes a password, so 20 of them exceed the default 5 seconds on a busy CPU.
const TEST_TIMEOUT_MS = 30_000;

const INVITE_CODE = 'warehouse-code-1';
const FIFTEEN_MINUTES_MS = 900_000;
const ONE_HOUR_MS = 3_600_000;

const credentials = { email: 'olena@example.com', password: 'correct horse' };

const tooManyRequestsBody = {
  error: { code: 'TOO_MANY_REQUESTS', message: 'Too many attempts, try again later' },
};

describe('rate limits', { timeout: TEST_TIMEOUT_MS }, () => {
  let app;
  let mongoServer;

  const logIn = (overrides) => {
    return request(app)
      .post('/auth/login')
      .send({ ...credentials, ...overrides });
  };

  const register = (overrides) => {
    return request(app)
      .post('/auth/register')
      .send({ ...credentials, name: 'Olena', inviteCode: INVITE_CODE, ...overrides });
  };

  const repeat = async (times, sendRequest) => {
    const statuses = [];

    for (let attempt = 0; attempt < times; attempt += 1) {
      statuses.push((await sendRequest()).status);
    }

    return statuses;
  };

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), createLogger('silent'));
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    app = createApp({ logger: createLogger('silent'), inviteCode: INVITE_CODE });
    await User.deleteMany();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  it('blocks every login after 20 failed ones', async () => {
    await register();

    expect(await repeat(20, () => logIn({ password: 'wrong horse' }))).toEqual(Array(20).fill(401));

    const response = await logIn();

    expect(response.status).toBe(429);
    expect(response.body).toEqual(tooManyRequestsBody);
  });

  it('blocks registration after 10 attempts with any outcome', async () => {
    const outcomes = [
      await register(),
      await register(),
      await register({ inviteCode: 'warehouse-code-2' }),
      await register({ name: '' }),
    ];

    expect(outcomes.map(({ status }) => status)).toEqual([201, 409, 403, 400]);
    expect(await repeat(6, () => register())).toEqual(Array(6).fill(409));

    const response = await register({ email: 'petro@example.com' });

    expect(response.status).toBe(429);
    expect(response.body).toEqual(tooManyRequestsBody);
  });

  it('does not count successful logins', async () => {
    await register();
    await repeat(19, () => logIn({ password: 'wrong horse' }));

    expect(await repeat(5, () => logIn())).toEqual(Array(5).fill(200));
    expect((await logIn({ password: 'wrong horse' })).status).toBe(401);
    expect((await logIn()).status).toBe(429);
  });

  it('does not count logins that fail because of a server error', async () => {
    await register();
    const findOne = vi.spyOn(User, 'findOne').mockRejectedValue(new Error('database is down'));

    expect(await repeat(20, () => logIn())).toEqual(Array(20).fill(500));

    findOne.mockRestore();
    expect((await logIn()).status).toBe(200);
  });

  it('allows logins again 15 minutes after the first failed one', async () => {
    const startedAt = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: startedAt });
    await register();
    await repeat(20, () => logIn({ password: 'wrong horse' }));

    vi.setSystemTime(startedAt + FIFTEEN_MINUTES_MS - 1);
    expect((await logIn()).status).toBe(429);

    vi.setSystemTime(startedAt + FIFTEEN_MINUTES_MS);
    expect((await logIn()).status).toBe(200);
  });

  it('allows registration again an hour after the first attempt', async () => {
    const startedAt = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: startedAt });
    await repeat(10, () => register({ name: '' }));

    vi.setSystemTime(startedAt + ONE_HOUR_MS - 1);
    expect((await register()).status).toBe(429);

    vi.setSystemTime(startedAt + ONE_HOUR_MS);
    expect((await register()).status).toBe(201);
  });

  it('counts logins and registrations separately and limits no other endpoint', async () => {
    const registration = await register();
    const cookie = registration.headers['set-cookie'][0].split(';')[0];
    await repeat(9, () => register({ name: '' }));

    expect((await register()).status).toBe(429);
    expect((await logIn({ password: 'wrong horse' })).status).toBe(401);

    await repeat(19, () => logIn({ password: 'wrong horse' }));

    expect((await logIn()).status).toBe(429);
    expect((await request(app).get('/health')).status).toBe(200);
    expect((await request(app).get('/auth/me').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/auth/logout').set('Cookie', cookie)).status).toBe(204);
  });

  it('checks the limits before the body', async () => {
    await repeat(20, () => logIn({ password: '' }));
    await repeat(10, () => register({ name: '' }));

    const sendMalformed = (path) => request(app).post(path).type('json').send('{"broken"');

    expect((await logIn({ password: '' })).status).toBe(429);
    expect((await register({ name: '' })).status).toBe(429);
    expect((await register({ inviteCode: 'warehouse-code-2' })).status).toBe(429);
    expect((await sendMalformed('/auth/login')).status).toBe(429);
    expect((await sendMalformed('/auth/register')).status).toBe(429);
  });

  it('counts separately in each application instance', async () => {
    await repeat(10, () => register({ name: '' }));
    expect((await register()).status).toBe(429);

    app = createApp({ logger: createLogger('silent'), inviteCode: INVITE_CODE });

    expect((await register()).status).toBe(201);
  });

  describe('behind a proxy', () => {
    const registerFrom = (forwardedFor) => {
      return register({ name: '' }).set('X-Forwarded-For', forwardedFor);
    };

    it('ignores the forwarding header by default', async () => {
      let client = 0;
      const statuses = await repeat(11, () => {
        client += 1;
        return registerFrom(`203.0.113.${client}`);
      });

      expect(statuses).toEqual([...Array(10).fill(400), 429]);
    });

    it('warns in the application log about an unexpected forwarding header', async () => {
      const { lines, logger } = createCapturingLogger();
      app = createApp({ logger, inviteCode: INVITE_CODE });

      await registerFrom('203.0.113.1');

      expect(lines.join('')).toContain('ERR_ERL_UNEXPECTED_X_FORWARDED_FOR');
    });

    it('counts clients separately when the number of proxies is set', async () => {
      app = createApp({
        logger: createLogger('silent'),
        inviteCode: INVITE_CODE,
        trustProxy: 1,
      });
      await repeat(10, () => registerFrom('203.0.113.1'));

      expect((await registerFrom('203.0.113.1')).status).toBe(429);
      expect((await registerFrom('203.0.113.2')).status).toBe(400);
      // The proxy appends the real address, so what the client sent is on the left.
      expect((await registerFrom('203.0.113.3, 203.0.113.1')).status).toBe(429);
    });
  });
});
