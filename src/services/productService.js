import createError from 'http-errors';
import mongoose from 'mongoose';
import { DUPLICATE_KEY_ERROR } from '../config/database.js';
import { Product } from '../models/productModel.js';

// The Ukrainian locale puts digits first, then Cyrillic, then Latin letters.
// Strength 2 ignores letter case, so that names differing only in it are sorted by SKU.
const NAME_COLLATION = { locale: 'uk', strength: 2 };

const representProduct = ({ id, name, sku, unit, stockLevel }) => {
  return { id, name, sku, unit, stockLevel };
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
    throw createError(404, 'Product not found', { errorCode: 'PRODUCT_NOT_FOUND' });
  }

  return representProduct(product);
};
