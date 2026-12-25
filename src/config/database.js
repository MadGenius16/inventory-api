import mongoose from 'mongoose';

const CONNECT_TIMEOUT_MS = 5000;

export const DUPLICATE_KEY_ERROR = 11000;

export const connectDatabase = async (uri, logger) => {
  mongoose.connection.on('connected', () => logger.info('Database connected'));
  mongoose.connection.on('disconnected', () => logger.warn('Database disconnected'));

  await mongoose.connect(uri, { serverSelectionTimeoutMS: CONNECT_TIMEOUT_MS });

  // Mongoose builds indexes in the background. Without waiting for them, the
  // server could accept duplicates or keep running after a failed build.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
};

export const disconnectDatabase = async () => {
  await mongoose.disconnect();
};

export const isDatabaseConnected = () => {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
};
