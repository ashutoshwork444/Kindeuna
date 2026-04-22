const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const LedgerAccount = mongoose.models.LedgerAccount || mongoose.model('LedgerAccount',
  applyBase(
    new Schema({
      code: { type: String, required: true, unique: true, index: true },
      name: { type: String, required: true },
      type: { type: String, enum: enums.LEDGER_ACCOUNT_TYPES, required: true }
    })
  )
);

module.exports = LedgerAccount;
