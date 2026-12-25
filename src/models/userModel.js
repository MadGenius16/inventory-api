import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  // Mongoose also applies the default when it reads a stored User without a role.
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
});

export const User = mongoose.model('User', userSchema);
