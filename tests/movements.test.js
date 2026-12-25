import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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

  const getHistory = (query = {}, { id = product.id, cookie = user.cookie } = {}) => {
    return request(app).get(`/products/${id}/movements`).set('Cookie', cookie).query(query);
  };

  const correct = (movementId, body, { productId = product.id, cookie = admin.cookie } = {}) => {
    return request(app)
      .patch(`/products/${productId}/movements/${movementId}`)
      .set('Cookie', cookie)
      .send(body);
  };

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

  afterEach(() => {
    vi.useRealTimers();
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

  describe('history', () => {
    it('returns only the Movements of the Product, from newest to oldest', async () => {
      const other = await createProduct({ sku: 'SG-01' });
      const receipt = await recordMovement({ type: 'receipt', quantity: 10, comment: 'Delivery' });
      await recordMovement({ type: 'receipt', quantity: 7 }, { id: other.id });
      const withdrawal = await recordMovement(
        { type: 'withdrawal', quantity: 2.5 },
        { cookie: admin.cookie },
      );

      const response = await getHistory();

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        movements: [
          {
            id: withdrawal.body.id,
            type: 'withdrawal',
            quantity: 2.5,
            comment: null,
            author: { id: admin.id, name: 'Petro' },
            createdAt: withdrawal.body.createdAt,
            corrections: [],
          },
          {
            id: receipt.body.id,
            type: 'receipt',
            quantity: 10,
            comment: 'Delivery',
            author: { id: user.id, name: 'Olena' },
            createdAt: receipt.body.createdAt,
            corrections: [],
          },
        ],
        page: 1,
        pageSize: 50,
        total: 2,
      });
    });

    it('splits Movements recorded at the same time into pages without repeats or gaps', async () => {
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });

      const recordedIds = [];

      for (let count = 0; count < 51; count += 1) {
        const { body } = await receive(1);
        recordedIds.push(body.id);
      }

      const newestFirst = recordedIds.toReversed();
      const first = await getHistory();
      const second = await getHistory({ page: 2 });
      const third = await getHistory({ page: 3 });

      expect(first.body).toMatchObject({ page: 1, pageSize: 50, total: 51 });
      expect(first.body.movements.map(({ id }) => id)).toEqual(newestFirst.slice(0, 50));
      expect(second.body).toMatchObject({ page: 2, pageSize: 50, total: 51 });
      expect(second.body.movements.map(({ id }) => id)).toEqual(newestFirst.slice(50));
      expect(third.status).toBe(200);
      expect(third.body).toEqual({ movements: [], page: 3, pageSize: 50, total: 51 });
    });

    it('is empty for a Product without Movements', async () => {
      const response = await getHistory();

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ movements: [], page: 1, pageSize: 50, total: 0 });
    });

    it('does not contain a rejected Withdrawal', async () => {
      const receipt = await receive(1);
      await withdraw(2);

      const response = await getHistory();

      expect(response.body.total).toBe(1);
      expect(response.body.movements).toEqual([receipt.body]);
    });

    it('keeps showing the author after that User is deleted', async () => {
      const author = await register('taras@example.com', 'Taras');
      await recordMovement({ type: 'receipt', quantity: 1 }, { cookie: author.cookie });
      await User.deleteOne({ email: 'taras@example.com' });

      const response = await getHistory();

      expect(response.body.movements[0].author).toEqual({ id: author.id, name: 'Taras' });
    });

    it('accepts the largest safe page number', async () => {
      const response = await getHistory({ page: Number.MAX_SAFE_INTEGER });

      expect(response.status).toBe(200);
      expect(response.body.movements).toEqual([]);
    });

    it.each([
      ['zero', '0'],
      ['a negative number', '-1'],
      ['a fraction', '1.5'],
      ['text', 'first'],
      ['an empty value', ''],
      ['a number too large to be exact', '9007199254740993'],
      ['several values', ['1', '2']],
    ])('rejects a page that is %s', async (_description, page) => {
      const response = await getHistory({ page });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid query parameters: page' },
      });
    });
  });

  describe('correcting', () => {
    it('returns the Movement with its new quantity and the trace of the previous one', async () => {
      const startedAt = Date.now();
      const { body: receipt } = await recordMovement({
        type: 'receipt',
        quantity: 10,
        comment: 'Delivery',
      });

      const response = await correct(receipt.id, { quantity: 7.5 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: receipt.id,
        type: 'receipt',
        quantity: 7.5,
        comment: 'Delivery',
        author: { id: user.id, name: 'Olena' },
        createdAt: receipt.createdAt,
        corrections: [
          {
            previousQuantity: 10,
            correctedBy: { id: admin.id, name: 'Petro' },
            correctedAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
          },
        ],
      });

      const correctedAt = Date.parse(response.body.corrections[0].correctedAt);

      expect(correctedAt).toBeGreaterThanOrEqual(startedAt);
      expect(correctedAt).toBeLessThanOrEqual(Date.now());
      expect((await getHistory()).body.movements).toEqual([response.body]);
    });

    // The Stock Level is 20 - 5 = 15 before the Correction.
    it.each([
      ['a Receipt up', 'receipt', 20.5, 15.5],
      ['a Receipt down', 'receipt', 12, 7],
      ['a Withdrawal up', 'withdrawal', 8, 12],
      ['a Withdrawal down', 'withdrawal', 1.5, 18.5],
      ['a Withdrawal to zero', 'withdrawal', 0, 20],
    ])('changes the Stock Level by the difference: %s', async (_case, type, quantity, expected) => {
      const { body: receipt } = await receive(20);
      const { body: withdrawal } = await withdraw(5);
      const corrected = type === 'receipt' ? receipt : withdrawal;

      const response = await correct(corrected.id, { quantity });

      expect(response.status).toBe(200);
      expect(response.body.quantity).toBe(quantity);
      expect(await getStockLevel()).toBe(expected);
    });

    it('lists repeated Corrections from oldest to newest', async () => {
      const { body: receipt } = await receive(10);

      await correct(receipt.id, { quantity: 0.1 });
      await correct(receipt.id, { quantity: 0.3 });
      const response = await correct(receipt.id, { quantity: 4 });

      expect(response.body.quantity).toBe(4);
      expect(response.body.corrections.map(({ previousQuantity }) => previousQuantity)).toEqual([
        10, 0.1, 0.3,
      ]);
      expect((await getHistory()).body.movements).toEqual([response.body]);
      expect(await getStockLevel()).toBe(4);
    });

    it('keeps showing the Admin after that User is deleted', async () => {
      const { body: receipt } = await receive(10);
      const formerAdmin = await register('ivan@example.com', 'Ivan');
      await User.updateOne({ email: 'ivan@example.com' }, { role: 'admin' });
      await correct(receipt.id, { quantity: 5 }, { cookie: formerAdmin.cookie });
      await User.deleteOne({ email: 'ivan@example.com' });

      const { body: history } = await getHistory();

      expect(history.movements[0].corrections).toEqual([
        {
          previousQuantity: 10,
          correctedBy: { id: formerAdmin.id, name: 'Ivan' },
          correctedAt: expect.any(String),
        },
      ]);
    });

    it('cancels the effect of a Movement corrected to zero but keeps the Movement', async () => {
      const { body: receipt } = await receive(10);

      const response = await correct(receipt.id, { quantity: 0 });

      expect(response.status).toBe(200);
      expect(response.body.quantity).toBe(0);
      expect(await getStockLevel()).toBe(0);
      expect((await getHistory()).body.movements).toEqual([response.body]);

      const deletion = await request(app)
        .delete(`/products/${product.id}`)
        .set('Cookie', admin.cookie);

      expect(deletion.status).toBe(409);
      expect(deletion.body.error.code).toBe('PRODUCT_HAS_MOVEMENTS');
    });

    it.each([
      ['a Receipt', 'receipt', 4.999],
      ['a Withdrawal', 'withdrawal', 10.001],
    ])(
      'answers 409 and changes nothing when %s would make the Stock Level negative',
      async (_description, type, quantity) => {
        const { body: receipt } = await receive(10);
        const { body: withdrawal } = await withdraw(5);
        const corrected = type === 'receipt' ? receipt : withdrawal;

        const response = await correct(corrected.id, { quantity });

        expect(response.status).toBe(409);
        expect(response.body).toEqual(insufficientStockBody);
        expect(await getStockLevel()).toBe(5);
        expect((await getHistory()).body.movements).toEqual([withdrawal, receipt]);
      },
    );

    it('allows a Correction that leaves a Stock Level of zero', async () => {
      const { body: receipt } = await receive(10);
      await withdraw(5);

      const response = await correct(receipt.id, { quantity: 5 });

      expect(response.status).toBe(200);
      expect(await getStockLevel()).toBe(0);
    });

    it('records nothing when the quantity stays the same', async () => {
      const { body: receipt } = await receive(1.5);

      const response = await correct(receipt.id, { quantity: 1.5 });

      expect(response.status).toBe(200);
      expect(response.body).toEqual(receipt);
      expect((await getHistory()).body.movements).toEqual([receipt]);
      expect(await getStockLevel()).toBe(1.5);
    });

    it('applies simultaneous Corrections one after another', async () => {
      const { body: receipt } = await receive(10);

      const responses = await Promise.all(
        [1, 2, 3, 4, 5].map((quantity) => correct(receipt.id, { quantity })),
      );
      const { body: history } = await getHistory();
      const [{ quantity: finalQuantity, corrections }] = history.movements;
      const previousQuantities = corrections.map(({ previousQuantity }) => previousQuantity);

      expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200]);
      expect(previousQuantities[0]).toBe(10);
      expect([...previousQuantities, finalQuantity].sort((a, b) => a - b)).toEqual([
        1, 2, 3, 4, 5, 10,
      ]);
      expect(await getStockLevel()).toBe(finalQuantity);
    });

    it('changes only the quantity, even when other fields are sent', async () => {
      const other = await createProduct({ sku: 'SG-01' });
      const { body: receipt } = await recordMovement({
        type: 'receipt',
        quantity: 10,
        comment: 'Delivery',
      });

      const response = await correct(receipt.id, {
        quantity: 4,
        productId: other.id,
        type: 'withdrawal',
        author: { id: admin.id, name: 'Petro' },
        createdAt: '2020-01-01T00:00:00.000Z',
        comment: 'Forged',
        corrections: [],
      });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        ...receipt,
        quantity: 4,
        corrections: [expect.objectContaining({ previousQuantity: 10 })],
      });
      expect((await getHistory()).body.movements).toEqual([response.body]);
      expect((await getHistory({}, { id: other.id })).body.total).toBe(0);
    });

    it.each([0.001, 1.005, 1_000_000])('accepts and keeps %s', async (quantity) => {
      const { body: receipt } = await receive(10);

      const response = await correct(receipt.id, { quantity });

      expect(response.status).toBe(200);
      expect(response.body.quantity).toBe(quantity);
      expect(await getStockLevel()).toBe(quantity);
    });

    it.each([
      ['a missing quantity', undefined],
      ['a negative quantity', -1],
      ['four decimal places', 1.0001],
      ['a tiny quantity', 1e-7],
      ['slightly more than 1,000,000', 1_000_000.001],
      ['a quantity sent as a string', '5'],
    ])('rejects %s', async (_description, quantity) => {
      const { body: receipt } = await receive(10);

      const response = await correct(receipt.id, { quantity });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: quantity' },
      });
      expect(await getStockLevel()).toBe(10);
    });

    it('rejects fractional pieces', async () => {
      const { id } = await createProduct({ sku: 'BX-01', unit: 'piece' });
      const { body: receipt } = await recordMovement({ type: 'receipt', quantity: 3 }, { id });

      const response = await correct(receipt.id, { quantity: 1.5 }, { productId: id });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: quantity' },
      });
      expect(await getStockLevel(id)).toBe(3);
    });

    it('answers 403 to a User who is not an Admin, before anything else', async () => {
      const { body: receipt } = await receive(10);
      const responses = [
        await correct(receipt.id, { quantity: 5 }, { cookie: user.cookie }),
        await correct('receipt', {}, { productId: UNKNOWN_ID, cookie: user.cookie }),
      ];

      for (const response of responses) {
        expect(response.status).toBe(403);
        expect(response.body.error.code).toBe('FORBIDDEN');
      }
      expect((await getHistory()).body.movements).toEqual([receipt]);
    });

    it('answers 401 without a Session', async () => {
      const { body: receipt } = await receive(10);

      const response = await request(app)
        .patch(`/products/${product.id}/movements/${receipt.id}`)
        .send({ quantity: 5 });

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
      expect(await getStockLevel()).toBe(10);
    });

    it.each([
      ['an unknown id', UNKNOWN_ID],
      ['a malformed id', 'flour'],
      // Mongoose would cast any 12 characters to an ObjectId.
      ['a malformed id of 12 characters', 'flour-flour1'],
    ])('answers 404 to %s of a Product or Movement', async (_description, id) => {
      const { body: receipt } = await receive(10);

      const unknownProduct = await correct(receipt.id, { quantity: 5 }, { productId: id });
      const unknownMovement = await correct(id, { quantity: 5 });

      expect(unknownProduct.status).toBe(404);
      expect(unknownProduct.body).toEqual({
        error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' },
      });
      expect(unknownMovement.status).toBe(404);
      expect(unknownMovement.body).toEqual({
        error: { code: 'MOVEMENT_NOT_FOUND', message: 'Movement not found' },
      });
    });

    it('answers 404 to a Movement of another Product and changes neither Product', async () => {
      const other = await createProduct({ sku: 'SG-01' });
      const { body: receipt } = await receive(10);

      const response = await correct(receipt.id, { quantity: 5 }, { productId: other.id });

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('MOVEMENT_NOT_FOUND');
      expect(await getStockLevel()).toBe(10);
      expect(await getStockLevel(other.id)).toBe(0);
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

    it('answers 401 to reading the history without a Session', async () => {
      const response = await request(app).get(`/products/${product.id}/movements`);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it.each([
      ['an unknown id', UNKNOWN_ID],
      ['a malformed id', 'flour'],
      // Mongoose would cast any 12 characters to an ObjectId.
      ['a malformed id of 12 characters', 'flour-flour1'],
    ])('answers 404 to %s', async (_description, id) => {
      const responses = [
        await recordMovement({ type: 'receipt', quantity: 1 }, { id }),
        await getHistory({}, { id }),
      ];

      for (const response of responses) {
        expect(response.status).toBe(404);
        expect(response.body).toEqual({
          error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' },
        });
      }
    });
  });
});
