const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const OutboxEvent = mongoose.models.OutboxEvent || mongoose.model('OutboxEvent',
  applyBase(
    new Schema({
      aggregateType: { type: String, required: true },
      aggregateId: { type: String, required: true },
      eventType: { type: String, required: true },
      payload: { type: Mixed, required: true },
      status: { type: String, enum: enums.OUTBOX_STATUSES, default: 'PENDING' },
      availableAt: { type: Date, default: Date.now },
      processedAt: Date
    })
  )
);
OutboxEvent.schema.index({ status: 1, availableAt: 1 });

module.exports = OutboxEvent;
