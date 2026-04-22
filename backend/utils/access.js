const { AppError } = require('../lib/errors');

function assertMerchantAccess(user, merchantAccountId) {
  const privilegedRoles = ['PLATFORM_ADMIN', 'COMPLIANCE_ADMIN', 'ESCROW_AGENT'];

  if (!user) {
    throw new AppError('Merchant account access denied', 403);
  }

  if (user.roles.some((role) => privilegedRoles.includes(role))) {
    return;
  }

  if (!user.merchantAccountIds.includes(String(merchantAccountId))) {
    throw new AppError('Merchant account access denied', 403);
  }
}

module.exports = { assertMerchantAccess };
