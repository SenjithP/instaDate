import { connectDatabase, disconnectDatabase, isDatabaseEnabled } from '../config/database.js';
import { logger } from '../config/logger.js';
import { AuthChallengeModel } from '../modules/auth/authChallenge.model.js';
import { RefreshSessionModel } from '../modules/auth/refreshSession.model.js';
import { UserModel } from '../modules/users/user.model.js';

async function syncAllIndexes(): Promise<void> {
  if (!isDatabaseEnabled()) {
    logger.warn('MONGODB_URI not set; skipping index sync');
    return;
  }

  await connectDatabase();
  await Promise.all([
    UserModel.syncIndexes(),
    RefreshSessionModel.syncIndexes(),
    AuthChallengeModel.syncIndexes(),
  ]);
  logger.info('MongoDB indexes synchronized successfully');
  await disconnectDatabase();
}

syncAllIndexes().catch((err) => {
  logger.error({ err }, 'Failed to synchronize MongoDB indexes');
  process.exit(1);
});
