const { AppError } = require('../lib/errors');

function validate(schema, source = 'body') {
  return function validator(req, _res, next) {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      return next(new AppError('Validation failed', 422, error.details.map((detail) => detail.message)));
    }

    req[source] = value;
    return next();
  };
}

module.exports = { validate };
