const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const KycProfile = mongoose.models.KycProfile || mongoose.model('KycProfile',
  applyBase(
    new Schema({
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, unique: true, index: true },
      status: { type: String, enum: enums.KYC_STATUSES, default: 'DRAFT' },
      businessPan: String,
      vatNumber: String,
      bankAccountLast4: String,
      bankAccountEncrypted: String,
      metadata: Mixed,
      submittedAt: Date,
      reviewedAt: Date,
      reviewedByUserId: { type: ObjectId, ref: 'User' },
      reviewReason: String
    })
  )
);

module.exports = KycProfile;
