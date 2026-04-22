const { mongoose } = require('../lib/mongoose');
const { Schema } = mongoose;
const { ObjectId, Mixed } = Schema.Types;
const enums = require('../constants/enums');

function applyBase(schema) {
  schema.set('timestamps', true);
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      if (ret._id) {
        ret.id = String(ret._id);
        ret._id = String(ret._id);
      }
      return ret;
    }
  });
  schema.set('toObject', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      if (ret._id) {
        ret.id = String(ret._id);
        ret._id = String(ret._id);
      }
      return ret;
    }
  });
  return schema;
}

const orderItemSchema = new Schema(
  {
    sku: String,
    name: { type: String, required: true },
    quantity: { type: Number, required: true },
    unitAmount: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    metadata: Mixed
  },
  { _id: false }
);

const payoutItemSchema = new Schema(
  {
    escrowCaseId: { type: ObjectId, ref: 'EscrowCase', required: true },
    amount: { type: Number, required: true },
    status: { type: String, enum: Object.values(enums.PAYOUT_STATUSES || {}), default: 'SCHEDULED' }
  },
  { _id: false }
);

module.exports = { applyBase, orderItemSchema, payoutItemSchema };
