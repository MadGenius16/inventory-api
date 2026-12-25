import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  // The unique index is what limits a User to one Session.
  userId: { type: mongoose.ObjectId, required: true, unique: true },
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true },
});

// MongoDB removes a Session once expiresAt has passed, but with a delay.
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const Session = mongoose.model('Session', sessionSchema);
