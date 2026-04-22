const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const AuditLog = mongoose.models.AuditLog || mongoose.model('AuditLog',
  applyBase(
    new Schema({
      actorUserId: { type: ObjectId, ref: 'User' },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount' },
      action: { type: String, required: true },
      entityType: { type: String, required: true, index: true },
      entityId: { type: String, required: true, index: true },
      metadata: Mixed,
      hashChain: String
    })
  )
);
AuditLog.schema.index({ entityType: 1, entityId: 1, createdAt: 1 });

module.exports = AuditLog;
