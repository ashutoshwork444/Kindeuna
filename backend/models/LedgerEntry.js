const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const LedgerEntry = mongoose.models.LedgerEntry || mongoose.model('LedgerEntry',
  applyBase(
    new Schema({
      ledgerAccountId: { type: ObjectId, ref: 'LedgerAccount', required: true, index: true },
      escrowCaseId: { type: ObjectId, ref: 'EscrowCase', index: true },
      paymentAttemptId: { type: ObjectId, ref: 'PaymentAttempt', index: true },
      payoutBatchId: { type: ObjectId, ref: 'PayoutBatch', index: true },
      entryGroupId: { type: String, required: true, index: true },
      direction: { type: String, enum: enums.LEDGER_DIRECTIONS, required: true },
      amount: { type: Number, required: true },
      currency: { type: String, default: 'NPR' },
      description: { type: String, required: true },
      metadata: Mixed,
      occurredAt: { type: Date, default: Date.now }
    })
  )
);

module.exports = LedgerEntry;
