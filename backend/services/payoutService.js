const { PayoutBatch, EscrowCase, PaymentAttempt, Order } = require('../models');
const { AppError } = require('../lib/errors');
const { assertMerchantAccess } = require('../utils/access');
const { generatePublicId } = require('../utils/id');
const { writeAuditLog } = require('./auditService');
const { queueMerchantNotification } = require('./notificationService');
const { env } = require('../lib/env');

async function requestPayout(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  // Find all released escrows that aren't already in a payout
  const releasedEscrows = await EscrowCase.find({
    merchantAccountId,
    status: 'RELEASED'
  });

  // Get existing payout items to exclude already-included escrows
  const existingPayouts = await PayoutBatch.find({ merchantAccountId });
  const alreadyPaidEscrowIds = new Set();
  for (const batch of existingPayouts) {
    for (const item of (batch.items || [])) {
      if (item.escrowCaseId) alreadyPaidEscrowIds.add(String(item.escrowCaseId));
    }
  }

  const eligibleEscrows = releasedEscrows.filter(
    (esc) => !alreadyPaidEscrowIds.has(String(esc._id))
  );

  if (!eligibleEscrows.length) {
    throw new AppError('No released funds available for payout', 400);
  }

  const totalAmount = eligibleEscrows.reduce(
    (sum, esc) => sum + Number(esc.releasedAmount || esc.heldAmount || 0), 0
  );

  const items = await Promise.all(
    eligibleEscrows.map(async (esc) => {
      const attempt = await PaymentAttempt.findById(esc.paymentAttemptId);
      const order = attempt?.orderId ? await Order.findById(attempt.orderId) : null;
      return {
        escrowCaseId: esc._id,
        orderId: attempt?.orderId,
        orderReference: order?.publicId || order?.externalOrderId || 'N/A',
        amount: Number(esc.releasedAmount || esc.heldAmount || 0),
        currency: attempt?.currency || 'NPR'
      };
    })
  );

  const batch = await PayoutBatch.create({
    publicId: generatePublicId('pay'),
    merchantAccountId,
    status: 'SCHEDULED',
    totalAmount,
    currency: 'NPR',
    items,
    scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // T+1 day
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId,
    action: 'payout.requested',
    entityType: 'payout_batch',
    entityId: String(batch._id),
    metadata: { totalAmount, itemCount: items.length }
  });

  await queueMerchantNotification({
    merchantAccountId,
    channel: 'EMAIL',
    templateKey: 'payout_requested_merchant',
    payload: {
      payoutId: batch.publicId,
      totalAmount,
      currency: 'NPR',
      scheduledAt: batch.scheduledAt,
      dashboardUrl: `${env.APP_URL}/dashboard/payouts`
    }
  });

  return batch;
}

module.exports = { requestPayout };
