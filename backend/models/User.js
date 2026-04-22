const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const User = mongoose.models.User || mongoose.model('User',
  applyBase(
    new Schema({
      email: { type: String, required: true, unique: true, lowercase: true, trim: true },
      passwordHash: { type: String, required: true },
      fullName: { type: String, required: true },
      phone: String,
      primaryRole: { type: String, enum: enums.USER_ROLES, default: 'MERCHANT_ADMIN' },
      isActive: { type: Boolean, default: true },
      emailVerified: { type: Boolean, default: false },
      emailVerificationToken: String,
      passwordResetToken: String,
      passwordResetExpiresAt: Date
    })
  )
);

module.exports = User;
