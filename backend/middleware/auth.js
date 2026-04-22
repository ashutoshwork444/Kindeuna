const jwt = require('jsonwebtoken');
const { User, MerchantMembership } = require('../models');
const { env } = require('../lib/env');
const { AppError } = require('../lib/errors');

async function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Missing bearer token', 401));
  }

  const token = authHeader.slice('Bearer '.length);

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET);
    const user = await User.findById(payload.sub);

    if (!user || !user.isActive) {
      return next(new AppError('User account not available', 401));
    }

    const memberships = await MerchantMembership.find({
      userId: user._id,
      status: 'ACTIVE'
    });

    req.user = {
      id: String(user._id),
      email: user.email,
      fullName: user.fullName,
      roles: [...new Set([user.primaryRole, ...memberships.map((membership) => membership.role)])],
      merchantAccountIds: memberships.map((membership) => String(membership.merchantAccountId))
    };

    return next();
  } catch (error) {
    return next(new AppError('Invalid or expired token', 401, error.message));
  }
}

module.exports = { authenticate };
