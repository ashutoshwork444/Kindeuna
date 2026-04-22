const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const DisputeMessage = mongoose.models.DisputeMessage || mongoose.model('DisputeMessage',
  applyBase(
    new Schema({
      disputeId: { type: ObjectId, ref: 'Dispute', required: true, index: true },
      authorUserId: { type: ObjectId, ref: 'User' },
      authorRole: { type: String, enum: enums.USER_ROLES },
      body: { type: String, required: true },
      attachments: Mixed
    })
  )
);

module.exports = DisputeMessage;
