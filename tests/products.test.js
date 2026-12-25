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

const flour = { name: 'Борошно', sku: 'FL-01', unit: 'kg' };

const forbiddenBody = {
  error: { code: 'FORBIDDEN', message: 'This action requires an Admin' },
};

const productNotFoundBody = {
  error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' },
};

describe('Products', () => {
  const logger = createLogger('silent');
  let adminCookie;
  let app;
  let mongoServer;
  let userCookie;

  const register = async (email) => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email, name: 'Olena', password: 'correct horse', inviteCode: INVITE_CODE });

    return response.headers['set-cookie'][0].split(';')[0];
  };

  const createProduct = (overrides, cookie = adminCookie) => {
    return request(app)
      .post('/products')
      .set('Cookie', cookie)
      .send({ ...flour, ...overrides });
  };

  beforeAll(async () => {
    // Transactions need a replica set.
    mongoServer = await MongoMemoryReplSet.create();
    await connectDatabase(mongoServer.getUri(), logger);

    app = createApp({ logger, inviteCode: INVITE_CODE });
    userCookie = await register('olena@example.com');
    adminCookie = await register('admin@example.com');
    await User.updateOne({ email: 'admin@example.com' }, { role: 'admin' });
  }, SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    await Product.deleteMany();
  });

  afterAll(async () => {
    await disconnectDatabase();
    await mongoServer?.stop();
  });

  describe('access', () => {
    it.each([
      ['get', '/products'],
      ['post', '/products'],
      ['patch', `/products/${UNKNOWN_ID}`],
      ['delete', `/products/${UNKNOWN_ID}`],
    ])('answers 401 to %s %s without a Session', async (method, path) => {
      const response = await request(app)[method](path);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });
  });

  describe('creating', () => {
    it('creates a Product with a Stock Level of zero', async () => {
      const response = await createProduct();

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        name: 'Борошно',
        sku: 'FL-01',
        unit: 'kg',
        stockLevel: 0,
      });
    });

    it('ignores a Stock Level sent by the client', async () => {
      const response = await createProduct({ stockLevel: 5 });

      expect(response.status).toBe(201);
      expect(response.body.stockLevel).toBe(0);
    });

    it('answers 403 to a User who is not an Admin, before reading the body', async () => {
      const valid = await createProduct({}, userCookie);
      const invalid = await createProduct({ name: '' }, userCookie);
      const malformed = await request(app)
        .post('/products')
        .set('Cookie', userCookie)
        .type('json')
        .send('{"broken"');

      for (const response of [valid, invalid, malformed]) {
        expect(response.status).toBe(403);
        expect(response.body).toEqual(forbiddenBody);
      }
    });

    it('trims the name and SKU and returns the SKU in upper case', async () => {
      const response = await createProduct({ name: '  Борошно ', sku: ' ab-c_1./z ' });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ name: 'Борошно', sku: 'AB-C_1./Z' });
    });

    it.each([
      ['a name of 1 character', { name: 'a' }],
      ['a name of 200 characters', { name: 'я'.repeat(200) }],
      ['a name of 200 emoji', { name: '🔑'.repeat(200) }],
      ['a SKU of 1 character', { sku: '7' }],
      ['a SKU of 50 characters', { sku: 'A'.repeat(50) }],
      ...['piece', 'kg', 'g', 'l', 'ml', 'm'].map((unit) => [`the unit ${unit}`, { unit }]),
    ])('accepts %s', async (_description, fields) => {
      const response = await createProduct(fields);

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject(fields);
    });

    it.each([
      ['a missing name', { name: undefined }],
      ['a blank name', { name: '   ' }],
      ['a name of 201 characters', { name: 'a'.repeat(201) }],
      ['a name that is not a string', { name: 5 }],
      ['a missing SKU', { sku: undefined }],
      ['a blank SKU', { sku: '   ' }],
      ['a SKU of 51 characters', { sku: 'A'.repeat(51) }],
      ['a SKU with a space', { sku: 'FL 01' }],
      ['a SKU with a Cyrillic letter', { sku: 'А-01' }],
      // Its upper case is the Latin letters SS.
      ['a SKU with ß', { sku: 'ß-01' }],
      ['a missing unit', { unit: undefined }],
      ['an unknown unit', { unit: 'box' }],
      ['a unit in upper case', { unit: 'KG' }],
    ])('rejects %s', async (_description, fields) => {
      const response = await createProduct(fields);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: `Invalid fields: ${Object.keys(fields)[0]}` },
      });
    });

    it('answers 409 to a taken SKU regardless of letter case', async () => {
      await createProduct({ sku: 'FL-01' });

      const response = await createProduct({ name: 'Цукор', sku: 'fl-01' });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: { code: 'SKU_TAKEN', message: 'SKU is already taken' },
      });
    });

    it('creates one Product when several requests with one SKU arrive together', async () => {
      const skus = ['fl-01', 'FL-01', 'Fl-01', 'fL-01', 'FL-01'];
      const responses = await Promise.all(skus.map((sku) => createProduct({ sku })));

      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409, 409, 409, 409]);
    });

    it('allows Products with the same name', async () => {
      await createProduct({ sku: 'FL-01' });

      const response = await createProduct({ sku: 'FL-02' });

      expect(response.status).toBe(201);
    });
  });

  describe('listing', () => {
    const listProducts = (cookie = userCookie) => {
      return request(app).get('/products').set('Cookie', cookie);
    };

    const createProducts = async (names) => {
      for (const [index, name] of names.entries()) {
        await createProduct({ name, sku: `SKU-${index}` });
      }
    };

    const listNames = async () => (await listProducts()).body.map(({ name }) => name);

    it('returns an empty array when there are no Products', async () => {
      const response = await listProducts();

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    it('shows Products with a Stock Level of zero to Users and Admins', async () => {
      const { body: product } = await createProduct();

      for (const cookie of [userCookie, adminCookie]) {
        const response = await listProducts(cookie);

        expect(response.status).toBe(200);
        expect(response.body).toEqual([
          { id: product.id, name: 'Борошно', sku: 'FL-01', unit: 'kg', stockLevel: 0 },
        ]);
      }
    });

    it('sorts names with a digit first, then Ukrainian, then English, ignoring case', async () => {
      await createProducts(['banana', 'яблуко', 'Apple', 'Борошно', '7Up', 'абрикос', 'Cola']);

      expect(await listNames()).toEqual([
        '7Up',
        'абрикос',
        'Борошно',
        'яблуко',
        'Apple',
        'banana',
        'Cola',
      ]);
    });

    it('sorts Ukrainian names in Ukrainian alphabetical order', async () => {
      // The second letters would reverse the order of similar letters if ґ, є, і and ї
      // counted as variants of г, е and и instead of letters of their own.
      const sorted = ['гя', 'ґш', 'дч', 'ея', 'єш', 'жч', 'ия', 'іш', 'їч', 'йц', 'кх'];
      await createProducts(sorted.toReversed());

      expect(await listNames()).toEqual(sorted);
    });

    it('sorts names that differ only in letter case by SKU', async () => {
      await createProduct({ name: 'сіль', sku: 'C' });
      await createProduct({ name: 'Сіль', sku: 'B' });
      await createProduct({ name: 'сіль', sku: 'A' });
      await createProduct({ name: 'СІЛЬ', sku: 'D' });

      const response = await listProducts();

      expect(response.body.map(({ sku }) => sku)).toEqual(['A', 'B', 'C', 'D']);
    });
  });

  describe('renaming', () => {
    const renameProduct = (id, body, cookie = adminCookie) => {
      return request(app).patch(`/products/${id}`).set('Cookie', cookie).send(body);
    };

    it('changes and trims the name and returns the Product', async () => {
      const { body: product } = await createProduct({ name: 'Борщно' });

      const response = await renameProduct(product.id, { name: ' Борошно ' });
      const list = await request(app).get('/products').set('Cookie', userCookie);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: product.id,
        name: 'Борошно',
        sku: 'FL-01',
        unit: 'kg',
        stockLevel: 0,
      });
      expect(list.body).toEqual([response.body]);
    });

    it('ignores the other fields, even when they are invalid', async () => {
      const { body: product } = await createProduct();

      const valid = await renameProduct(product.id, {
        name: 'Цукор',
        sku: 'SG-01',
        unit: 'g',
        stockLevel: 5,
      });
      const invalid = await renameProduct(product.id, { name: 'Цукор', sku: '', unit: 'box' });

      for (const response of [valid, invalid]) {
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ ...product, name: 'Цукор' });
      }
    });

    it.each([
      ['a missing name', undefined],
      ['a blank name', '   '],
      ['a name of 201 characters', 'a'.repeat(201)],
    ])('rejects %s', async (_description, name) => {
      const { body: product } = await createProduct();

      const response = await renameProduct(product.id, { name });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid fields: name' },
      });
    });

    it.each([
      ['an unknown id', UNKNOWN_ID],
      ['a malformed id', 'flour'],
      // Mongoose would cast any 12 characters to an ObjectId.
      ['a malformed id of 12 characters', 'flour-flour1'],
    ])('answers 404 to %s', async (_description, id) => {
      const response = await renameProduct(id, { name: 'Борошно' });

      expect(response.status).toBe(404);
      expect(response.body).toEqual(productNotFoundBody);
    });

    it('answers 403 to a User who is not an Admin, before anything else', async () => {
      const { body: product } = await createProduct();

      const valid = await renameProduct(product.id, { name: 'Цукор' }, userCookie);
      const invalid = await renameProduct(product.id, { name: '' }, userCookie);
      const unknown = await renameProduct(UNKNOWN_ID, { name: 'Цукор' }, userCookie);
      const list = await request(app).get('/products').set('Cookie', userCookie);

      for (const response of [valid, invalid, unknown]) {
        expect(response.status).toBe(403);
        expect(response.body).toEqual(forbiddenBody);
      }
      expect(list.body).toEqual([product]);
    });
  });

  describe('deleting', () => {
    const productHasMovementsBody = {
      error: { code: 'PRODUCT_HAS_MOVEMENTS', message: 'Product has Movements' },
    };

    const deleteProduct = (id, cookie = adminCookie) => {
      return request(app).delete(`/products/${id}`).set('Cookie', cookie);
    };

    const recordMovement = (id, type, quantity) => {
      return request(app)
        .post(`/products/${id}/movements`)
        .set('Cookie', userCookie)
        .send({ type, quantity });
    };

    const getListedProducts = async () => {
      const response = await request(app).get('/products').set('Cookie', userCookie);

      return response.body;
    };

    it('removes only that Product from the list', async () => {
      const { body: product } = await createProduct({ sku: 'FL-01' });
      const { body: other } = await createProduct({ sku: 'FL-02' });

      const response = await deleteProduct(product.id);

      expect(response.status).toBe(204);
      expect(response.body).toEqual({});
      expect(await getListedProducts()).toEqual([other]);
    });

    it('frees the SKU', async () => {
      const { body: product } = await createProduct();
      await deleteProduct(product.id);

      const response = await createProduct();

      expect(response.status).toBe(201);
      expect(response.body.id).not.toBe(product.id);
    });

    it('answers 409 to a Product with Movements and leaves it and its history unchanged', async () => {
      const { body: product } = await createProduct();
      const { body: movement } = await recordMovement(product.id, 'receipt', 5);

      const response = await deleteProduct(product.id);
      const history = await request(app)
        .get(`/products/${product.id}/movements`)
        .set('Cookie', userCookie);

      expect(response.status).toBe(409);
      expect(response.body).toEqual(productHasMovementsBody);
      expect(await getListedProducts()).toEqual([{ ...product, stockLevel: 5 }]);
      expect(history.body.movements).toEqual([movement]);
    });

    it('answers 409 to a Product with Movements even if its Stock Level is zero', async () => {
      const { body: product } = await createProduct();
      await recordMovement(product.id, 'receipt', 5);
      await recordMovement(product.id, 'withdrawal', 5);

      const response = await deleteProduct(product.id);

      expect(response.status).toBe(409);
      expect(response.body).toEqual(productHasMovementsBody);
      expect(await getListedProducts()).toEqual([product]);
    });

    it('lets only one of a deletion and a simultaneous Movement succeed', async () => {
      // Repeated, because which request wins depends on timing.
      for (let round = 0; round < 30; round += 1) {
        const { body: product } = await createProduct({ sku: `RACE-${round}` });

        const [deletion, movement] = await Promise.all([
          deleteProduct(product.id),
          recordMovement(product.id, 'receipt', 1),
        ]);
        const isListed = (await getListedProducts()).some(({ id }) => id === product.id);

        if (deletion.status === 204) {
          expect(movement.status).toBe(404);
          expect(movement.body).toEqual(productNotFoundBody);
          expect(isListed).toBe(false);
        } else {
          expect(deletion.status).toBe(409);
          expect(deletion.body).toEqual(productHasMovementsBody);
          expect(movement.status).toBe(201);
          expect(isListed).toBe(true);
        }
      }
    });

    it('answers 404 to an already deleted Product', async () => {
      const { body: product } = await createProduct();
      await deleteProduct(product.id);

      const response = await deleteProduct(product.id);

      expect(response.status).toBe(404);
      expect(response.body).toEqual(productNotFoundBody);
    });

    it.each([
      ['an unknown id', UNKNOWN_ID],
      ['a malformed id', 'flour'],
      // Mongoose would cast any 12 characters to an ObjectId.
      ['a malformed id of 12 characters', 'flour-flour1'],
    ])('answers 404 to %s', async (_description, id) => {
      const response = await deleteProduct(id);

      expect(response.status).toBe(404);
      expect(response.body).toEqual(productNotFoundBody);
    });

    it('answers 403 to a User who is not an Admin, before looking up the Product', async () => {
      const { body: product } = await createProduct();

      const existing = await deleteProduct(product.id, userCookie);
      const unknown = await deleteProduct(UNKNOWN_ID, userCookie);

      for (const response of [existing, unknown]) {
        expect(response.status).toBe(403);
        expect(response.body).toEqual(forbiddenBody);
      }
      expect(await getListedProducts()).toEqual([product]);
    });
  });
});
