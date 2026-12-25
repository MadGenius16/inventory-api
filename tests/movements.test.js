import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { createLogger } from '../src/config/logger.js';
import { Product } from '../src/models/productModel.js';
import { User } from '../src/models/userModel.js';

// The first run may have to download the MongoDB binary.
const SETUP_TIMEOUT_MS = 300_000;

const INVITE_CODE = 'warehouse-code-1';
const UNKNOWN_ID = '0123456789abcdef01234567';

const insufficientStockBody = {
  error: { code: 'INSUFFICIENT_STOCK', message: 'Stock Level is too low' },
};

describe('Movements', () => {
  const logger = createLogger('silent');
  let admin;
  let app;
  let mongoServer;
  let product;
  let user;

  const register = async (email, name) => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email, name, password: 'correct horse', inviteCode: INVITE_CODE });

    return { id: response.body.id, cookie: response.headers['set-cookie'][0].split(';')[0] };
  };

  const createProduct = async (fields) => {
    const response = await request(app)
      .post('/products')
      .set('Cookie', admin.cookie)
      .send({ name: 'Борошно', sku: 'FL-01', unit: 'kg', ...fields });

    return response.body;
  };

  const recordMovement = (body, { id = product.id, cookie = user.cookie } = {}) => {
    return request(app).post(`/products/${id}/movements`).set('Cookie', cookie).send(body);
  };

  const receive = (quantity) => recordMovement({ type: 'receipt', quantity });

  const withdraw = (quantity) => recordMovement({ type: 'withdrawal', quantity });

  const getStockLevel = async (id = product.id) => {
    const response = await request(app).get('/products').set('Cookie', user.cookie);

    return response.body.find((listed) => listed.id === id).stockLevel;
  };

  beforeAll(async () => {
    // Transactions need a replica set.
    mongoServer = await MongoMemoryReplSet.create();
    await connectDatabase(mongoServer.getUri(), logger);

    app = createApp({ logger, inviteCode: INVITE_CODE });
    user = await register('olena@example.com', 'Olena');
    admin = await register('admin@example.com', 'Petro');
    await User.updateOne({ email: 'admin@example.com' }, { role: 'admin' });
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await Product.deleteMany();
    product = await createProduct();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  describe('recording a Receipt', () => {
    it('returns the Movement and increases the Stock Level', async () => {
      const startedAt = Date.now();
      const response = await recordMovement({
        type: 'receipt',
        quantity: 1.5,
        comment: ' Delivered on Friday ',
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        type: 'receipt',
        quantity: 1.5,
        comment: 'Delivered on Friday',
        author: { id: user.id, name: 'Olena' },
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
        corrections: [],
      });
      expect(Date.parse(response.body.createdAt)).toBeGreaterThanOrEqual(startedAt);
      expect(Date.parse(response.body.createdAt)).toBeLessThanOrEqual(Date.now());
      expect(await getStockLevel()).toBe(1.5);
    });
  });

  describe('recording a Withdrawal', () => {
    it('returns the Movement and decreases the Stock Level', async () => {
      await receive(10);

      const response = await withdraw(2.5);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ type: 'withdrawal', quantity: 2.5 });
      expect(await getStockLevel()).toBe(7.5);
    });

    it('allows withdrawing the whole Stock Level', async () => {
      await receive(10);

      const response = await withdraw(10);

      expect(response.status).toBe(201);
      expect(await getStockLevel()).toBe(0);
    });

    it('answers 409 to slightly more than the Stock Level and leaves it unchanged', async () => {
      await receive(10);

      const response = await withdraw(10.001);

      expect(response.status).toBe(409);
      expect(response.body).toEqual(insufficientStockBody);
      expect(await getStockLevel()).toBe(10);
    });

    it('allows only one of two simultaneous Withdrawals that exceed the Stock Level together', async () => {
      await receive(10);

      const responses = await Promise.all([withdraw(8), withdraw(8)]);
      const rejected = responses.find(({ status }) => status !== 201);

      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(rejected.body).toEqual(insufficientStockBody);
      expect(await getStockLevel()).toBe(2);
    });

    it('records all simultaneous Withdrawals that the Stock Level covers', async () => {
      await receive(10);

      const responses = await Promise.all([1, 1, 1, 1, 1].map(withdraw));

      expect(responses.map(({ status }) => status)).toEqual([201, 201, 201, 201, 201]);
      expect(await getStockLevel()).toBe(5);
    });
  });

  describe('quantity', () => {
    it('adds up fractional quantities exactly', async () => {
      await receive(0.1);
      await receive(0.2);

      expect(await getStockLevel()).toBe(0.3);
    });

    it.each([0.001, 1.005, 999_999.999, 1_000_000])('accepts and keeps %s', async (quantity) => {
      const response = await receive(quantity);

      expect(response.status).toBe(201);
      expect(response.body.quantity).toBe(quantity);
      expect(await getStockLevel()).toBe(quantity);
    });

    it('accepts whole pieces', async () => {
      const { id } = await createProduct({ sku: 'BX-01', unit: 'piece' });

      const response = await recordMovement({ type: 'receipt', quantity: 3 }, { id });

      expect(response.status).toBe(201);
      expect(await getStockLevel(id)).toBe(3);
    });

    it('rejects fractional pieces', async () => {
      const { id } = await createProduct({ sku: 'BX-01', unit: 'piece' });

      const response = await recordMovement({ type: 'receipt', quantity: 1.5 }, { id });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: quantity' },
      });
      expect(await getStockLevel(id)).toBe(0);
    });

    it.each([
      ['a missing quantity', undefined],
      ['zero', 0],
      ['a negative quantity', -1],
      ['four decimal places', 1.0001],
      ['a tiny quantity', 1e-7],
      ['slightly more than 1,000,000', 1_000_000.001],
      ['a quantity sent as a string', '5'],
    ])('rejects %s', async (_description, quantity) => {
      const response = await receive(quantity);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: quantity' },
      });
      expect(await getStockLevel()).toBe(0);
    });
  });

  describe('type', () => {
    it.each([
      ['a missing type', undefined],
      ['an unknown type', 'correction'],
    ])('rejects %s', async (_description, type) => {
      const response = await recordMovement({ type, quantity: 1 });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: type' },
      });
    });
  });

  describe('comment', () => {
    it.each([
      ['an absent comment', undefined],
      ['an empty comment', ''],
      ['a blank comment', '   '],
    ])('returns null for %s', async (_description, comment) => {
      const response = await recordMovement({ type: 'receipt', quantity: 1, comment });

      expect(response.status).toBe(201);
      expect(response.body.comment).toBeNull();
    });

    it.each([
      ['500 characters', 'я'.repeat(500)],
      ['500 emoji', '🔑'.repeat(500)],
      ['several lines', 'first\nsecond'],
    ])('accepts %s', async (_description, comment) => {
      const response = await recordMovement({ type: 'receipt', quantity: 1, comment });

      expect(response.status).toBe(201);
      expect(response.body.comment).toBe(comment);
    });

    it.each([
      ['501 characters', 'a'.repeat(501)],
      ['a comment that is not a string', 5],
    ])('rejects %s', async (_description, comment) => {
      const response = await recordMovement({ type: 'receipt', quantity: 1, comment });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: comment' },
      });
    });
  });

  describe('author and time', () => {
    it('ignores those sent by the client', async () => {
      const response = await recordMovement({
        type: 'receipt',
        quantity: 1,
        author: { id: admin.id, name: 'Petro' },
        createdAt: '2020-01-01T00:00:00.000Z',
      });

      expect(response.status).toBe(201);
      expect(response.body.author).toEqual({ id: user.id, name: 'Olena' });
      expect(Date.now() - Date.parse(response.body.createdAt)).toBeLessThan(60_000);
    });

    it('lets an Admin record a Movement', async () => {
      const response = await recordMovement(
        { type: 'receipt', quantity: 1 },
        { cookie: admin.cookie },
      );

      expect(response.status).toBe(201);
      expect(response.body.author).toEqual({ id: admin.id, name: 'Petro' });
    });
  });

  describe('access', () => {
    it('answers 401 without a Session', async () => {
      const response = await request(app)
        .post(`/products/${product.id}/movements`)
        .send({ type: 'receipt', quantity: 1 });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
      expect(await getStockLevel()).toBe(0);
    });

    it.each([
      ['an unknown id', UNKNOWN_ID],
      ['a malformed id', 'flour'],
      // Mongoose would cast any 12 characters to an ObjectId.
      ['a malformed id of 12 characters', 'flour-flour1'],
    ])('answers 404 to %s', async (_description, id) => {
      const response = await recordMovement({ type: 'receipt', quantity: 1 }, { id });

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' },
      });
    });
  });
});
