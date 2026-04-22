const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const PayLinkToken = mongoose.models.PayLinkToken || mongoose.model('PayLinkToken',
  applyBase(
    new Schema({
      payRequestId: { type: ObjectId, ref: 'PayRequest', required: true, index: true },
      version: { type: Number, required: true },
      tokenHash: { type: String, required: true, unique: true },
      status: { type: String, enum: enums.PAY_LINK_STATUSES, default: 'ACTIVE' },
      expiresAt: { type: Date, required: true },
      consumedAt: Date,
      invalidatedAt: Date,
      lastOpenedAt: Date
    })
  )
);
PayLinkToken.schema.index({ payRequestId: 1, version: 1 }, { unique: true });

module.exports = PayLinkToken;
