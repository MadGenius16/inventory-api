import createError from 'http-errors';
import mongoose from 'mongoose';
import { DUPLICATE_KEY_ERROR } from '../config/database.js';
import { Movement } from '../models/movementModel.js';
import { Product } from '../models/productModel.js';
import { fromStoredQuantity } from './quantityService.js';

// The Ukrainian locale puts digits first, then Cyrillic, then Latin letters.
// Strength 2 ignores letter case, so that names differing only in it are sorted by SKU.
const NAME_COLLATION = { locale: 'uk', strength: 2 };

const representProduct = ({ id, name, sku, unit, stockLevel }) => {
  return { id, name, sku, unit, stockLevel: fromStoredQuantity(stockLevel) };
};

const createProductNotFoundError = () => {
  return createError(404, 'Product not found', { errorCode: 'PRODUCT_NOT_FOUND' });
};

export const createProduct = async ({ name, sku, unit }) => {
  try {
    return representProduct(await Product.create({ name, sku, unit }));
  } catch (err) {
    // The unique index also catches simultaneous requests, which a lookup
    // before the insert would miss.
    if (err.code === DUPLICATE_KEY_ERROR) {
      throw createError(409, 'SKU is already taken', { errorCode: 'SKU_TAKEN' });
    }

    throw err;
  }
};

export const listProducts = async () => {
  const products = await Product.find().sort({ name: 1, sku: 1 }).collation(NAME_COLLATION);

  return products.map(representProduct);
};

export const renameProduct = async (id, name) => {
  const product = mongoose.isObjectIdOrHexString(id)
    ? await Product.findByIdAndUpdate(id, { name }, { returnDocument: 'after' })
    : null;

  if (!product) {
    throw createProductNotFoundError();
  }

  return representProduct(product);
};

// Returns the stored Product, not its representation.
export const findProduct = async (id, session) => {
  const product = mongoose.isObjectIdOrHexString(id)
    ? await Product.findById(id).session(session)
    : null;

  if (!product) {
    throw createProductNotFoundError();
  }

  return product;
};

export const deleteProduct = async (id) => {
  // A Movement recorded at the same moment changes the same Product, so the MongoDB driver
  // runs this function again and it finds that Movement.
  await mongoose.connection.transaction(async (session) => {
    const product = await findProduct(id, session);

    if (await Movement.exists({ productId: product.id }).session(session)) {
      throw createError(409, 'Product has Movements', { errorCode: 'PRODUCT_HAS_MOVEMENTS' });
    }

    await Product.deleteOne({ _id: product.id }, { session });
  });
};

// The difference may be negative. The Product must be known to exist.
export const changeStockLevel = async (id, storedDifference, session) => {
  const { matchedCount } = await Product.updateOne(
    // A Stock Level of at least -storedDifference cannot become negative.
    { _id: id, stockLevel: { $gte: -storedDifference } },
    { $inc: { stockLevel: storedDifference } },
    { session },
  );

  if (matchedCount === 0) {
    throw createError(409, 'Stock Level is too low', { errorCode: 'INSUFFICIENT_STOCK' });
  }
};
