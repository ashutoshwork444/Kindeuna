// Server entry point
require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { mongoose, connectToMongo, disconnectFromMongo } = require('./lib/mongoose');
const { env } = require('./lib/env');
const { errorHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/authRoutes');
const merchantRoutes = require('./routes/merchantRoutes');
const kycRoutes = require('./routes/kycRoutes');
const fileRoutes = require('./routes/fileRoutes');
const orderRoutes = require('./routes/orderRoutes');
const payRequestRoutes = require('./routes/payRequestRoutes');
const payLinkRoutes = require('./routes/payLinkRoutes');
const checkoutRoutes = require('./routes/checkoutRoutes');
const webhookRoutes = require('./routes/webhookRoutes');
const escrowRoutes = require('./routes/escrowRoutes');
const disputeRoutes = require('./routes/disputeRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const adminRoutes = require('./routes/adminRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { runStartupBootstrap, stopStartupWorkers } = require('./services/startupService');
const logger = require('./lib/logger');

const app = express();

app.set('json replacer', (_key, value) => (typeof value === 'bigint' ? value.toString() : value));

app.use(helmet());

// CORS — restrict to known origins
const allowedOrigins = [
  env.APP_URL,
  'http://localhost:3000',
  'http://localhost:3001'
].filter(Boolean);

app.use(
  cors({
    origin: function originCheck(origin, callback) {
      // Allow requests with no origin (server-to-server, curl, mobile apps)
      if (!origin) return callback(null, true);
      if (allowedOrigins.some(allowed => origin.startsWith(allowed))) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Webhook routes — mounted BEFORE rate limiter so they're not throttled
app.use('/v1/webhooks', webhookRoutes);

// Rate limiting for all other routes
app.use(
  rateLimit({
    windowMs: 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false
  })
);

// Health check
app.get('/health', async (_req, res) => {
  res.json({
    ok: mongoose.connection.readyState === 1,
    service: 'kindeuna-backend',
    database: 'mongodb',
    mongooseState: mongoose.connection.readyState,
    timestamp: new Date().toISOString()
  });
});

// API routes
app.use('/v1/auth', authRoutes);
app.use('/v1/merchant-accounts', merchantRoutes);
app.use('/v1/kyc', kycRoutes);
app.use('/v1/files', fileRoutes);
app.use('/v1/orders', orderRoutes);
app.use('/v1/pay-requests', payRequestRoutes);
app.use('/v1/pay-links', payLinkRoutes);
app.use('/v1/checkouts', checkoutRoutes);
app.use('/v1/escrows', escrowRoutes);
app.use('/v1/disputes', disputeRoutes);
app.use('/v1/dashboard', dashboardRoutes);
app.use('/v1/admin', adminRoutes);
app.use('/v1/notifications', notificationRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
});

app.use(errorHandler);

let server;

async function startServer(port = env.PORT) {
  await connectToMongo();
  await runStartupBootstrap();
  server = app.listen(port, () => {
    logger.info(`Kindeuna backend listening on http://localhost:${port}`);
  });

  return server;
}

async function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down...`);
  await stopStartupWorkers();

  if (!server) {
    await disconnectFromMongo();
    process.exit(0);
    return;
  }

  server.close(async () => {
    await disconnectFromMongo();
    process.exit(0);
  });
}

if (require.main === module) {
  void startServer().catch((error) => {
    logger.error('Failed to start backend', error);
    process.exit(1);
  });

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

module.exports = {
  app,
  startServer
};
