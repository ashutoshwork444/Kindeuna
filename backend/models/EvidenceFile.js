const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const { applyBase, orderItemSchema, payoutItemSchema } = require('./base');
const enums = require('../constants/enums');

const EvidenceFile = mongoose.models.EvidenceFile || mongoose.model('EvidenceFile',
  applyBase(
    new Schema({
      disputeId: { type: ObjectId, ref: 'Dispute', required: true, index: true },
      uploadedByUserId: { type: ObjectId, ref: 'User' },
      objectKey: { type: String, required: true },
      fileName: { type: String, required: true },
      mimeType: { type: String, required: true },
      sizeBytes: { type: Number, required: true },
      description: String
    })
  )
);

module.exports = EvidenceFile;
