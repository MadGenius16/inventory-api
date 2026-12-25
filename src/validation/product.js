import Joi from 'joi';
import { UNITS } from '../models/productModel.js';

const nameSchema = Joi.string()
  .trim()
  // With the u flag, an emoji counts as one character. Joi's max would count two.
  .pattern(/^.{1,200}$/su)
  .required();

const skuSchema = Joi.string()
  .trim()
  .pattern(/^[A-Za-z0-9\-_./]{1,50}$/)
  // Joi's uppercase would run before the pattern and turn letters such as ß into Latin ones.
  .custom((sku) => sku.toUpperCase())
  .required();

export const productCreationSchema = Joi.object({
  name: nameSchema,
  sku: skuSchema,
  unit: Joi.string()
    .valid(...UNITS)
    .required(),
});

export const productRenamingSchema = Joi.object({ name: nameSchema });
