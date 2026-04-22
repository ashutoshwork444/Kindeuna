const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const PayRequest = mongoose.models.PayRequest || mongoose.model('PayRequest',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      orderId: { type: ObjectId, ref: 'Order', required: true, index: true },
      createdByUserId: { type: ObjectId, ref: 'User' },
      payerName: { type: String, required: true },
      payerEmail: { type: String, required: true },
      payerPhone: { type: String, required: true },
      relationship: { type: String, required: true },
      amountSnapshot: { type: Number, required: true },
      currency: { type: String, default: 'NPR' },
      currentTokenVersion: { type: Number, default: 1 },
      status: { type: String, enum: enums.PAY_REQUEST_STATUSES, default: 'ACTIVE' },
      useEscrow: { type: Boolean, default: true },
      expiresAt: { type: Date, required: true },
      paidAt: Date,
      cancelledAt: Date,
      metadata: Mixed
    })
  )
);

module.exports = PayRequest;
