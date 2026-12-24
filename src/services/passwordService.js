import { argon2, randomBytes } from 'node:crypto';
import { promisify } from 'node:util';

const argon2Async = promisify(argon2);

const MEMORY_KIB = 19 * 1024;
const PASSES = 2;
const PARALLELISM = 1;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

const encodeBase64 = (buffer) => buffer.toString('base64').replaceAll('=', '');

// Returns a PHC string: it keeps the parameters next to the hash, so they can
// be raised later without breaking the hashes that are already stored.
export const hashPassword = async (password) => {
  const salt = randomBytes(SALT_BYTES);
  const hash = await argon2Async('argon2id', {
    message: password,
    nonce: salt,
    parallelism: PARALLELISM,
    tagLength: HASH_BYTES,
    memory: MEMORY_KIB,
    passes: PASSES,
  });
  const parameters = `m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}`;

  return `$argon2id$v=19$${parameters}$${encodeBase64(salt)}$${encodeBase64(hash)}`;
};
