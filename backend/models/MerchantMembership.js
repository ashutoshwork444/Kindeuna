const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const MerchantMembership = mongoose.models.MerchantMembership || mongoose.model('MerchantMembership',
  applyBase(
    new Schema({
      userId: { type: ObjectId, ref: 'User', required: true, index: true },
      merchantAccountId: { type: ObjectId, ref: 'MerchantAccount', required: true, index: true },
      role: { type: String, enum: enums.MERCHANT_MEMBERSHIP_ROLES, required: true },
      status: { type: String, enum: enums.MEMBERSHIP_STATUSES, default: 'ACTIVE' }
    })
  )
);
MerchantMembership.schema.index({ userId: 1, merchantAccountId: 1, role: 1 }, { unique: true });

module.exports = MerchantMembership;
