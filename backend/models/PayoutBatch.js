const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const PayoutBatch = mongoose.models.PayoutBatch || mongoose.model('PayoutBatch',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      status: { type: String, enum: enums.PAYOUT_STATUSES, default: 'SCHEDULED' },
      totalAmount: { type: Number, required: true },
      currency: { type: String, default: 'NPR' },
      settlementReference: String,
      metadata: Mixed,
      scheduledAt: { type: Date, required: true },
      executedAt: Date,
      items: { type: [payoutItemSchema], default: [] }
    })
  )
);

module.exports = PayoutBatch;
