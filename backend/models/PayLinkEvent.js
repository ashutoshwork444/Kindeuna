const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const PayLinkEvent = mongoose.models.PayLinkEvent || mongoose.model('PayLinkEvent',
  applyBase(
    new Schema({
      payRequestId: { type: ObjectId, ref: 'PayRequest', required: true, index: true },
      payLinkTokenId: { type: ObjectId, ref: 'PayLinkToken' },
      eventType: { type: String, enum: enums.PAY_LINK_EVENT_TYPES, required: true },
      ipAddress: String,
      userAgent: String,
      fingerprint: String,
      metadata: Mixed
    })
  )
);

module.exports = PayLinkEvent;
