import { createHash, timingSafeEqual } from 'node:crypto';
import { ClientError } from '../errors/clientError.js';
import { User } from '../models/userModel.js';
import { hashPassword } from './passwordService.js';

const DUPLICATE_KEY_ERROR = 11000;

const sha256 = (text) => createHash('sha256').update(text).digest();

// Hashing gives both values the equal length that timingSafeEqual requires.
const isSameSecret = (first, second) => timingSafeEqual(sha256(first), sha256(second));

const createUser = async (fields) => {
  try {
    return await User.create(fields);
  } catch (err) {
    // The unique index also catches two simultaneous registrations, which a
    // lookup before the insert would miss.
    if (err.code === DUPLICATE_KEY_ERROR) {
      throw new ClientError(409, 'EMAIL_TAKEN', 'Email is already registered');
    }

    throw err;
  }
};

export const registerUser = async (
  { email, name, password, inviteCode },
  { inviteCode: currentInviteCode },
) => {
  if (!isSameSecret(inviteCode, currentInviteCode)) {
    throw new ClientError(403, 'INVALID_INVITE_CODE', 'Invite Code is not valid');
  }

  const passwordHash = await hashPassword(password);
  const user = await createUser({ email, name, passwordHash });

  return { id: user.id, email: user.email, name: user.name };
};
