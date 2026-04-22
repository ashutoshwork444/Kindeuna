const express = require('express');
const { asyncHandler } = require('../lib/asyncHandler');
const { AppError } = require('../lib/errors');
const checkoutService = require('../services/checkoutService');
const { WebhookEvent } = require('../models');
const logger = require('../lib/logger');

const router = express.Router();

// Log all incoming webhooks before processing
async function logWebhookReceipt(gateway, body) {
  try {
    const idempotencyKey = body.pidx || body.transaction_uuid || body.purchase_order_id || `${gateway}-${Date.now()}`;
    await WebhookEvent.create({
      gateway,
      externalEventId: body.pidx || body.transaction_uuid || body.transaction_id || null,
      idempotencyKey,
      payload: body,
      signatureVerified: false,
      processingStatus: 'RECEIVED'
    });
  } catch (logError) {
    // Don't fail the webhook if logging fails (e.g. duplicate idempotency key)
    logger.warn('Webhook logging failed', { gateway, error: logError.message });
  }
}

router.post(
  '/khalti',
  asyncHandler(async (req, res) => {
    // Validate required fields
    if (!req.body || !req.body.pidx) {
      throw new AppError('Invalid Khalti webhook payload: missing pidx', 400);
    }

    await logWebhookReceipt('KHALTI', req.body);
    const result = await checkoutService.handleKhaltiWebhook(req.body);
    res.json({ success: true, result });
  })
);

router.post(
  '/esewa',
  asyncHandler(async (req, res) => {
    // Validate required fields
    if (!req.body || (!req.body.data && !req.body.DATA)) {
      throw new AppError('Invalid eSewa webhook payload: missing data', 400);
    }

    await logWebhookReceipt('ESEWA', req.body);
    const result = await checkoutService.handleEsewaWebhook(req.body);
    res.json({ success: true, result });
  })
);

module.exports = router;
