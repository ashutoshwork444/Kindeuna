const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const GatewayTransaction = mongoose.models.GatewayTransaction || mongoose.model('GatewayTransaction',
  applyBase(
    new Schema({
      paymentAttemptId: { type: ObjectId, ref: 'PaymentAttempt', required: true, unique: true, index: true },
      gateway: { type: String, enum: enums.PAYMENT_GATEWAYS, required: true },
      externalTxnId: { type: String, required: true },
      externalReference: String,
      callbackPayload: Mixed,
      lookupPayload: Mixed,
      status: { type: String, enum: enums.GATEWAY_TRANSACTION_STATUSES, default: 'INITIATED' },
      signatureVerified: { type: Boolean, default: false },
      settledAt: Date
    })
  )
);
GatewayTransaction.schema.index({ gateway: 1, externalTxnId: 1 }, { unique: true });

module.exports = GatewayTransaction;
