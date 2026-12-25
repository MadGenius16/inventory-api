import Joi from 'joi';
import { MOVEMENT_TYPES } from '../models/movementModel.js';

const MAX_QUANTITY = 1_000_000;
const MAX_DECIMAL_PLACES = 3;

// Whether the quantity suits the Product's unit is checked in movementService.
const correctedQuantitySchema = Joi.number()
  // Without strict, Joi would round extra decimal places and accept strings.
  .strict()
  .min(0)
  .max(MAX_QUANTITY)
  .precision(MAX_DECIMAL_PLACES)
  .required();

const recordedQuantitySchema = correctedQuantitySchema.greater(0);

const commentSchema = Joi.string()
  .trim()
  .empty('')
  // With the u flag, an emoji counts as one character. Joi's max would count two.
  .pattern(/^.{1,500}$/su)
  .default(null);

export const movementRecordingSchema = Joi.object({
  type: Joi.string()
    .valid(...MOVEMENT_TYPES)
    .required(),
  quantity: recordedQuantitySchema,
  comment: commentSchema,
});

export const movementCorrectionSchema = Joi.object({ quantity: correctedQuantitySchema });

export const movementListingSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
});
