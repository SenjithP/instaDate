import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

let connected = false;

export async function connectDatabase(
  options: { readOnly?: boolean } = {}
): Promise<void> {
  if (!env.MONGODB_URI) {
    logger.warn(
      'MONGODB_URI is not set; running with in-memory dev store (AUTH_MOCK_MODE=true)'
    );
    return;
  }

  const readOnly = Boolean(options.readOnly);
  const allowAutoSchema = !readOnly && !env.isProduction;

  mongoose.set('autoIndex', allowAutoSchema);
  mongoose.set('autoCreate', allowAutoSchema);
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    connected = true;
    logger.info('MongoDB connected');
  });

  mongoose.connection.on('disconnected', () => {
    connected = false;
    logger.warn('MongoDB disconnected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error({ err }, 'MongoDB connection error');
  });

  await mongoose.connect(env.MONGODB_URI, {
    autoIndex: allowAutoSchema,
    autoCreate: allowAutoSchema,
    maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
    minPoolSize: env.MONGODB_MIN_POOL_SIZE,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    heartbeatFrequencyMS: 10000,
  });

  connected = mongoose.connection.readyState === 1;
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    connected = false;
    logger.info('MongoDB connection closed cleanly');
  }
}

export function isDatabaseEnabled(): boolean {
  return Boolean(env.MONGODB_URI) || mongoose.connection.readyState === 1;
}

export async function checkDatabaseHealth(): Promise<'connected' | 'mock' | 'down'> {
  if (!env.MONGODB_URI) {
    return 'mock';
  }
  if (!connected || mongoose.connection.readyState !== 1) {
    return 'down';
  }
  try {
    await mongoose.connection.db?.admin().ping();
    return 'connected';
  } catch {
    return 'down';
  }
}
