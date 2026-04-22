const { MerchantAccount, MerchantMembership, KycProfile } = require('../models');
const { generatePublicId } = require('../utils/id');
const { writeAuditLog } = require('./auditService');

async function createMerchantAccount(userId, input) {
  const merchant = await MerchantAccount.create({
    publicId: generatePublicId('mrc'),
    legalName: input.legalName,
    displayName: input.displayName,
    email: input.email.toLowerCase(),
    phone: input.phone,
    websiteUrl: input.websiteUrl,
    createdByUserId: userId
  });

  await MerchantMembership.create({
    userId,
    merchantAccountId: merchant._id,
    role: 'MERCHANT_ADMIN',
    status: 'ACTIVE'
  });

  await KycProfile.create({
    merchantAccountId: merchant._id,
    metadata: {}
  });

  await writeAuditLog({
    actorUserId: userId,
    merchantAccountId: String(merchant._id),
    action: 'merchant.created',
    entityType: 'merchant_account',
    entityId: String(merchant._id)
  });

  return merchant;
}

async function listMerchantAccountsForUser(userId) {
  return MerchantMembership.find({
    userId,
    status: 'ACTIVE'
  })
    .sort({ createdAt: -1 })
    .populate('merchantAccountId');
}

module.exports = {
  createMerchantAccount,
  listMerchantAccountsForUser
};
