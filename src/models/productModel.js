import mongoose from 'mongoose';

export const UNITS = ['piece', 'kg', 'g', 'l', 'ml', 'm'];

const productSchema = new mongoose.Schema({
  name: { type: String, required: true },
  sku: { type: String, required: true, unique: true },
  unit: { type: String, enum: UNITS, required: true },
  // In thousandths, see quantityService.
  stockLevel: { type: Number, required: true, default: 0 },
});

export const Product = mongoose.model('Product', productSchema);
