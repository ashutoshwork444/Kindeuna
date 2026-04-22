const crypto = require('crypto');

function getKeyMaterial() {
  const secret = process.env.ENCRYPTION_SECRET || process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'kindeuna-default-secret';
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptValue(value) {
  if (!value) {
    return null;
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKeyMaterial(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

module.exports = { encryptValue };
