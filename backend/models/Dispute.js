const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const Dispute = mongoose.models.Dispute || mongoose.model('Dispute',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      escrowCaseId: { type: ObjectId, ref: 'EscrowCase', required: true, unique: true, index: true },
      status: { type: String, enum: enums.DISPUTE_STATUSES, default: 'OPEN', index: true },
      reasonCode: { type: String, required: true },
      description: { type: String, required: true },
      resolutionNotes: String,
      openedByUserId: { type: ObjectId, ref: 'User' },
      assignedToUserId: { type: ObjectId, ref: 'User' },
      slaDueAt: { type: Date, required: true },
      resolvedAt: Date,
      metadata: Mixed
    })
  )
);

module.exports = Dispute;
