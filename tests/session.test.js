import { createHash } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { Session } from '../src/models/sessionModel.js';
import { User } from '../src/models/userModel.js';
import { createCapturingLogger } from './helpers/capturingLogger.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;

const INVITE_CODE = 'warehouse-code-1';
const FIVE_DAYS_MS = 432_000_000;

const olena = { email: 'olena@example.com', password: 'correct horse' };
const petro = { email: 'petro@example.com', password: 'battery staple' };

const unauthenticatedBody = {
  error: { code: 'UNAUTHENTICATED', message: 'Authentication is required' },
};

const getSetCookie = (response) => response.headers['set-cookie'][0];

const getCookie = (response) => getSetCookie(response).split(';')[0];

const getToken = (response) => getCookie(response).split('=')[1];

const getCookieAttributes = (response) => {
  return getSetCookie(response)
    .split('; ')
    .slice(1)
    .filter((attribute) => !attribute.startsWith('Expires='))
    .sort();
};

describe('Sessions', () => {
  const { lines, logger } = createCapturingLogger();
  let app;
  let mongoServer;

  const register = (credentials, name) => {
    return request(app)
      .post('/auth/register')
      .send({ ...credentials, name, inviteCode: INVITE_CODE });
  };

  const logIn = (credentials) => request(app).post('/auth/login').send(credentials);

  const logOut = (cookie) => request(app).post('/auth/logout').set('Cookie', cookie);

  const showCurrentUser = (cookie) => request(app).get('/auth/me').set('Cookie', cookie);

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), createLogger('silent'));
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    // A new instance for each test, so that rate limits do not carry over.
    app = createApp({ logger, inviteCode: INVITE_CODE });
    await User.deleteMany();
    await Session.deleteMany();
    await register(olena, 'Olena');
    lines.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  describe('starting', () => {
    it('lets a User who logged in see who they are', async () => {
      const login = await logIn(olena);
      const response = await showCurrentUser(getCookie(login));

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: login.body.id,
        email: 'olena@example.com',
        name: 'Olena',
        role: 'user',
      });
    });

    it('treats a stored User without a role as an ordinary User', async () => {
      await User.collection.updateOne({ email: olena.email }, { $unset: { role: '' } });

      const login = await logIn(olena);
      const response = await showCurrentUser(getCookie(login));

      expect(login.body.role).toBe('user');
      expect(response.body.role).toBe('user');
    });

    it('logs a User in when they register', async () => {
      const registration = await register(petro, 'Petro');
      const response = await showCurrentUser(getCookie(registration));

      expect(response.status).toBe(200);
      expect(response.body).toEqual(registration.body);
    });

    it('does not set a cookie when the login fails', async () => {
      const response = await logIn({ ...olena, password: 'wrong horse' });

      expect(response.headers).not.toHaveProperty('set-cookie');
    });

    it('sets a five-day cookie that scripts and plain HTTP cannot access', async () => {
      const expected = ['HttpOnly', 'Max-Age=432000', 'Path=/', 'SameSite=Lax', 'Secure'];

      expect(getCookieAttributes(await logIn(olena))).toEqual(expected);
      expect(getCookieAttributes(await register(petro, 'Petro'))).toEqual(expected);
    });

    it('removes only Secure from the cookie when it is disabled', async () => {
      const localApp = createApp({ logger, inviteCode: INVITE_CODE, cookieSecure: false });
      const response = await request(localApp).post('/auth/login').send(olena);

      expect(getCookieAttributes(response)).toEqual([
        'HttpOnly',
        'Max-Age=432000',
        'Path=/',
        'SameSite=Lax',
      ]);
    });

    it('stores only the SHA-256 hash of a 32-byte token', async () => {
      const token = getToken(await logIn(olena));
      const [session] = await Session.find().lean();

      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      expect(session.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
      expect(JSON.stringify(session)).not.toContain(token);
    });

    it('logs neither the password nor the token', async () => {
      const login = await logIn(olena);
      await showCurrentUser(getCookie(login));
      await logIn({ ...olena, password: 'wrong horse' });

      expect(lines).toHaveLength(3);
      expect(lines.join('')).not.toContain(getToken(login));
      expect(lines.join('')).not.toContain('correct horse');
      expect(lines.join('')).not.toContain('wrong horse');
    });
  });

  describe('ending', () => {
    it('ends exactly five days after login, despite activity', async () => {
      const loggedInAt = Date.now();
      vi.useFakeTimers({ toFake: ['Date'], now: loggedInAt });
      const cookie = getCookie(await logIn(olena));

      vi.setSystemTime(loggedInAt + FIVE_DAYS_MS - 1);
      expect((await showCurrentUser(cookie)).status).toBe(200);

      vi.setSystemTime(loggedInAt + FIVE_DAYS_MS);
      const response = await showCurrentUser(cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
      expect(await Session.countDocuments()).toBe(1);
    });

    it('has a TTL index that removes expired Sessions', async () => {
      expect(await Session.collection.indexes()).toContainEqual(
        expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      );
    });

    it('ends the previous Session when the User logs in again', async () => {
      const firstCookie = getCookie(await logIn(olena));
      const secondCookie = getCookie(await logIn(olena));

      expect((await showCurrentUser(firstCookie)).status).toBe(401);
      expect((await showCurrentUser(secondCookie)).status).toBe(200);
    });

    it("does not end other Users' Sessions", async () => {
      const petroCookie = getCookie(await register(petro, 'Petro'));
      await logIn(olena);

      expect((await showCurrentUser(petroCookie)).status).toBe(200);
    });

    it('leaves exactly one valid Session after simultaneous logins', async () => {
      // Without an existing Session, all the logins compete to insert one.
      await Session.deleteMany();

      const logins = await Promise.all(Array.from({ length: 10 }, () => logIn(olena)));
      const checks = await Promise.all(logins.map((login) => showCurrentUser(getCookie(login))));

      expect(logins.map(({ status }) => status)).toEqual(Array(10).fill(200));
      expect(checks.filter(({ status }) => status === 200)).toHaveLength(1);
      expect(checks.filter(({ status }) => status === 401)).toHaveLength(9);
      expect(await Session.countDocuments()).toBe(1);
    });

    it('rejects a Session that was deleted from the database', async () => {
      const cookie = getCookie(await logIn(olena));
      await Session.deleteMany();

      const response = await showCurrentUser(cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
    });

    it('rejects the Session of a deleted User', async () => {
      const cookie = getCookie(await logIn(olena));
      await User.deleteMany();

      const response = await showCurrentUser(cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
    });
  });

  describe('logging out', () => {
    it('ends the Session, so that the old cookie stops working', async () => {
      const cookie = getCookie(await logIn(olena));

      const logout = await logOut(cookie);
      const response = await showCurrentUser(cookie);

      expect(logout.status).toBe(204);
      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
      expect(await Session.countDocuments()).toBe(0);
    });

    it.each([
      ['enabled', true, ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Secure']],
      ['disabled', false, ['HttpOnly', 'Path=/', 'SameSite=Lax']],
    ])(
      'clears the cookie with matching attributes when Secure is %s',
      async (_description, cookieSecure, expectedAttributes) => {
        const configuredApp = createApp({ logger, inviteCode: INVITE_CODE, cookieSecure });
        const login = await request(configuredApp).post('/auth/login').send(olena);

        const response = await request(configuredApp)
          .post('/auth/logout')
          .set('Cookie', getCookie(login));

        expect(getCookie(response)).toBe('session=');
        expect(getSetCookie(response)).toContain('Expires=Thu, 01 Jan 1970 00:00:00 GMT');
        expect(getCookieAttributes(response)).toEqual(expectedAttributes);
      },
    );

    it('answers 401 without a valid Session', async () => {
      const cookie = getCookie(await logIn(olena));
      await logOut(cookie);

      const withoutCookie = await request(app).post('/auth/logout');
      const withEndedSession = await logOut(cookie);

      expect(withoutCookie.status).toBe(401);
      expect(withoutCookie.body).toEqual(unauthenticatedBody);
      expect(withEndedSession.status).toBe(401);
      expect(withEndedSession.body).toEqual(unauthenticatedBody);
    });

    it('lets the User log in again', async () => {
      await logOut(getCookie(await logIn(olena)));

      const login = await logIn(olena);

      expect(login.status).toBe(200);
      expect((await showCurrentUser(getCookie(login))).status).toBe(200);
    });

    it("does not end other Users' Sessions", async () => {
      const petroCookie = getCookie(await register(petro, 'Petro'));

      await logOut(getCookie(await logIn(olena)));

      expect((await showCurrentUser(petroCookie)).status).toBe(200);
    });
  });

  describe('access', () => {
    it('rejects a request without a cookie', async () => {
      const response = await request(app).get('/auth/me');

      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
    });

    it.each([
      ['an unknown token', `session=${'a'.repeat(43)}`],
      ['an empty token', 'session='],
      // cookie-parser turns values with the j: prefix into objects.
      ['a JSON value', 'session=j:{"$ne":null}'],
    ])('rejects %s', async (_description, cookie) => {
      const response = await showCurrentUser(cookie);

      expect(response.status).toBe(401);
      expect(response.body).toEqual(unauthenticatedBody);
    });

    it.each([
      ['get', '/unknown'],
      ['post', '/health'],
      ['get', '/auth/login'],
      ['post', '/auth/unknown'],
      ['options', '/health'],
      ['options', '/auth/register'],
      ['options', '/auth/login'],
      ['options', '/auth/me'],
    ])('answers %s %s with 401 without a Session and 404 with one', async (method, path) => {
      const cookie = getCookie(await logIn(olena));

      const withoutSession = await request(app)[method](path);
      const withSession = await request(app)[method](path).set('Cookie', cookie);

      expect(withoutSession.status).toBe(401);
      expect(withoutSession.body).toEqual(unauthenticatedBody);
      expect(withSession.status).toBe(404);
      expect(withSession.body).toEqual({
        error: { code: 'NOT_FOUND', message: 'Route not found' },
      });
    });

    it('checks the Session before reading the request body', async () => {
      const response = await request(app).post('/auth/unknown').type('json').send('{"broken"');

      expect(response.status).toBe(401);
    });

    it('leaves the health check and login open to a request with an invalid Session', async () => {
      const cookie = 'session=unknown';

      const health = await request(app).get('/health').set('Cookie', cookie);
      const login = await request(app).post('/auth/login').set('Cookie', cookie).send(olena);

      expect(health.status).toBe(200);
      expect(login.status).toBe(200);
    });
  });
});
