const { KycProfile, MerchantAccount } = require('../models');
const { AppError } = require('../lib/errors');
const { assertMerchantAccess } = require('../utils/access');
const { encryptValue } = require('../utils/encryption');
const { writeAuditLog } = require('./auditService');
const { queueAdminNotification, queueMerchantNotification } = require('./notificationService');
const { env } = require('../lib/env');

async function upsertSubmission(user, input) {
  assertMerchantAccess(user, input.merchantAccountId);

  const profile = await KycProfile.findOneAndUpdate(
    { merchantAccountId: input.merchantAccountId },
    {
      merchantAccountId: input.merchantAccountId,
      businessPan: input.businessPan,
      vatNumber: input.vatNumber,
      bankAccountLast4: input.bankAccountLast4,
      bankAccountEncrypted: encryptValue(input.bankAccountNumber),
      metadata: {
        businessAddress: input.businessAddress,
        directors: input.directors,
        documentObjectKeys: input.documentObjectKeys
      }
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: input.merchantAccountId,
    action: 'kyc.saved',
    entityType: 'kyc_profile',
    entityId: String(profile._id)
  });

  return profile;
}

async function submitKyc(user, profileId) {
  const profile = await KycProfile.findById(profileId);

  if (!profile) {
    throw new AppError('KYC profile not found', 404);
  }

  assertMerchantAccess(user, String(profile.merchantAccountId));

  profile.status = 'SUBMITTED';
  profile.submittedAt = new Date();
  await profile.save();

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(profile.merchantAccountId),
    action: 'kyc.submitted',
    entityType: 'kyc_profile',
    entityId: String(profile._id)
  });

  const merchant = await MerchantAccount.findById(profile.merchantAccountId);

  await queueAdminNotification({
    merchantAccountId: String(profile.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'kyc_submitted_admin',
    payload: {
      merchantDisplayName: merchant?.displayName,
      merchantEmail: merchant?.email,
      submittedBy: user.fullName || user.email,
      adminUrl: `${env.APP_URL}/admin/kyc`
    }
  });

  return profile;
}

async function reviewKyc(reviewer, profileId, input) {
  const profile = await KycProfile.findById(profileId);

  if (!profile) {
    throw new AppError('KYC profile not found', 404);
  }

  profile.status = input.approved ? 'APPROVED' : 'NEEDS_INFO';
  profile.reviewedAt = new Date();
  profile.reviewedByUserId = reviewer.id;
  profile.reviewReason = input.reviewReason;
  await profile.save();

  const merchant = await MerchantAccount.findByIdAndUpdate(profile.merchantAccountId, {
    status: input.approved ? 'ACTIVE' : 'PENDING',
    settlementStatus: input.approved ? 'ENABLED' : 'REVIEW',
    kycTier: input.approved ? 'T1' : 'T0'
  }, {
    new: true
  });

  await writeAuditLog({
    actorUserId: reviewer.id,
    merchantAccountId: String(profile.merchantAccountId),
    action: input.approved ? 'kyc.approved' : 'kyc.needs_info',
    entityType: 'kyc_profile',
    entityId: String(profile._id),
    metadata: {
      reviewReason: input.reviewReason
    }
  });

  await queueMerchantNotification({
    merchantAccountId: String(profile.merchantAccountId),
    channel: 'EMAIL',
    templateKey: input.approved ? 'kyc_approved_merchant' : 'kyc_needs_info_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      kycTier: merchant?.kycTier,
      reviewReason: input.reviewReason,
      dashboardUrl: `${env.APP_URL}/dashboard/kyc`
    }
  });

  return profile;
}

async function getCurrentProfile(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  const profile = await KycProfile.findOne({
    merchantAccountId
  });

  if (!profile) {
    throw new AppError('KYC profile not found', 404);
  }

  return profile;
}

module.exports = {
  upsertSubmission,
  submitKyc,
  reviewKyc,
  getCurrentProfile
};
