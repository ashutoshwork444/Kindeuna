const { Dispute, DisputeMessage, EvidenceFile, EscrowCase, MerchantAccount } = require('../models');
const { AppError } = require('../lib/errors');
const { assertMerchantAccess } = require('../utils/access');
const { generatePublicId } = require('../utils/id');
const { idOrPublicIdQuery } = require('../utils/mongo');
const { releaseEscrow, refundEscrow } = require('./escrowService');
const { writeAuditLog } = require('./auditService');
const { queueAdminNotification, queueMerchantNotification } = require('./notificationService');
const { env } = require('../lib/env');

async function createDispute(user, input) {
  const escrow = await EscrowCase.findOne(idOrPublicIdQuery(input.escrowId));

  if (!escrow) {
    throw new AppError('Escrow not found', 404);
  }

  assertMerchantAccess(user, String(escrow.merchantAccountId));

  await EscrowCase.findByIdAndUpdate(escrow._id, {
    status: 'DISPUTED',
    releaseFrozen: true
  });

  const dispute = await Dispute.create({
    publicId: generatePublicId('dsp'),
    merchantAccountId: escrow.merchantAccountId,
    escrowCaseId: escrow._id,
    reasonCode: input.reasonCode,
    description: input.description,
    openedByUserId: user.id,
    slaDueAt: new Date(Date.now() + 72 * 60 * 60 * 1000)
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(escrow.merchantAccountId),
    action: 'dispute.created',
    entityType: 'dispute',
    entityId: String(dispute._id),
    metadata: {
      escrowId: String(escrow._id)
    }
  });

  const merchant = await MerchantAccount.findById(escrow.merchantAccountId);
  const notificationPayload = {
    merchantDisplayName: merchant?.displayName,
    disputeId: dispute.publicId,
    escrowId: escrow.publicId || String(escrow._id),
    reasonCode: dispute.reasonCode,
    dashboardUrl: `${env.APP_URL}/dashboard/disputes`,
    adminUrl: `${env.APP_URL}/admin/disputes`
  };

  await queueMerchantNotification({
    merchantAccountId: String(escrow.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'dispute_created_merchant',
    payload: notificationPayload
  });

  await queueAdminNotification({
    merchantAccountId: String(escrow.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'dispute_created_admin',
    payload: notificationPayload
  });

  return {
    disputeId: dispute.publicId,
    status: dispute.status,
    releaseFrozen: true,
    slaDueAt: dispute.slaDueAt
  };
}

async function addDisputeMessage(user, disputeReference, input) {
  const dispute = await Dispute.findOne(idOrPublicIdQuery(disputeReference));

  if (!dispute) {
    throw new AppError('Dispute not found', 404);
  }

  assertMerchantAccess(user, String(dispute.merchantAccountId));

  const message = await DisputeMessage.create({
    disputeId: dispute._id,
    authorUserId: user.id,
    authorRole: user.roles[0],
    body: input.body,
    attachments: input.attachments || undefined
  });

  const [escrow, merchant] = await Promise.all([
    EscrowCase.findById(dispute.escrowCaseId),
    MerchantAccount.findById(dispute.merchantAccountId)
  ]);
  const notificationPayload = {
    merchantDisplayName: merchant?.displayName,
    disputeId: dispute.publicId,
    escrowId: escrow?.publicId || String(dispute.escrowCaseId),
    authorRole: message.authorRole,
    dashboardUrl: `${env.APP_URL}/dashboard/disputes`,
    adminUrl: `${env.APP_URL}/admin/disputes`
  };

  await queueMerchantNotification({
    merchantAccountId: String(dispute.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'dispute_message_added_merchant',
    payload: notificationPayload
  });

  await queueAdminNotification({
    merchantAccountId: String(dispute.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'dispute_message_added_admin',
    payload: notificationPayload
  });

  return message;
}

async function addDisputeEvidence(user, disputeReference, input) {
  const dispute = await Dispute.findOne(idOrPublicIdQuery(disputeReference));

  if (!dispute) {
    throw new AppError('Dispute not found', 404);
  }

  assertMerchantAccess(user, String(dispute.merchantAccountId));

  return EvidenceFile.create({
    disputeId: dispute._id,
    uploadedByUserId: user.id,
    objectKey: input.objectKey,
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: Number(input.sizeBytes),
    description: input.description
  });
}

async function decideDispute(user, disputeReference, input) {
  const dispute = await Dispute.findOne(idOrPublicIdQuery(disputeReference));

  if (!dispute) {
    throw new AppError('Dispute not found', 404);
  }

  const escrow = await EscrowCase.findById(dispute.escrowCaseId);
  const action = input.decision === 'release' ? releaseEscrow : refundEscrow;
  await action(user, escrow.publicId, `Dispute decision: ${input.decision}`);

  dispute.status = input.decision === 'release' ? 'RESOLVED_RELEASE' : 'RESOLVED_REFUND';
  dispute.resolutionNotes = input.resolutionNotes;
  dispute.assignedToUserId = user.id;
  dispute.resolvedAt = new Date();
  await dispute.save();

  const merchant = await MerchantAccount.findById(dispute.merchantAccountId);

  await queueMerchantNotification({
    merchantAccountId: String(dispute.merchantAccountId),
    channel: 'EMAIL',
    templateKey:
      input.decision === 'release'
        ? 'dispute_resolved_release_merchant'
        : 'dispute_resolved_refund_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      disputeId: dispute.publicId,
      escrowId: escrow.publicId || String(escrow._id),
      resolutionNotes: input.resolutionNotes,
      dashboardUrl: `${env.APP_URL}/dashboard/disputes`
    }
  });

  return dispute;
}

async function listDisputes(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  const disputes = await Dispute.find({
    merchantAccountId
  }).sort({ createdAt: -1 });

  return Promise.all(
    disputes.map(async (dispute) => ({
      ...dispute.toObject(),
      escrowCase: await EscrowCase.findById(dispute.escrowCaseId),
      messages: await DisputeMessage.find({ disputeId: dispute._id }).sort({ createdAt: 1 }),
      evidenceFiles: await EvidenceFile.find({ disputeId: dispute._id }).sort({ createdAt: -1 })
    }))
  );
}

module.exports = {
  createDispute,
  addDisputeMessage,
  addDisputeEvidence,
  decideDispute,
  listDisputes
};
