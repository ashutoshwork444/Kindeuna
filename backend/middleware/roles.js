const { AppError } = require('../lib/errors');

function requireRoles(...roles) {
  return function rolesMiddleware(req, _res, next) {
    if (!req.user) {
      return next(new AppError('Authentication required', 401));
    }

    const allowed = roles.some((role) => req.user.roles.includes(role));

    if (!allowed) {
      return next(new AppError('Forbidden', 403));
    }

    return next();
  };
}

module.exports = { requireRoles };
