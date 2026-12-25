import { createHash, randomBytes } from 'node:crypto';
import { SESSION_LIFETIME_MS } from '../config/session.js';
import { Session } from '../models/sessionModel.js';

const TOKEN_BYTES = 32;

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export const startSession = async (userId) => {
  const token = randomBytes(TOKEN_BYTES).toString('base64url');

  // A single upsert replaces the previous Session atomically. When simultaneous
  // upserts collide on the unique userId, MongoDB makes the losing ones update the
  // inserted Session instead of failing, as long as the filter is only that field.
  await Session.updateOne(
    { userId },
    { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS) },
    { upsert: true },
  );

  return token;
};

export const endSession = async (token) => {
  await Session.deleteOne({ tokenHash: hashToken(token) });
};

export const findSession = (token) => {
  // The TTL index removes expired Sessions with a delay, so expiry is checked here.
  return Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
};
