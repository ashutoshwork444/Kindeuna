const path = require('path');
const Joi = require('joi');

const schema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(4000),
  APP_URL: Joi.string().uri().required(),
  MONGODB_URI: Joi.string().default('mongodb://127.0.0.1:27017/kindeuna'),
  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  JWT_REFRESH_TTL: Joi.string().default('30d'),
  FILE_STORAGE_ROOT: Joi.string().default('./storage/uploads'),
  KHALTI_INITIATE_URL: Joi.string().required(),
  KHALTI_LOOKUP_URL: Joi.string().required(),
  KHALTI_PUBLIC_KEY: Joi.string().allow('').optional(),
  KHALTI_SECRET_KEY: Joi.string().allow('').optional(),
  KHALTI_RETURN_URL: Joi.string().required(),
  ESEWA_PAYMENT_URL: Joi.string().required(),
  ESEWA_VERIFY_URL: Joi.string().required(),
  ESEWA_MERCHANT_CODE: Joi.string().required(),
  ESEWA_SECRET_KEY: Joi.string().allow('').optional(),
  ESEWA_SUCCESS_URL: Joi.string().required(),
  ESEWA_FAILURE_URL: Joi.string().required(),
  SMTP_HOST: Joi.string().allow('').optional(),
  SMTP_PORT: Joi.number().port().default(587),
  SMTP_SECURE: Joi.boolean().truthy('true', '1').falsy('false', '0').default(false),
  SMTP_USER: Joi.string().allow('').optional(),
  SMTP_PASS: Joi.string().allow('').optional(),
  EMAIL_FROM: Joi.string().email().required(),
  ADMIN_ALERT_EMAIL: Joi.string().email().allow('', null).optional(),
  MAIL_POLL_INTERVAL_MS: Joi.number().integer().min(1000).default(10000),
  MAIL_BATCH_SIZE: Joi.number().integer().min(1).max(100).default(10),
  ENABLE_DEV_ADMIN_SEED: Joi.boolean().truthy('true', '1').falsy('false', '0').default(false),
  DEV_ADMIN_EMAIL: Joi.string().email().default('admin@gmail.com'),
  DEV_ADMIN_PASSWORD: Joi.string().min(8).default('admin123'),
  SMS_PROVIDER: Joi.string().valid('console', 'easysms').default('console'),
  SMS_API_KEY: Joi.string().allow('').optional(),
  SMS_API_URL: Joi.string().uri().allow('').optional()
}).unknown(true);

const normalizedEnv = {
  ...process.env,
  NODE_ENV: process.env.NODE_ENV || 'development',
  APP_URL: process.env.APP_URL || 'http://localhost:3000',
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/kindeuna',
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
  FILE_STORAGE_ROOT: process.env.FILE_STORAGE_ROOT || './storage/uploads',
  KHALTI_INITIATE_URL: process.env.KHALTI_INITIATE_URL || 'https://dev.khalti.com/api/v2/epayment/initiate/',
  KHALTI_LOOKUP_URL: process.env.KHALTI_LOOKUP_URL || 'https://dev.khalti.com/api/v2/epayment/lookup/',
  KHALTI_RETURN_URL: process.env.KHALTI_RETURN_URL || 'http://localhost:3000/payment-success',
  ESEWA_PAYMENT_URL: process.env.ESEWA_PAYMENT_URL || 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
  ESEWA_VERIFY_URL: process.env.ESEWA_VERIFY_URL || 'https://rc-epay.esewa.com.np/api/epay/transaction/status/',
  ESEWA_MERCHANT_CODE: process.env.ESEWA_MERCHANT_CODE || 'EPAYTEST',
  ESEWA_SECRET_KEY: process.env.ESEWA_SECRET_KEY || '',
  ESEWA_SUCCESS_URL: process.env.ESEWA_SUCCESS_URL || 'http://localhost:3000/payment-success',
  ESEWA_FAILURE_URL: process.env.ESEWA_FAILURE_URL || 'http://localhost:3000/payment-success',
  SMTP_HOST: process.env.SMTP_HOST || '',
  SMTP_PORT: process.env.SMTP_PORT || 587,
  SMTP_SECURE: process.env.SMTP_SECURE || false,
  SMTP_USER: process.env.SMTP_USER || '',
  SMTP_PASS: process.env.SMTP_PASS || '',
  EMAIL_FROM: process.env.EMAIL_FROM || 'no-reply@kindeuna.com',
  ADMIN_ALERT_EMAIL:
    process.env.ADMIN_ALERT_EMAIL ||
    ((process.env.NODE_ENV || 'development') === 'development'
      ? process.env.DEV_ADMIN_EMAIL || 'admin@gmail.com'
      : ''),
  MAIL_POLL_INTERVAL_MS: process.env.MAIL_POLL_INTERVAL_MS || 10000,
  MAIL_BATCH_SIZE: process.env.MAIL_BATCH_SIZE || 10,
  ENABLE_DEV_ADMIN_SEED:
    process.env.ENABLE_DEV_ADMIN_SEED ||
    (((process.env.NODE_ENV || 'development') === 'development') ? 'true' : 'false'),
  DEV_ADMIN_EMAIL: process.env.DEV_ADMIN_EMAIL || 'admin@gmail.com',
  DEV_ADMIN_PASSWORD: process.env.DEV_ADMIN_PASSWORD || 'admin123',
  SMS_PROVIDER: process.env.SMS_PROVIDER || 'console',
  SMS_API_KEY: process.env.SMS_API_KEY || '',
  SMS_API_URL: process.env.SMS_API_URL || ''
};

const { error, value } = schema.validate(normalizedEnv, {
  abortEarly: false,
  stripUnknown: false
});

if (error) {
  throw new Error(`Environment validation failed: ${error.message}`);
}

const env = {
  ...value,
  PORT: Number(value.PORT),
  SMTP_PORT: Number(value.SMTP_PORT),
  MAIL_POLL_INTERVAL_MS: Number(value.MAIL_POLL_INTERVAL_MS),
  MAIL_BATCH_SIZE: Number(value.MAIL_BATCH_SIZE),
  FILE_STORAGE_ROOT: path.resolve(process.cwd(), value.FILE_STORAGE_ROOT)
};

module.exports = { env };
