const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const Order = mongoose.models.Order || mongoose.model('Order',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      externalOrderId: { type: String, required: true },
      status: { type: String, enum: enums.ORDER_STATUSES, default: 'OPEN' },
      fulfillmentStatus: { type: String, enum: enums.FULFILLMENT_STATUSES, default: 'PENDING' },
      buyerName: { type: String, required: true },
      buyerEmail: String,
      buyerPhone: String,
      currency: { type: String, default: 'NPR' },
      totalAmount: { type: Number, required: true },
      shippingAddress: Mixed,
      metadata: Mixed,
      items: { type: [orderItemSchema], default: [] }
    })
  )
);
Order.schema.index({ merchantAccountId: 1, externalOrderId: 1 }, { unique: true });

module.exports = Order;
