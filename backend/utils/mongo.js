const { mongoose } = require('../lib/mongoose');

function idOrPublicIdQuery(reference, publicIdField = 'publicId') {
  const query = [{ [publicIdField]: reference }];

  if (mongoose.isValidObjectId(reference)) {
    query.push({ _id: reference });
  }

  return { $or: query };
}

function normalizeId(value) {
  if (!value) {
    return null;
  }

  return String(value);
}

module.exports = {
  idOrPublicIdQuery,
  normalizeId
};
