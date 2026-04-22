const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { User, RefreshToken, MerchantAccount, MerchantMembership, KycProfile } = require('../models');
const { env } = require('../lib/env');
const { AppError } = require('../lib/errors');
const { generatePublicId } = require('../utils/id');
const { normalizeId } = require('../utils/mongo');
const { writeAuditLog } = require('./auditService');
const { queueNotification } = require('./notificationService');

function calculateExpiry(ttl) {
  const match = String(ttl).match(/^(\d+)([mhd])$/);

  if (!match) {
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  }

  const value = Number(match[1]);
  const unit = match[2];
  const multiplier = {
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  }[unit];

  return new Date(Date.now() + value * multiplier);
}

async function loadMemberships(userId) {
  return MerchantMembership.find({
    userId,
    status: 'ACTIVE'
  }).populate('merchantAccountId');
}

async function getUserProfile(userId) {
  const user = await User.findById(userId);

  if (!user) {
    throw new AppError('User not found', 404);
  }

  const memberships = await loadMemberships(user._id);

  return {
    id: String(user._id),
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    primaryRole: user.primaryRole,
    emailVerified: user.emailVerified || false,
    merchantAccounts: memberships.map((membership) => ({
      merchantAccountId: normalizeId(membership.merchantAccountId?._id || membership.merchantAccountId),
      publicId: membership.merchantAccountId?.publicId,
      displayName: membership.merchantAccountId?.displayName,
      role: membership.role,
      status: membership.status
    }))
  };
}

async function issueTokens(user) {
  const memberships = await loadMemberships(user._id);
  const merchantAccountIds = memberships.map((membership) => normalizeId(membership.merchantAccountId?._id || membership.merchantAccountId));
  const roles = [...new Set([user.primaryRole, ...memberships.map((membership) => membership.role)])];

  const payload = {
    sub: String(user._id),
    email: user.email,
    merchantAccountIds,
    roles
  };

  const accessToken = jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL
  });

  const refreshToken = crypto.randomBytes(48).toString('base64url');
  const refreshTokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');

  await RefreshToken.create({
    userId: user._id,
    tokenHash: refreshTokenHash,
    expiresAt: calculateExpiry(env.JWT_REFRESH_TTL)
  });

  return {
    accessToken,
    refreshToken,
    user: await getUserProfile(user._id)
  };
}

async function register(input) {
  const existing = await User.findOne({
    email: input.email.toLowerCase()
  });

  if (existing) {
    throw new AppError('User already exists', 409);
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const emailVerificationToken = crypto.randomBytes(32).toString('hex');

  const user = await User.create({
    email: input.email.toLowerCase(),
    passwordHash,
    fullName: input.fullName,
    phone: input.phone,
    primaryRole: 'MERCHANT_ADMIN',
    emailVerified: false,
    emailVerificationToken
  });

  const merchant = await MerchantAccount.create({
    publicId: generatePublicId('mrc'),
    legalName: input.merchantLegalName || input.fullName,
    displayName: input.merchantLegalName || input.fullName,
    email: input.email.toLowerCase(),
    phone: input.phone,
    createdByUserId: user._id
  });

  await MerchantMembership.create({
    userId: user._id,
    merchantAccountId: merchant._id,
    role: 'MERCHANT_ADMIN',
    status: 'ACTIVE'
  });

  await KycProfile.create({
    merchantAccountId: merchant._id,
    metadata: {}
  });

  await writeAuditLog({
    actorUserId: String(user._id),
    merchantAccountId: String(merchant._id),
    action: 'auth.register',
    entityType: 'user',
    entityId: String(user._id),
    metadata: {
      email: user.email,
      merchantAccountId: String(merchant._id)
    }
  });

  await queueNotification({
    merchantAccountId: String(merchant._id),
    userId: String(user._id),
    channel: 'EMAIL',
    templateKey: 'merchant_welcome',
    recipient: user.email,
    payload: {
      fullName: user.fullName,
      email: user.email,
      merchantDisplayName: merchant.displayName,
      loginUrl: `${env.APP_URL}/login`
    }
  });

  // Queue email verification
  await queueNotification({
    merchantAccountId: String(merchant._id),
    userId: String(user._id),
    channel: 'EMAIL',
    templateKey: 'email_verification',
    recipient: user.email,
    payload: {
      fullName: user.fullName,
      verificationUrl: `${env.API_URL || env.APP_URL}/v1/auth/verify-email?token=${emailVerificationToken}`
    }
  });

  return issueTokens(user);
}

async function login(input) {
  const user = await User.findOne({
    email: input.email.toLowerCase()
  });

  if (!user) {
    throw new AppError('Invalid credentials', 401);
  }

  const validPassword = await bcrypt.compare(input.password, user.passwordHash);

  if (!validPassword) {
    throw new AppError('Invalid credentials', 401);
  }

  return issueTokens(user);
}

async function refresh(refreshToken) {
  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const tokenRecord = await RefreshToken.findOne({
    tokenHash
  });

  if (!tokenRecord || tokenRecord.revokedAt || tokenRecord.expiresAt < new Date()) {
    throw new AppError('Refresh token expired', 401);
  }

  tokenRecord.revokedAt = new Date();
  await tokenRecord.save();

  const user = await User.findById(tokenRecord.userId);

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return issueTokens(user);
}

async function logout(refreshToken) {
  const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
  const tokenRecord = await RefreshToken.findOne({ tokenHash });

  if (tokenRecord && !tokenRecord.revokedAt) {
    tokenRecord.revokedAt = new Date();
    await tokenRecord.save();
  }

  return { success: true };
}

async function updateProfile(userId, updates) {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User not found', 404);

  if (updates.fullName) user.fullName = updates.fullName;
  if (updates.phone !== undefined) user.phone = updates.phone;
  await user.save();

  return getUserProfile(userId);
}

async function changePassword(userId, currentPassword, newPassword) {
  const user = await User.findById(userId);
  if (!user) throw new AppError('User not found', 404);

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) throw new AppError('Current password is incorrect', 400);

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  await user.save();

  // Revoke all existing refresh tokens for security
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { revokedAt: new Date() }
  );

  return { success: true };
}

async function forgotPassword(email) {
  const user = await User.findOne({ email: email.toLowerCase() });
  // Always return success to prevent email enumeration
  if (!user) return { success: true };

  const resetToken = crypto.randomBytes(32).toString('hex');
  const resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');

  user.passwordResetToken = resetTokenHash;
  user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
  await user.save();

  await queueNotification({
    userId: String(user._id),
    channel: 'EMAIL',
    templateKey: 'password_reset',
    recipient: user.email,
    payload: {
      fullName: user.fullName,
      resetUrl: `${env.APP_URL}/reset-password?token=${resetToken}`
    }
  });

  return { success: true };
}

async function resetPassword(token, newPassword) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const user = await User.findOne({
    passwordResetToken: tokenHash,
    passwordResetExpiresAt: { $gt: new Date() }
  });

  if (!user) throw new AppError('Invalid or expired reset token', 400);

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.passwordResetToken = undefined;
  user.passwordResetExpiresAt = undefined;
  await user.save();

  // Revoke all refresh tokens
  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { revokedAt: new Date() }
  );

  return { success: true };
}

async function verifyEmail(token) {
  const user = await User.findOne({ emailVerificationToken: token });
  if (!user) throw new AppError('Invalid verification token', 400);

  user.emailVerified = true;
  user.emailVerificationToken = undefined;
  await user.save();

  return { success: true };
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getUserProfile,
  updateProfile,
  changePassword,
  forgotPassword,
  resetPassword,
  verifyEmail
};
