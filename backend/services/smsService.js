const { env } = require('../lib/env');

/**
 * Normalize a Nepal phone number to international format (977XXXXXXXXXX).
 * Accepts: 98XXXXXXXX, 977XXXXXXXXXX, +977XXXXXXXXXX
 */
function normalizePhone(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');

  if (digits.startsWith('977') && digits.length === 13) {
    return digits;
  }

  if (digits.startsWith('0')) {
    return `977${digits.slice(1)}`;
  }

  if (digits.length === 10 && (digits.startsWith('97') || digits.startsWith('98'))) {
    return `977${digits}`;
  }

  return digits;
}

/**
 * Send an SMS via the EasySMS.co REST API.
 */
async function sendViaEasySms(phone, message) {
  const normalized = normalizePhone(phone);

  const response = await fetch(env.SMS_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.SMS_API_KEY}`,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      receivers: [{ phone: normalized }],
      text: message
    })
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const detail = data?.message || data?.error || `HTTP ${response.status}`;
    throw new Error(`EasySMS send failed: ${detail}`);
  }

  return {
    provider: 'easysms',
    providerResponse: data,
    phone: normalized
  };
}

/**
 * Console fallback — logs SMS to stdout for development.
 */
function sendViaConsole(phone, message) {
  const normalized = normalizePhone(phone);
  // eslint-disable-next-line no-console
  console.log(`[sms:console] To: ${normalized}\n${message}`);

  return {
    provider: 'console',
    providerResponse: { logged: true },
    phone: normalized
  };
}

/**
 * Send an SMS through the configured provider.
 * Returns { provider, providerResponse, phone }.
 */
async function sendSms(phone, message) {
  if (env.SMS_PROVIDER === 'easysms') {
    return sendViaEasySms(phone, message);
  }

  return sendViaConsole(phone, message);
}

function isSmsConfigured() {
  if (env.SMS_PROVIDER === 'console') {
    return true;
  }

  return Boolean(env.SMS_API_KEY && env.SMS_API_URL);
}

module.exports = {
  sendSms,
  isSmsConfigured,
  normalizePhone
};
