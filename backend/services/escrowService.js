const { EscrowCase, PaymentAttempt, Dispute, Order, MerchantAccount } = require('../models');
const { AppError } = require('../lib/errors');
const { assertMerchantAccess } = require('../utils/access');
const { idOrPublicIdQuery } = require('../utils/mongo');
const { recordRelease, recordRefund } = require('./ledgerService');
const { writeAuditLog } = require('./auditService');
const { queueMerchantNotification } = require('./notificationService');
const { env } = require('../lib/env');

async function findEscrow(reference) {
  const escrow = await EscrowCase.findOne(idOrPublicIdQuery(reference));

  if (!escrow) {
    throw new AppError('Escrow not found', 404);
  }

  const [paymentAttempt, dispute] = await Promise.all([
    PaymentAttempt.findById(escrow.paymentAttemptId),
    Dispute.findOne({ escrowCaseId: escrow._id })
  ]);

  return {
    ...escrow.toObject(),
    paymentAttempt,
    dispute
  };
}

async function getEscrow(user, reference) {
  const escrow = await findEscrow(reference);
  assertMerchantAccess(user, String(escrow.merchantAccountId));
  return escrow;
}

async function confirmDelivery(user, reference) {
  const escrow = await findEscrow(reference);
  assertMerchantAccess(user, String(escrow.merchantAccountId));

  const updated = await EscrowCase.findByIdAndUpdate(
    escrow.id,
    {
      status: 'RELEASE_PENDING',
      deliveryConfirmedAt: new Date()
    },
    { new: true }
  );

  const [order, merchant] = await Promise.all([
    Order.findById(escrow.paymentAttempt.orderId),
    MerchantAccount.findById(escrow.merchantAccountId)
  ]);

  await queueMerchantNotification({
    merchantAccountId: String(escrow.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'delivery_confirmed_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      escrowId: updated.publicId || escrow.publicId,
      orderReference:
        order?.publicId ||
        order?.externalOrderId ||
        String(escrow.paymentAttempt.orderId),
      dashboardUrl: `${env.APP_URL}/dashboard/payouts`
    }
  });

  return updated;
}

async function releaseEscrow(user, reference, reason = 'Merchant/manual release') {
  const escrow = await findEscrow(reference);
  assertMerchantAccess(user, String(escrow.merchantAccountId));

  if (escrow.releaseFrozen || escrow.dispute) {
    throw new AppError('Escrow release is frozen by dispute or manual hold', 409);
  }

  const updated = await recordRelease({
    escrowId: escrow.id,
    amount: escrow.heldAmount,
    currency: escrow.paymentAttempt.currency,
    description: reason
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(escrow.merchantAccountId),
    action: 'escrow.released',
    entityType: 'escrow',
    entityId: String(escrow.id),
    metadata: {
      reason
    }
  });

  const [order, merchant] = await Promise.all([
    Order.findById(escrow.paymentAttempt.orderId),
    MerchantAccount.findById(escrow.merchantAccountId)
  ]);

  await queueMerchantNotification({
    merchantAccountId: String(escrow.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'escrow_released_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      escrowId: updated.publicId || escrow.publicId,
      orderReference:
        order?.publicId ||
        order?.externalOrderId ||
        String(escrow.paymentAttempt.orderId),
      amount: escrow.heldAmount,
      currency: escrow.paymentAttempt.currency,
      dashboardUrl: `${env.APP_URL}/dashboard/payouts`
    }
  });

  return updated;
}

async function refundEscrow(user, reference, reason = 'Manual refund') {
  const escrow = await findEscrow(reference);
  assertMerchantAccess(user, String(escrow.merchantAccountId));

  const updated = await recordRefund({
    escrowId: escrow.id,
    amount: escrow.heldAmount,
    currency: escrow.paymentAttempt.currency,
    description: reason
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(escrow.merchantAccountId),
    action: 'escrow.refunded',
    entityType: 'escrow',
    entityId: String(escrow.id),
    metadata: {
      reason
    }
  });

  const [order, merchant] = await Promise.all([
    Order.findById(escrow.paymentAttempt.orderId),
    MerchantAccount.findById(escrow.merchantAccountId)
  ]);

  await queueMerchantNotification({
    merchantAccountId: String(escrow.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'escrow_refunded_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      escrowId: updated.publicId || escrow.publicId,
      orderReference:
        order?.publicId ||
        order?.externalOrderId ||
        String(escrow.paymentAttempt.orderId),
      amount: escrow.heldAmount,
      currency: escrow.paymentAttempt.currency,
      dashboardUrl: `${env.APP_URL}/dashboard/transactions`
    }
  });

  return updated;
}

async function listEscrows(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  const escrows = await EscrowCase.find({
    merchantAccountId
  }).sort({ createdAt: -1 });

  return Promise.all(
    escrows.map(async (escrow) => ({
      ...escrow.toObject(),
      paymentAttempt: await PaymentAttempt.findById(escrow.paymentAttemptId),
      dispute: await Dispute.findOne({ escrowCaseId: escrow._id })
    }))
  );
}

module.exports = {
  getEscrow,
  confirmDelivery,
  releaseEscrow,
  refundEscrow,
  listEscrows
};
