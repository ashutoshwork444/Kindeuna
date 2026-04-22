const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const RefreshToken = mongoose.models.RefreshToken || mongoose.model('RefreshToken',
  applyBase(
    new Schema({
      userId: { type: ObjectId, ref: 'User', required: true, index: true },
      tokenHash: { type: String, required: true, unique: true },
      userAgent: String,
      ipAddress: String,
      expiresAt: { type: Date, required: true },
      revokedAt: Date
    })
  )
);

module.exports = RefreshToken;
