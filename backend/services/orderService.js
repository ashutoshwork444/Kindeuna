const { Order } = require('../models');
const { AppError } = require('../lib/errors');
const { generatePublicId } = require('../utils/id');
const { toMoneyUnit } = require('../utils/money');
const { assertMerchantAccess } = require('../utils/access');
const { idOrPublicIdQuery } = require('../utils/mongo');
const { writeAuditLog } = require('./auditService');

async function createOrder(user, input) {
  assertMerchantAccess(user, input.merchantAccountId);

  const duplicate = await Order.findOne({
    merchantAccountId: input.merchantAccountId,
    externalOrderId: input.externalOrderId
  });

  if (duplicate) {
    throw new AppError('Duplicate external order id for merchant', 409);
  }

  const order = await Order.create({
    publicId: generatePublicId('ord'),
    merchantAccountId: input.merchantAccountId,
    externalOrderId: input.externalOrderId,
    buyerName: input.buyerName,
    buyerEmail: input.buyerEmail,
    buyerPhone: input.buyerPhone,
    totalAmount: toMoneyUnit(input.totalAmount),
    currency: input.currency || 'NPR',
    shippingAddress: input.shippingAddress || undefined,
    metadata: input.metadata || undefined,
    items: input.items.map((item) => ({
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitAmount: toMoneyUnit(item.unitAmount),
      totalAmount: toMoneyUnit(item.totalAmount || item.unitAmount * item.quantity),
      metadata: item.metadata || undefined
    }))
  });

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: input.merchantAccountId,
    action: 'order.created',
    entityType: 'order',
    entityId: String(order._id),
    metadata: {
      externalOrderId: input.externalOrderId
    }
  });

  return order;
}

async function listOrders(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  return Order.find({
    merchantAccountId
  }).sort({ createdAt: -1 });
}

async function getOrder(user, reference) {
  const order = await Order.findOne(idOrPublicIdQuery(reference));

  if (!order) {
    throw new AppError('Order not found', 404);
  }

  assertMerchantAccess(user, String(order.merchantAccountId));
  return order;
}

async function updateOrder(user, reference, updates) {
  const order = await Order.findOne(idOrPublicIdQuery(reference));
  if (!order) throw new AppError('Order not found', 404);
  assertMerchantAccess(user, String(order.merchantAccountId));

  if (!['DRAFT', 'OPEN'].includes(order.status)) {
    throw new AppError('Only DRAFT or OPEN orders can be edited', 409);
  }

  if (updates.buyerName) order.buyerName = updates.buyerName;
  if (updates.buyerEmail !== undefined) order.buyerEmail = updates.buyerEmail;
  if (updates.buyerPhone !== undefined) order.buyerPhone = updates.buyerPhone;
  if (updates.totalAmount) order.totalAmount = toMoneyUnit(updates.totalAmount);
  if (updates.shippingAddress) order.shippingAddress = updates.shippingAddress;
  if (updates.metadata) order.metadata = updates.metadata;
  if (updates.items?.length) {
    order.items = updates.items.map((item) => ({
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitAmount: toMoneyUnit(item.unitAmount),
      totalAmount: toMoneyUnit(item.totalAmount || item.unitAmount * item.quantity),
      metadata: item.metadata || undefined
    }));
  }

  await order.save();

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(order.merchantAccountId),
    action: 'order.updated',
    entityType: 'order',
    entityId: String(order._id)
  });

  return order;
}

async function cancelOrder(user, reference) {
  const order = await Order.findOne(idOrPublicIdQuery(reference));
  if (!order) throw new AppError('Order not found', 404);
  assertMerchantAccess(user, String(order.merchantAccountId));

  if (['CANCELLED', 'REFUNDED', 'DELIVERED'].includes(order.status)) {
    throw new AppError(`Cannot cancel an order with status ${order.status}`, 409);
  }

  order.status = 'CANCELLED';
  await order.save();

  await writeAuditLog({
    actorUserId: user.id,
    merchantAccountId: String(order.merchantAccountId),
    action: 'order.cancelled',
    entityType: 'order',
    entityId: String(order._id)
  });

  return order;
}

module.exports = {
  createOrder,
  listOrders,
  getOrder,
  updateOrder,
  cancelOrder
};
