import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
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

export const verifyPassword = async (password, passwordHash) => {
  const [, algorithm, , parameters, salt, encodedHash] = passwordHash.split('$');
  const { m, t, p } = Object.fromEntries(
    parameters.split(',').map((parameter) => parameter.split('=')),
  );
  const expectedHash = Buffer.from(encodedHash, 'base64');
  const hash = await argon2Async(algorithm, {
    message: password,
    nonce: Buffer.from(salt, 'base64'),
    parallelism: Number(p),
    tagLength: expectedHash.length,
    memory: Number(m),
    passes: Number(t),
  });

  return timingSafeEqual(hash, expectedHash);
};
