import createError from 'http-errors';
import mongoose from 'mongoose';
import { Movement } from '../models/movementModel.js';
import { changeStockLevel, findProduct } from './productService.js';
import { fromStoredQuantity, toStoredQuantity } from './quantityService.js';

const representMovement = ({ id, type, quantity, comment, author, createdAt }) => {
  return {
    id,
    type,
    quantity: fromStoredQuantity(quantity),
    comment,
    author: { id: author.id, name: author.name },
    createdAt,
    corrections: [],
  };
};

const checkQuantitySuitsUnit = (quantity, unit) => {
  if (unit === 'piece' && !Number.isInteger(quantity)) {
    throw createError(400, 'Invalid fields: quantity', { errorCode: 'VALIDATION_ERROR' });
  }
};

export const recordMovement = async (productId, { type, quantity, comment }, author) => {
  const storedQuantity = toStoredQuantity(quantity);
  const storedDifference = type === 'receipt' ? storedQuantity : -storedQuantity;

  // The MongoDB driver runs this function again when a simultaneous request changes the same Product.
  const movement = await mongoose.connection.transaction(async (session) => {
    const product = await findProduct(productId, session);

    checkQuantitySuitsUnit(quantity, product.unit);
    await changeStockLevel(product.id, storedDifference, session);

    const [createdMovement] = await Movement.create(
      [
        {
          productId: product.id,
          type,
          quantity: storedQuantity,
          comment,
          author: { id: author.id, name: author.name },
        },
      ],
      { session },
    );

    return createdMovement;
  });

  return representMovement(movement);
};
