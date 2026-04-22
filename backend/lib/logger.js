// Structured JSON logger — lightweight alternative to winston/pino
const LOG_LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };
const currentLevel = (process.env.LOG_LEVEL || 'info').toLowerCase();

function shouldLog(level) {
  return (LOG_LEVELS[level] || 2) <= (LOG_LEVELS[currentLevel] || 2);
}

function formatLog(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta && typeof meta === 'object' && !(meta instanceof Error) ? meta : {}),
    ...(meta instanceof Error ? { error: meta.message, stack: meta.stack } : {})
  };
  return JSON.stringify(entry);
}

const logger = {
  info(message, meta) {
    if (shouldLog('info')) {
      // eslint-disable-next-line no-console
      console.log(formatLog('info', message, meta));
    }
  },
  warn(message, meta) {
    if (shouldLog('warn')) {
      // eslint-disable-next-line no-console
      console.warn(formatLog('warn', message, meta));
    }
  },
  error(message, meta) {
    if (shouldLog('error')) {
      // eslint-disable-next-line no-console
      console.error(formatLog('error', message, meta));
    }
  },
  debug(message, meta) {
    if (shouldLog('debug')) {
      // eslint-disable-next-line no-console
      console.debug(formatLog('debug', message, meta));
    }
  }
};

module.exports = logger;
