import { createHash, timingSafeEqual } from 'node:crypto';
import createError from 'http-errors';
import { DUPLICATE_KEY_ERROR } from '../config/database.js';
import { User } from '../models/userModel.js';
import { hashPassword, verifyPassword } from './passwordService.js';
import { endSession, findSession, startSession } from './sessionService.js';

const sha256 = (text) => createHash('sha256').update(text).digest();

// Hashing gives both values the equal length that timingSafeEqual requires.
const isSameSecret = (first, second) => timingSafeEqual(sha256(first), sha256(second));

const representUser = ({ id, email, name, role }) => ({ id, email, name, role });

const createUser = async (fields) => {
  try {
    return await User.create(fields);
  } catch (err) {
    // The unique index also catches two simultaneous registrations, which a
    // lookup before the insert would miss.
    if (err.code === DUPLICATE_KEY_ERROR) {
      throw createError(409, 'Email is already registered', { errorCode: 'EMAIL_TAKEN' });
    }

    throw err;
  }
};

export const registerUser = async (
  { email, name, password, inviteCode },
  { inviteCode: currentInviteCode },
) => {
  if (!isSameSecret(inviteCode, currentInviteCode)) {
    throw createError(403, 'Invite Code is not valid', { errorCode: 'INVALID_INVITE_CODE' });
  }

  const passwordHash = await hashPassword(password);
  const user = await createUser({ email, name, passwordHash });
  const sessionToken = await startSession(user.id);

  return { user: representUser(user), sessionToken };
};

const hasCorrectPassword = async (user, password) => {
  if (!user) {
    // Without this work, a faster answer would reveal that the email is unknown.
    await hashPassword(password);
    return false;
  }

  return verifyPassword(password, user.passwordHash);
};

export const logInUser = async ({ email, password }) => {
  const user = await User.findOne({ email });

  if (!(await hasCorrectPassword(user, password))) {
    throw createError(401, 'Email or password is incorrect', { errorCode: 'INVALID_CREDENTIALS' });
  }

  const sessionToken = await startSession(user.id);

  return { user: representUser(user), sessionToken };
};

// Returns whether a User with this email exists. The email must be normalized.
export const makeUserAdmin = async (email) => {
  const { matchedCount } = await User.updateOne({ email }, { role: 'admin' });

  return matchedCount === 1;
};

export const logOutUser = async (sessionToken) => {
  await endSession(sessionToken);
};

export const findSessionUser = async (sessionToken) => {
  const session = await findSession(sessionToken);
  // The User may have been deleted while their Session still exists.
  const user = session && (await User.findById(session.userId));

  return user ? representUser(user) : null;
};
