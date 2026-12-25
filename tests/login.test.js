import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { User } from '../src/models/userModel.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;

const INVITE_CODE = 'warehouse-code-1';

const credentials = { email: 'olena@example.com', password: 'correct horse' };

describe('POST /auth/login', () => {
  let app;
  let mongoServer;
  let registeredUser;

  const logIn = (overrides) => {
    return request(app)
      .post('/auth/login')
      .send({ ...credentials, ...overrides });
  };

  const measureFastestLogin = async (overrides) => {
    const durations = [];

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const startedAt = performance.now();
      await logIn(overrides);
      durations.push(performance.now() - startedAt);
    }

    return Math.min(...durations);
  };

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), createLogger('silent'));
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    // A new instance for each test, so that rate limits do not carry over.
    app = createApp({ logger: createLogger('silent'), inviteCode: INVITE_CODE });
    await User.deleteMany();

    const response = await request(app)
      .post('/auth/register')
      .send({ ...credentials, name: 'Olena', inviteCode: INVITE_CODE });
    registeredUser = response.body;
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  it('answers correct credentials with exactly the id, email, name and role of the User', async () => {
    const response = await logIn();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: registeredUser.id,
      email: 'olena@example.com',
      name: 'Olena',
      role: 'user',
    });
  });

  it('ignores the letter case of the email and the spaces around it', async () => {
    const response = await logIn({ email: '  Olena@Example.COM ' });

    expect(response.status).toBe(200);
  });

  it('answers an unknown email and a wrong password identically', async () => {
    const wrongPassword = await logIn({ password: 'wrong horse' });
    const unknownEmail = await logIn({ email: 'petro@example.com' });

    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
    });
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('spends as much time on an unknown email as on a wrong password', async () => {
    const wrongPassword = await measureFastestLogin({ password: 'wrong horse' });
    const unknownEmail = await measureFastestLogin({ email: 'petro@example.com' });

    // Without the hashing, an unknown email is answered several times faster.
    expect(unknownEmail).toBeGreaterThan(wrongPassword / 2);
  });

  it('does not trim the password', async () => {
    const response = await logIn({ password: ' correct horse ' });

    expect(response.status).toBe(401);
  });

  it.each(['short', 'a'.repeat(65)])(
    'does not apply the password length rule to "%s"',
    async (password) => {
      const response = await logIn({ password });

      expect(response.status).toBe(401);
    },
  );

  it.each([
    ['missing', {}, 'email, password'],
    ['empty', { email: '', password: '' }, 'email, password'],
    ['malformed', { email: 'not-an-email', password: 12345 }, 'email, password'],
    ['objects', { email: { $ne: null }, password: { $ne: null } }, 'email, password'],
    ['partly missing', { email: 'olena@example.com' }, 'password'],
  ])('answers 400 when the fields are %s', async (_description, body, invalidFields) => {
    const response = await request(app).post('/auth/login').send(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: `Invalid fields: ${invalidFields}` },
    });
  });
});
