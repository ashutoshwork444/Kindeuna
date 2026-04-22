const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const PaymentAttempt = mongoose.models.PaymentAttempt || mongoose.model('PaymentAttempt',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      orderId: { type: ObjectId, ref: 'Order', required: true, index: true },
      payRequestId: { type: ObjectId, ref: 'PayRequest' },
      gateway: { type: String, enum: enums.PAYMENT_GATEWAYS, required: true },
      status: { type: String, enum: enums.PAYMENT_ATTEMPT_STATUSES, default: 'PENDING', index: true },
      amount: { type: Number, required: true },
      currency: { type: String, default: 'NPR' },
      idempotencyKey: { type: String, required: true, unique: true },
      payerName: { type: String, required: true },
      payerEmail: String,
      payerPhone: String,
      providerSessionId: String,
      providerRedirectUrl: String,
      riskScore: { type: Number, default: 0 },
      statusReason: String,
      metadata: Mixed,
      initiatedAt: { type: Date, default: Date.now },
      confirmedAt: Date,
      failedAt: Date
    })
  )
);

module.exports = PaymentAttempt;
