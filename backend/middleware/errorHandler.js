const { AppError } = require('../lib/errors');
const logger = require('../lib/logger');

function errorHandler(error, _req, res, _next) {
  if (error instanceof AppError) {
    return res.status(error.statusCode).json({
      error: error.message,
      details: error.details
    });
  }

  logger.error('Unhandled server error', error);
  return res.status(500).json({
    error: 'Internal server error'
  });
}

module.exports = { errorHandler };
