const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const Notification = mongoose.models.Notification || mongoose.model('Notification',
  applyBase(
    new Schema({
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount' },
      userId: { type: ObjectId, ref: 'User' },
      channel: { type: String, enum: enums.NOTIFICATION_CHANNELS, required: true },
      templateKey: { type: String, required: true },
      status: { type: String, enum: enums.NOTIFICATION_STATUSES, default: 'QUEUED' },
      recipient: { type: String, required: true },
      payload: { type: Mixed, required: true },
      subject: String,
      htmlBody: String,
      textBody: String,
      providerMessageId: String,
      attemptCount: { type: Number, default: 0 },
      lastAttemptAt: Date,
      nextAttemptAt: Date,
      errorMessage: String,
      sentAt: Date,
      failedAt: Date,
      readAt: Date
    })
  )
);
Notification.schema.index({ channel: 1, status: 1, nextAttemptAt: 1, createdAt: 1 });
Notification.schema.index({ userId: 1, channel: 1, readAt: 1, createdAt: -1 });

module.exports = Notification;

