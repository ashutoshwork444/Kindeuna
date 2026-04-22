const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const payRequestService = require('../services/payRequestService');

const router = express.Router();

router.get(
  '/',
  authenticate,
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const payRequests = await payRequestService.listPayRequests(req.user, req.query.merchantAccountId);
    res.json(payRequests);
  })
);

router.post(
  '/',
  authenticate,
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      orderId: Joi.string().required(),
      payer: Joi.object({
        name: Joi.string().required(),
        email: Joi.string().email().required(),
        phone: Joi.string().required()
      }).required(),
      relationship: Joi.string().required(),
      expiresInMinutes: Joi.number().integer().min(5).max(10080).default(1440),
      useEscrow: Joi.boolean().default(true)
    })
  ),
  asyncHandler(async (req, res) => {
    const payRequest = await payRequestService.createPayRequest(req.user, req.body);
    res.status(201).json(payRequest);
  })
);

router.post(
  '/:id/resend',
  authenticate,
  asyncHandler(async (req, res) => {
    const payRequest = await payRequestService.resendPayRequest(req.user, req.params.id);
    res.json(payRequest);
  })
);

module.exports = router;
