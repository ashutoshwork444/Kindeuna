const { mongoose } = require('../lib/mongoose');
const { Order, EscrowCase, PayRequest, Dispute, PaymentAttempt, GatewayTransaction, PayoutBatch } = require('../models');
const { assertMerchantAccess } = require('../utils/access');
const { getPagination } = require('../utils/paginate');

async function sumField(Model, match, field) {
  const normalizedMatch = { ...match };
  if (normalizedMatch.merchantAccountId && mongoose.isValidObjectId(normalizedMatch.merchantAccountId)) {
    normalizedMatch.merchantAccountId = new mongoose.Types.ObjectId(normalizedMatch.merchantAccountId);
  }

  const result = await Model.aggregate([
    { $match: normalizedMatch },
    { $group: { _id: null, total: { $sum: `$${field}` } } }
  ]);

  return result[0]?.total || 0;
}

function buildDateFilter(startDate, endDate, field = 'createdAt') {
  const filter = {};
  if (startDate) filter[field] = { ...filter[field], $gte: new Date(startDate) };
  if (endDate) filter[field] = { ...filter[field], $lte: new Date(endDate) };
  return filter;
}

async function getSummary(user, merchantAccountId, query = {}) {
  assertMerchantAccess(user, merchantAccountId);

  const dateFilter = buildDateFilter(query.startDate, query.endDate);
  const orderMatch = { merchantAccountId, status: { $in: ['PAID', 'SHIPPED', 'DELIVERED', 'REFUNDED'] }, ...dateFilter };
  const escrowHeldMatch = { merchantAccountId, status: { $in: ['HELD', 'RELEASE_PENDING', 'DISPUTED'] }, ...dateFilter };
  const escrowReleasedMatch = { merchantAccountId, status: 'RELEASED', ...dateFilter };

  const [gmv, orderCount, heldBalance, releasedBalance, activePayRequests, disputesOpen] = await Promise.all([
    sumField(Order, orderMatch, 'totalAmount'),
    Order.countDocuments(orderMatch),
    sumField(EscrowCase, escrowHeldMatch, 'heldAmount'),
    sumField(EscrowCase, escrowReleasedMatch, 'releasedAmount'),
    PayRequest.countDocuments({ merchantAccountId, status: 'ACTIVE' }),
    Dispute.countDocuments({ merchantAccountId, status: { $in: ['OPEN', 'AWAITING_BUYER', 'AWAITING_SELLER', 'MEDIATION', 'ESCALATED'] } })
  ]);

  return {
    gmv,
    orderCount,
    heldBalance,
    releasedBalance,
    activePayRequests,
    disputesOpen
  };
}

async function listTransactions(user, merchantAccountId, query) {
  assertMerchantAccess(user, merchantAccountId);
  const { skip, take, page, pageSize } = getPagination(query);
  const dateFilter = buildDateFilter(query.startDate, query.endDate, 'initiatedAt');

  const match = { merchantAccountId, ...dateFilter };

  const [items, total] = await Promise.all([
    PaymentAttempt.find(match)
      .sort({ initiatedAt: -1 })
      .skip(skip)
      .limit(take),
    PaymentAttempt.countDocuments(match)
  ]);

  const hydrated = await Promise.all(
    items.map(async (item) => ({
      ...item.toObject(),
      order: await Order.findById(item.orderId),
      payRequest: item.payRequestId ? await PayRequest.findById(item.payRequestId) : null,
      gatewayTransaction: await GatewayTransaction.findOne({ paymentAttemptId: item._id }),
      escrowCase: await EscrowCase.findOne({ paymentAttemptId: item._id })
    }))
  );

  return {
    items: hydrated,
    pagination: {
      page,
      pageSize,
      total
    }
  };
}

async function exportTransactionsCsv(user, merchantAccountId, query = {}) {
  assertMerchantAccess(user, merchantAccountId);
  const dateFilter = buildDateFilter(query.startDate, query.endDate, 'initiatedAt');
  const match = { merchantAccountId, ...dateFilter };

  const items = await PaymentAttempt.find(match).sort({ initiatedAt: -1 }).limit(5000);

  const rows = await Promise.all(
    items.map(async (item) => {
      const order = await Order.findById(item.orderId);
      return {
        id: item.publicId || String(item._id),
        status: item.status,
        gateway: item.gateway,
        amount: item.amount,
        currency: item.currency,
        payerName: item.payerName || '',
        orderReference: order?.publicId || order?.externalOrderId || '',
        buyerName: order?.buyerName || '',
        initiatedAt: item.initiatedAt ? new Date(item.initiatedAt).toISOString() : '',
        confirmedAt: item.confirmedAt ? new Date(item.confirmedAt).toISOString() : ''
      };
    })
  );

  const headers = ['id', 'status', 'gateway', 'amount', 'currency', 'payerName', 'orderReference', 'buyerName', 'initiatedAt', 'confirmedAt'];
  const csvLines = [
    headers.join(','),
    ...rows.map(row => headers.map(h => `"${String(row[h] || '').replace(/"/g, '""')}"`).join(','))
  ];

  return csvLines.join('\n');
}

async function listPayouts(user, merchantAccountId) {
  assertMerchantAccess(user, merchantAccountId);

  return PayoutBatch.find({
    merchantAccountId
  }).sort({ scheduledAt: -1 });
}

module.exports = {
  getSummary,
  listTransactions,
  exportTransactionsCsv,
  listPayouts
};
