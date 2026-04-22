const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const MerchantAccount = mongoose.models.MerchantAccount || mongoose.model('MerchantAccount',
  applyBase(
    new Schema({
      publicId: { type: String, required: true, unique: true, index: true },
      legalName: { type: String, required: true },
      displayName: { type: String, required: true },
      status: { type: String, enum: enums.MERCHANT_STATUSES, default: 'PENDING' },
      settlementStatus: { type: String, enum: enums.SETTLEMENT_STATUSES, default: 'PENDING' },
      baseCurrency: { type: String, default: 'NPR' },
      countryCode: { type: String, default: 'NP' },
      email: { type: String, required: true, lowercase: true },
      phone: String,
      websiteUrl: String,
      kycTier: { type: String, default: 'T0' },
      liveMode: { type: Boolean, default: false },
      createdByUserId: { type: ObjectId, ref: 'User', required: true }
    })
  )
);

module.exports = MerchantAccount;
