const { PayRequest, PayLinkToken, PayLinkEvent, Order } = require('../models');
const { env } = require('../lib/env');
const { AppError } = require('../lib/errors');
const { assertMerchantAccess } = require('../utils/access');
const { generatePublicId, generateSecureToken, hashToken } = require('../utils/id');
const { idOrPublicIdQuery, normalizeId } = require('../utils/mongo');
const { queueNotification } = require('./notificationService');
const { writeAuditLog } = require('./auditService');

async function loadPayRequestBundle(payRequestId) {
  const payRequest = await PayRequest.findById(payRequestId);

  if (!payRequest) {
    throw new AppError('Pay request not found', 404);
  }

  const order = await Order.findById(payRequest.orderId);

  return { payRequest, order };
}

async function createPayRequest(user, input) {
  assertMerchantAccess(user, input.merchantAccountId);

  const order = await Order.findOne({
    _id: input.orderId,
    merchantAccountId: input.merchantAccountId
  });

  if (!order) {
    throw new AppError('Order not found for merchant', 404);
  }

  const { token, hash } = generateSecureToken('plink');
  const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60 * 1000);

  const payRequest = await PayRequest.create({
    publicId: generatePublicId('prq'),
    merchantAccountId: input.merchantAccountId,
    orderId: order._id,
    createdByUserId: user.id,
    payerName: input.payer.name,
    payerEmail: input.payer.email,
    payerPhone: input.payer.phone,
    relationship: input.relationship,
    amountSnapshot: order.totalAmount,
    currency: order.currency,
    useEscrow: input.useEscrow,
    expiresAt
  });

  await PayLinkToken.create({
    payRequestId: payRequest._id,
    version: 1,
    tokenHash: hash,
    expiresAt
  });

  await PayLinkEvent.create({
    payRequestId: payRequest._id,
    eventType: 'CREATED'
  });

  const notificationPayload = {
    payRequestId: payRequest.publicId,
    payerName: input.payer.name,
    publicUrl: `${env.APP_URL}/r/${token}`,
    expiresAt: expiresAt.toISOString(),
    amount: order.totalAmount,
    currency: order.currency,
    orderReference: order.publicId || order.externalOrderId
  };

  await queueNotification({
    merchantAccountId: input.merchantAccountId,
    channel: 'EMAIL',
    templateKey: 'pay_request_created',
    recipient: input.payer.email,
    payload: notificationPayload
  });

  if (input.payer.phone) {
    await queueNotification({
      merchantAccountId: input.merchantAccountId,
      channel: 'SMS',
      templateKey: 'pay_request_created',
      recipient: input.payer.phone,
      payload: notificationPayload
    });
  }

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: input.merchantAccountId,
    action: 'pay_request.created',
    entityType: 'pay_request',
    entityId: String(payRequest._id),
    metadata: {
      orderId: String(order._id),
      expiresAt: expiresAt.toISOString()
    }
  });

  return {
    payRequestId: payRequest.publicId,
    publicUrl: `${env.APP_URL}/r/${token}`,
    status: payRequest.status,
    expiresAt,
    order
  };
}

