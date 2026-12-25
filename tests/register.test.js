import { argon2Sync } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { User } from '../src/models/userModel.js';
import { createCapturingLogger } from './helpers/capturingLogger.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;

const INVITE_CODE = 'warehouse-code-1';

const validBody = {
  email: 'olena@example.com',
  name: 'Olena',
  password: 'correct horse',
  inviteCode: INVITE_CODE,
};

describe('POST /auth/register', () => {
  const { lines, logger } = createCapturingLogger();
  let app;
  let mongoServer;

  const register = (overrides) => {
    return request(app)
      .post('/auth/register')
      .send({ ...validBody, ...overrides });
  };

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), createLogger('silent'));
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    // A new instance for each test, so that rate limits do not carry over.
    app = createApp({ logger, inviteCode: INVITE_CODE });
    lines.length = 0;
    await User.deleteMany();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  it('registers a User and answers with exactly their id, email, name and role', async () => {
    const response = await register();

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      email: 'olena@example.com',
      name: 'Olena',
      role: 'user',
    });
  });

  it('ignores a role sent by the client', async () => {
    const response = await register({ role: 'admin' });

    expect(response.status).toBe(201);
    expect(response.body.role).toBe('user');
  });

  it('trims and lowercases the email and trims the name', async () => {
    const response = await register({ email: '  Olena@Example.COM ', name: '  Olena K ' });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ email: 'olena@example.com', name: 'Olena K' });
  });

  it.each([8, 64])(
    'accepts a password of %i characters without composition rules',
    async (length) => {
      const response = await register({ password: 'a'.repeat(length) });

      expect(response.status).toBe(201);
    },
  );

  it.each([7, 65])('rejects a password of %i characters', async (length) => {
    const response = await register({ password: 'a'.repeat(length) });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: password' },
    });
  });

  it('counts an emoji in a password as one character', async () => {
    const tooShort = await register({ password: '🔑'.repeat(7) });
    const longest = await register({ password: '🔑'.repeat(64) });

    expect(tooShort.status).toBe(400);
    expect(longest.status).toBe(201);
  });

  it('counts the spaces around a password towards its length', async () => {
    const accepted = await register({ password: ' 123456 ' });
    const rejected = await register({
      email: 'petro@example.com',
      password: ` ${'a'.repeat(63)} `,
    });

    expect(accepted.status).toBe(201);
    expect(rejected.status).toBe(400);
  });

  it('names every invalid field without repeating the submitted values', async () => {
    const response = await register({
      email: 'not-an-email',
      name: '   ',
      password: 'short',
      inviteCode: 12345,
    });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid fields: email, name, password, inviteCode',
      },
    });
  });

  it('answers 400 when the request has no body', async () => {
    const response = await request(app).post('/auth/register');

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid fields: email, name, password, inviteCode',
    });
  });

  it('answers 400 when the body is not an object', async () => {
    const response = await request(app).post('/auth/register').send([]);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'VALIDATION_ERROR', message: 'Request body must be a JSON object' },
    });
  });

  it('answers 400 to malformed JSON', async () => {
    const response = await request(app)
      .post('/auth/register')
      .type('json')
      .send('{"password":"correct horse"');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'MALFORMED_JSON', message: 'Request body is not valid JSON' },
    });
  });

  it('answers a body that is too large with a client error', async () => {
    const response = await register({ name: 'a'.repeat(200_000) });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      error: { code: 'BAD_REQUEST', message: 'Request could not be processed' },
    });
  });

  it('hides the internal details of a body that cannot be decompressed', async () => {
    const response = await request(app)
      .post('/auth/register')
      .type('json')
      .set('Content-Encoding', 'gzip')
      .send('{"not":"gzip"}');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'BAD_REQUEST', message: 'Request could not be processed' },
    });
  });

  it.each(['warehouse-code-2', 'short', `${INVITE_CODE} `])(
    'rejects the wrong Invite Code "%s"',
    async (inviteCode) => {
      const response = await register({ inviteCode });

      expect(response.status).toBe(403);
      expect(response.body).toEqual({
        error: { code: 'INVALID_INVITE_CODE', message: 'Invite Code is not valid' },
      });
      expect((await register()).status).toBe(201);
    },
  );

  it('checks the fields before the Invite Code', async () => {
    const response = await register({ name: '', inviteCode: 'warehouse-code-2' });

    expect(response.status).toBe(400);
  });

  it('does not reveal a taken email to someone without the Invite Code', async () => {
    await register();

    const response = await register({ inviteCode: 'warehouse-code-2' });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('INVALID_INVITE_CODE');
  });

  it('answers 409 to a taken email regardless of letter case', async () => {
    await register();

    const response = await register({ email: 'OLENA@example.com' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'EMAIL_TAKEN', message: 'Email is already registered' },
    });
  });

  it('creates one User when two registrations with one email arrive together', async () => {
    const responses = await Promise.all([register(), register()]);

    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await User.countDocuments()).toBe(1);
  });

  it('stores the unaltered password only as a salted Argon2id hash', async () => {
    const password = ' Correct Horse ';
    await register({ password });
    await register({ email: 'petro@example.com', password });

    const [first, second] = await User.find().lean();
    const [, algorithm, version, parameters, salt, hash] = first.passwordHash.split('$');
    const expectedHash = argon2Sync('argon2id', {
      message: password,
      nonce: Buffer.from(salt, 'base64'),
      parallelism: 1,
      tagLength: 32,
      memory: 19456,
      passes: 2,
    });

    expect([algorithm, version, parameters]).toEqual(['argon2id', 'v=19', 'm=19456,t=2,p=1']);
    expect(Buffer.from(hash, 'base64')).toEqual(expectedHash);
    expect(second.passwordHash.split('$')[4]).not.toBe(salt);
    expect(JSON.stringify([first, second])).not.toContain(password);
  });

  it('logs neither the password nor the Invite Code', async () => {
    await register();
    await register();
    await register({ inviteCode: 'wrong-secret-code' });
    await register({ email: 'not-an-email' });
    await request(app)
      .post('/auth/register')
      .type('json')
      .send(`{"password":"correct horse","inviteCode":"${INVITE_CODE}"`);

    expect(lines.map((line) => JSON.parse(line).res.statusCode)).toEqual([201, 409, 403, 400, 400]);
    expect(lines.join('')).not.toContain('correct horse');
    expect(lines.join('')).not.toContain(INVITE_CODE);
    expect(lines.join('')).not.toContain('wrong-secret-code');
  });
});
