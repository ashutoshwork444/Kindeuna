const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const WebhookEvent = mongoose.models.WebhookEvent || mongoose.model('WebhookEvent',
  applyBase(
    new Schema({
      gateway: { type: String, enum: enums.PAYMENT_GATEWAYS, required: true },
      externalEventId: String,
      idempotencyKey: { type: String, unique: true, sparse: true },
      payload: { type: Mixed, required: true },
      signatureVerified: { type: Boolean, default: false },
      processingStatus: { type: String, enum: enums.WEBHOOK_PROCESSING_STATUSES, default: 'RECEIVED' },
      errorMessage: String,
      processedAt: Date
    })
  )
);

module.exports = WebhookEvent;
