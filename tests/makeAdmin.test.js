import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { User } from '../src/models/userModel.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;
const TEST_TIMEOUT_MS = 30_000;

const INVITE_CODE = 'warehouse-code-1';
const SCRIPT_PATH = fileURLToPath(new URL('../src/scripts/makeAdmin.js', import.meta.url));
// The script reads .env from its working directory. Running it from a directory
// without one keeps the developer's real database out of reach.
const WORKING_DIRECTORY = fileURLToPath(new URL('.', import.meta.url));

const olena = { email: 'olena@example.com', password: 'correct horse' };

describe('the script that makes a User an Admin', { timeout: TEST_TIMEOUT_MS }, () => {
  const logger = createLogger('silent');
  let app;
  let cookie;
  let mongoServer;

  const makeAdmin = (...args) => {
    const env = {
      ...process.env,
      PORT: '3000',
      MONGODB_URI: mongoServer.getUri(),
      INVITE_CODE,
    };

    return new Promise((resolve) => {
      execFile(
        process.execPath,
        [SCRIPT_PATH, ...args],
        { cwd: WORKING_DIRECTORY, env },
        (err, stdout, stderr) => resolve({ exitCode: err ? err.code : 0, stdout, stderr }),
      );
    });
  };

  const getCurrentRole = async () => {
    const response = await request(app).get('/auth/me').set('Cookie', cookie);

    return response.body.role;
  };

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await connectDatabase(mongoServer.getUri(), logger);
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    // A new instance for each test, so that rate limits do not carry over.
    app = createApp({ logger, inviteCode: INVITE_CODE });
    await User.deleteMany();

    const registration = await request(app)
      .post('/auth/register')
      .send({ ...olena, name: 'Olena', inviteCode: INVITE_CODE });
    cookie = registration.headers['set-cookie'][0].split(';')[0];
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  it('makes the User an Admin in their existing Session and in later ones', async () => {
    const { exitCode, stdout } = await makeAdmin('olena@example.com');

    expect(exitCode).toBe(0);
    expect(stdout).toContain('olena@example.com is now an Admin');
    expect(await getCurrentRole()).toBe('admin');

    const login = await request(app).post('/auth/login').send(olena);

    expect(login.body.role).toBe('admin');
  });

  it('normalizes the email the same way as registration', async () => {
    const { exitCode } = await makeAdmin('  Olena@Example.COM ');

    expect(exitCode).toBe(0);
    expect(await getCurrentRole()).toBe('admin');
  });

  it('succeeds when the User is already an Admin', async () => {
    await makeAdmin(olena.email);

    const { exitCode } = await makeAdmin(olena.email);

    expect(exitCode).toBe(0);
    expect(await getCurrentRole()).toBe('admin');
  });

  it.each([
    ['is missing', [], '"email" is required'],
    ['is empty', [''], '"email" is not allowed to be empty'],
    ['is malformed', ['olena'], '"email" must be a valid email'],
    ['belongs to no User', ['petro@example.com'], 'No User has the email petro@example.com'],
  ])('fails and changes nobody when the email %s', async (_description, args, message) => {
    const { exitCode, stdout, stderr } = await makeAdmin(...args);

    expect(exitCode).toBe(1);
    expect(stdout).toBe('');
    expect(stderr.trim()).toBe(`Failed to make the User an Admin: ${message}`);
    expect(await getCurrentRole()).toBe('user');
  });
});