async function resendPayRequest(user, payRequestReference) {
  const payRequest = await PayRequest.findOne(idOrPublicIdQuery(payRequestReference));

  if (!payRequest) {
    throw new AppError('Pay request not found', 404);
  }

  assertMerchantAccess(user, String(payRequest.merchantAccountId));

  const nextVersion = payRequest.currentTokenVersion + 1;
  const { token, hash } = generateSecureToken('plink');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await PayLinkToken.updateMany(
    {
      payRequestId: payRequest._id,
      status: 'ACTIVE'
    },
    {
      status: 'CANCELLED',
      invalidatedAt: new Date()
    }
  );

  payRequest.currentTokenVersion = nextVersion;
  payRequest.status = 'ACTIVE';
  payRequest.expiresAt = expiresAt;
  await payRequest.save();

  await PayLinkToken.create({
    payRequestId: payRequest._id,
    version: nextVersion,
    tokenHash: hash,
    expiresAt
  });

  await PayLinkEvent.create({
    payRequestId: payRequest._id,
    eventType: 'REGENERATED'
  });

  const order = await Order.findById(payRequest.orderId);

  const notificationPayload = {
    payRequestId: payRequest.publicId,
    payerName: payRequest.payerName,
    publicUrl: `${env.APP_URL}/r/${token}`,
    expiresAt: expiresAt.toISOString(),
    amount: payRequest.amountSnapshot,
    currency: payRequest.currency,
    orderReference: order?.publicId || order?.externalOrderId || String(payRequest.orderId)
  };

  await queueNotification({
    merchantAccountId: String(payRequest.merchantAccountId),
    userId: user.id,
    channel: 'EMAIL',
    templateKey: 'pay_request_regenerated',
    recipient: payRequest.payerEmail,
    payload: notificationPayload
  });

  if (payRequest.payerPhone) {
    await queueNotification({
      merchantAccountId: String(payRequest.merchantAccountId),
      userId: user.id,
      channel: 'SMS',
      templateKey: 'pay_request_regenerated',
      recipient: payRequest.payerPhone,
      payload: notificationPayload
    });
  }

  return {
    payRequestId: payRequest.publicId,
    publicUrl: `${env.APP_URL}/r/${token}`,
    expiresAt
  };
}

async function resolvePayLinkToken(token) {
  const tokenHash = hashToken(token);
  const payLinkToken = await PayLinkToken.findOne({ tokenHash });

  if (!payLinkToken) {
    throw new AppError('Pay link not found', 404);
  }

  if (payLinkToken.status === 'CANCELLED') {
    throw new AppError('Pay link has been invalidated', 410);
  }

  const { payRequest, order } = await loadPayRequestBundle(payLinkToken.payRequestId);

  if (payLinkToken.status === 'PAID' || payRequest.status === 'PAID') {
    throw new AppError('Pay link is already paid', 409);
  }

  if (payLinkToken.expiresAt < new Date()) {
    payLinkToken.status = 'EXPIRED';
    await payLinkToken.save();
    payRequest.status = 'EXPIRED';
    await payRequest.save();
    throw new AppError('Pay link has expired', 410);
  }

  return {
    id: String(payLinkToken._id),
    payRequestId: String(payRequest._id),
    status: payLinkToken.status,
    expiresAt: payLinkToken.expiresAt,
    payRequest,
    order
  };
}

async function getPublicPayLink(token, context) {
  const payLinkToken = await resolvePayLinkToken(token);

  await PayLinkToken.findByIdAndUpdate(payLinkToken.id, {
    lastOpenedAt: new Date()
  });

  await PayLinkEvent.create({
    payRequestId: payLinkToken.payRequestId,
    payLinkTokenId: payLinkToken.id,
    eventType: 'VIEWED',
    ipAddress: context.ipAddress,
    userAgent: context.userAgent,
    fingerprint: context.fingerprint
  });

  return {
    tokenStatus: payLinkToken.status,
    payRequestId: payLinkToken.payRequest.publicId,
    merchantAccountId: normalizeId(payLinkToken.payRequest.merchantAccountId),
    amount: payLinkToken.payRequest.amountSnapshot,
    currency: payLinkToken.payRequest.currency,
    payerName: payLinkToken.payRequest.payerName,
    payerEmail: payLinkToken.payRequest.payerEmail,
    payerPhone: payLinkToken.payRequest.payerPhone,
    relationship: payLinkToken.payRequest.relationship,
    expiresAt: payLinkToken.expiresAt,
    order: payLinkToken.order
  };
}

async function listPayRequests(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  const payRequests = await PayRequest.find({
    merchantAccountId
  }).sort({ createdAt: -1 });

  return Promise.all(
    payRequests.map(async (payRequest) => ({
      ...payRequest.toObject(),
      order: await Order.findById(payRequest.orderId)
    }))
  );
}

module.exports = {
  createPayRequest,
  resendPayRequest,
  resolvePayLinkToken,
  getPublicPayLink,
  listPayRequests
};
