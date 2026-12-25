import mongoose from 'mongoose';

export const MOVEMENT_TYPES = ['receipt', 'withdrawal'];

const correctionSchema = new mongoose.Schema(
  {
    // In thousandths, see quantityService.
    previousQuantity: { type: Number, required: true },
    // The name is a copy, so that the history stays readable if the Admin is deleted.
    correctedBy: {
      id: { type: mongoose.ObjectId, required: true },
      name: { type: String, required: true },
    },
    correctedAt: { type: Date, required: true, default: Date.now },
  },
  { _id: false },
);

const movementSchema = new mongoose.Schema({
  productId: { type: mongoose.ObjectId, required: true },
  type: { type: String, enum: MOVEMENT_TYPES, required: true },
  // In thousandths, see quantityService.
  quantity: { type: Number, required: true },
  comment: { type: String, default: null },
  // The name is a copy, so that the history stays readable if the User is deleted.
  author: {
    id: { type: mongoose.ObjectId, required: true },
    name: { type: String, required: true },
  },
  createdAt: { type: Date, required: true, default: Date.now },
  // From oldest to newest.
  corrections: [correctionSchema],
});

// Supports the history of one Product in its sort order.
movementSchema.index({ productId: 1, createdAt: -1, _id: -1 });

export const Movement = mongoose.model('Movement', movementSchema);
