const crypto = require('crypto');

function generatePublicId(prefix) {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 26)}`;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateSecureToken(prefix = 'p') {
  const token = `${prefix}_${crypto.randomBytes(32).toString('base64url')}`;
  return {
    token,
    hash: hashToken(token)
  };
}

module.exports = {
  generatePublicId,
  generateSecureToken,
  hashToken
};
