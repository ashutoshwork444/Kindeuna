const bcrypt = require('bcryptjs');
const { User, EscrowCase } = require('../models');
const { env } = require('../lib/env');
const { startNotificationWorker, stopNotificationWorker } = require('./notificationService');
const { recordRelease } = require('./ledgerService');
const logger = require('../lib/logger');

let escrowWorkerInterval = null;

async function ensureDevelopmentAdmin() {
  if (env.NODE_ENV !== 'development' || !env.ENABLE_DEV_ADMIN_SEED) {
    return null;
  }

  const email = String(env.DEV_ADMIN_EMAIL).toLowerCase();
  const passwordHash = await bcrypt.hash(env.DEV_ADMIN_PASSWORD, 12);

  const admin = await User.findOneAndUpdate(
    { email },
    {
      email,
      passwordHash,
      fullName: 'Platform Admin',
      primaryRole: 'PLATFORM_ADMIN',
      isActive: true,
      emailVerified: true
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );

  logger.info(`[bootstrap] Dev admin ready: ${email}`);
  return admin;
}

async function processAutoReleaseEscrows() {
  try {
    const overdueEscrows = await EscrowCase.find({
      status: 'HELD',
      releaseFrozen: { $ne: true },
      autoReleaseAt: { $lte: new Date() }
    }).limit(10);

    for (const escrow of overdueEscrows) {
      try {
        await recordRelease({
          escrowId: escrow._id,
          amount: escrow.heldAmount,
          currency: 'NPR',
          description: 'Auto-released after hold period expired'
        });
        logger.info('Auto-released escrow', { escrowId: String(escrow._id), publicId: escrow.publicId });
      } catch (releaseError) {
        logger.error('Failed to auto-release escrow', { escrowId: String(escrow._id), error: releaseError.message });
      }
    }
  } catch (error) {
    logger.error('Escrow auto-release worker error', error);
  }
}

function startEscrowWorker() {
  // Run every 5 minutes
  escrowWorkerInterval = setInterval(processAutoReleaseEscrows, 5 * 60 * 1000);
  // Run once on startup after a short delay
  setTimeout(processAutoReleaseEscrows, 10000);
  logger.info('[bootstrap] Escrow auto-release worker started');
}

function stopEscrowWorker() {
  if (escrowWorkerInterval) {
    clearInterval(escrowWorkerInterval);
    escrowWorkerInterval = null;
  }
}

async function runStartupBootstrap() {
  await ensureDevelopmentAdmin();
  startNotificationWorker();
  startEscrowWorker();
}

async function stopStartupWorkers() {
  stopNotificationWorker();
  stopEscrowWorker();
}

module.exports = {
  runStartupBootstrap,
  stopStartupWorkers
};
