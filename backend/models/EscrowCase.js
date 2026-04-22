const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const EscrowCase = mongoose.models.EscrowCase || mongoose.model('EscrowCase',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      orderId: { type: ObjectId, ref: 'Order', required: true },
      paymentAttemptId: { type: ObjectId, ref: 'PaymentAttempt', required: true, unique: true, index: true },
      payoutBatchId: { type: ObjectId, ref: 'PayoutBatch' },
      status: { type: String, enum: enums.ESCROW_STATUSES, default: 'CREATED', index: true },
      heldAmount: { type: Number, required: true },
      releasedAmount: { type: Number, default: 0 },
      refundedAmount: { type: Number, default: 0 },
      releaseFrozen: { type: Boolean, default: false },
      settlementDate: Date,
      heldAt: Date,
      releasedAt: Date,
      refundDeadlineAt: Date,
      autoReleaseAt: Date,
      deliveryConfirmedAt: Date,
      statusReason: String,
      metadata: Mixed
    })
  )
);

module.exports = EscrowCase;
