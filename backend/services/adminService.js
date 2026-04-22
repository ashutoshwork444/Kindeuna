const {
  MerchantAccount,
  KycProfile,
  Dispute,
  DisputeMessage,
  EvidenceFile,
  EscrowCase,
  PaymentAttempt
} = require('../models');
const { AppError } = require('../lib/errors');
const { recordRelease, recordRefund } = require('./ledgerService');
const { writeAuditLog } = require('./auditService');
const { queueMerchantNotification } = require('./notificationService');
const logger = require('../lib/logger');

async function listKycQueue() {
  const profiles = await KycProfile.find().sort({ updatedAt: -1 });

  return Promise.all(
    profiles.map(async (profile) => ({
      ...profile.toObject(),
      merchantAccount: await MerchantAccount.findById(profile.merchantAccountId)
    }))
  );
}

async function reviewKyc(user, kycId, action, reviewNotes) {
  const kyc = await KycProfile.findById(kycId);
  if (!kyc) throw new AppError('KYC profile not found', 404);

  const validActions = {
    'APPROVE': 'APPROVED',
    'REJECT': 'REJECTED',
    'REQUEST_INFO': 'NEEDS_INFO'
  };

  const newStatus = validActions[action];
  if (!newStatus) throw new AppError('Invalid action. Use APPROVE, REJECT, or REQUEST_INFO.', 400);

  kyc.status = newStatus;
  kyc.reviewNotes = reviewNotes || '';
  kyc.reviewedBy = user.id;
  kyc.reviewedAt = new Date();
  await kyc.save();

  // Update merchant settlement status
  const merchant = await MerchantAccount.findById(kyc.merchantAccountId);
  if (merchant) {
    if (newStatus === 'APPROVED') {
      merchant.status = 'ACTIVE';
      merchant.settlementStatus = 'ENABLED';
    } else if (newStatus === 'REJECTED') {
      merchant.status = 'REJECTED';
      merchant.settlementStatus = 'BLOCKED';
    }
    await merchant.save();
  }

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(kyc.merchantAccountId),
    action: `admin.kyc.${action.toLowerCase()}`,
    entityType: 'kyc_profile',
    entityId: String(kyc._id),
    metadata: { reviewNotes }
  });

  // Send notification to merchant
  const templateMap = {
    'APPROVED': 'kyc_approved_merchant',
    'NEEDS_INFO': 'kyc_needs_info_merchant',
    'REJECTED': 'kyc_rejected_merchant'
  };
  await queueMerchantNotification({
    merchantAccountId: String(kyc.merchantAccountId),
    channel: 'IN_APP',
    templateKey: templateMap[newStatus] || 'kyc_approved_merchant',
    payload: { kycId: String(kyc._id), reviewReason: reviewNotes }
  });

  return kyc;
}

async function listDisputesQueue() {
  const disputes = await Dispute.find().sort({ createdAt: -1 });

  return Promise.all(
    disputes.map(async (dispute) => ({
      ...dispute.toObject(),
      merchantAccount: await MerchantAccount.findById(dispute.merchantAccountId),
      escrowCase: await EscrowCase.findById(dispute.escrowCaseId),
      messages: await DisputeMessage.find({ disputeId: dispute._id }).sort({ createdAt: 1 }),
      evidenceFiles: await EvidenceFile.find({ disputeId: dispute._id }).sort({ createdAt: -1 })
    }))
  );
}

async function decideDispute(user, disputeId, decision, reason) {
  const dispute = await Dispute.findById(disputeId);
  if (!dispute) throw new AppError('Dispute not found', 404);

  const openStatuses = ['OPEN', 'AWAITING_BUYER', 'AWAITING_SELLER', 'MEDIATION', 'ESCALATED'];
  if (!openStatuses.includes(dispute.status)) {
    throw new AppError('This dispute is already resolved', 409);
  }

  const escrow = await EscrowCase.findById(dispute.escrowCaseId);
  if (!escrow) throw new AppError('Escrow case not found', 404);

  if (decision === 'RELEASE') {
    dispute.status = 'RESOLVED_RELEASE';
    try {
      await recordRelease({
        escrowId: escrow._id,
        amount: escrow.heldAmount,
        currency: 'NPR',
        description: `Admin released: ${reason || 'Dispute resolved in favor of seller'}`
      });
    } catch (e) {
      logger.warn('Escrow release during dispute resolution failed', { error: e.message });
    }
  } else if (decision === 'REFUND') {
    dispute.status = 'RESOLVED_REFUND';
    try {
      await recordRefund({
        escrowId: escrow._id,
        amount: escrow.heldAmount,
        currency: 'NPR',
        description: `Admin refunded: ${reason || 'Dispute resolved in favor of buyer'}`
      });
    } catch (e) {
      logger.warn('Escrow refund during dispute resolution failed', { error: e.message });
    }
  } else {
    throw new AppError('Invalid decision. Use RELEASE or REFUND.', 400);
  }

  dispute.resolvedBy = user.id;
  dispute.resolvedAt = new Date();
  dispute.resolutionNotes = reason || '';
  await dispute.save();

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(dispute.merchantAccountId),
    action: `admin.dispute.${decision.toLowerCase()}`,
    entityType: 'dispute',
    entityId: String(dispute._id),
    metadata: { reason }
  });

  return dispute;
}

async function listEscrowsQueue() {
  const escrows = await EscrowCase.find().sort({ createdAt: -1 });

  return Promise.all(
    escrows.map(async (escrow) => ({
      ...escrow.toObject(),
      merchantAccount: await MerchantAccount.findById(escrow.merchantAccountId),
      paymentAttempt: await PaymentAttempt.findById(escrow.paymentAttemptId)
    }))
  );
}

async function adminReleaseEscrow(user, escrowId, reason) {
  const escrow = await EscrowCase.findById(escrowId);
  if (!escrow) throw new AppError('Escrow not found', 404);
  if (escrow.status !== 'HELD' && escrow.status !== 'RELEASE_PENDING') {
    throw new AppError(`Cannot release escrow with status ${escrow.status}`, 409);
  }

  await recordRelease({
    escrowId: escrow._id,
    amount: escrow.heldAmount,
    currency: 'NPR',
    description: `Admin manual release: ${reason || 'No reason specified'}`
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(escrow.merchantAccountId),
    action: 'admin.escrow.release',
    entityType: 'escrow_case',
    entityId: String(escrow._id),
    metadata: { reason }
  });

  return EscrowCase.findById(escrowId);
}

async function adminRefundEscrow(user, escrowId, reason) {
  const escrow = await EscrowCase.findById(escrowId);
  if (!escrow) throw new AppError('Escrow not found', 404);
  if (escrow.status !== 'HELD' && escrow.status !== 'REFUND_PENDING') {
    throw new AppError(`Cannot refund escrow with status ${escrow.status}`, 409);
  }

  await recordRefund({
    escrowId: escrow._id,
    amount: escrow.heldAmount,
    currency: 'NPR',
    description: `Admin manual refund: ${reason || 'No reason specified'}`
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(escrow.merchantAccountId),
    action: 'admin.escrow.refund',
    entityType: 'escrow_case',
    entityId: String(escrow._id),
    metadata: { reason }
  });

  return EscrowCase.findById(escrowId);
}

module.exports = {
  listKycQueue,
  reviewKyc,
  listDisputesQueue,
  decideDispute,
  listEscrowsQueue,
  adminReleaseEscrow,
  adminRefundEscrow
};
