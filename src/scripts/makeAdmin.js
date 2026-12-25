import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { createLogger } from '../config/logger.js';
import { makeUserAdmin } from '../services/authService.js';
import { emailSchema } from '../validation/auth.js';

const parseEmail = (text) => {
  const { value, error } = emailSchema.label('email').validate(text);

  if (error) {
    throw new Error(error.message);
  }

  return value;
};

try {
  const email = parseEmail(process.argv[2]);
  const env = loadEnv(process.env);

  // The operator reads the outcome in the terminal, so connection logs are left out.
  await connectDatabase(env.MONGODB_URI, createLogger('silent'));

  if (!(await makeUserAdmin(email))) {
    throw new Error(`No User has the email ${email}`);
  }

  console.log(`${email} is now an Admin`);
} catch (err) {
  console.error(`Failed to make the User an Admin: ${err.message}`);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
