import createError from 'http-errors';
import mongoose from 'mongoose';
import { Movement } from '../models/movementModel.js';
import { changeStockLevel, findProduct } from './productService.js';
import { fromStoredQuantity, toStoredQuantity } from './quantityService.js';

const PAGE_SIZE = 50;

const representCorrection = ({ previousQuantity, correctedBy, correctedAt }) => {
  return {
    previousQuantity: fromStoredQuantity(previousQuantity),
    correctedBy: { id: correctedBy.id, name: correctedBy.name },
    correctedAt,
  };
};

const representMovement = ({ id, type, quantity, comment, author, createdAt, corrections }) => {
  return {
    id,
    type,
    quantity: fromStoredQuantity(quantity),
    comment,
    author: { id: author.id, name: author.name },
    createdAt,
    corrections: corrections.map(representCorrection),
  };
};

const checkQuantitySuitsUnit = (quantity, unit) => {
  if (unit === 'piece' && !Number.isInteger(quantity)) {
    throw createError(400, 'Invalid fields: quantity', { errorCode: 'VALIDATION_ERROR' });
  }
};

// Returns the stored Movement, not its representation.
const findMovement = async (id, productId, session) => {
  const movement = mongoose.isObjectIdOrHexString(id)
    ? await Movement.findOne({ _id: id, productId }).session(session)
    : null;

  if (!movement) {
    throw createError(404, 'Movement not found', { errorCode: 'MOVEMENT_NOT_FOUND' });
  }

  return movement;
};

// How much a Movement with this quantity changes the Stock Level.
const toStockDifference = (type, storedQuantity) => {
  return type === 'receipt' ? storedQuantity : -storedQuantity;
};

export const recordMovement = async (productId, { type, quantity, comment }, author) => {
  const storedQuantity = toStoredQuantity(quantity);

  // The MongoDB driver runs this function again when a simultaneous request changes the same Product.
  const movement = await mongoose.connection.transaction(async (session) => {
    const product = await findProduct(productId, session);

    checkQuantitySuitsUnit(quantity, product.unit);
    await changeStockLevel(product.id, toStockDifference(type, storedQuantity), session);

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

export const correctMovement = async (productId, movementId, quantity, admin) => {
  const storedQuantity = toStoredQuantity(quantity);

  // The MongoDB driver runs this function again when a simultaneous request changes the same
  // Movement or Product, so the difference is always counted from the latest quantity.
  const movement = await mongoose.connection.transaction(async (session) => {
    const product = await findProduct(productId, session);
    const foundMovement = await findMovement(movementId, product.id, session);
    const { type, quantity: previousStoredQuantity } = foundMovement;

    checkQuantitySuitsUnit(quantity, product.unit);

    if (storedQuantity === previousStoredQuantity) {
      return foundMovement;
    }

    await changeStockLevel(
      product.id,
      toStockDifference(type, storedQuantity - previousStoredQuantity),
      session,
    );

    foundMovement.quantity = storedQuantity;
    foundMovement.corrections.push({
      previousQuantity: previousStoredQuantity,
      correctedBy: { id: admin.id, name: admin.name },
    });

    return foundMovement.save({ session });
  });

  return representMovement(movement);
};

export const listMovements = async (productId, page) => {
  const product = await findProduct(productId);
  const filter = { productId: product.id };

  const [movements, total] = await Promise.all([
    Movement.find(filter)
      // The id keeps the order of Movements recorded at the same time stable across pages.
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    Movement.countDocuments(filter),
  ]);

  return {
    movements: movements.map(representMovement),
    page,
    pageSize: PAGE_SIZE,
    total,
  };
};
