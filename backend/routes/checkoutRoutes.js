const express = require('express');
const Joi = require('joi');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const checkoutService = require('../services/checkoutService');

const router = express.Router();

router.get(
  '/status',
  validate(
    Joi.object({
      attemptId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const result = await checkoutService.getCheckoutStatus(req.query.attemptId);
    res.json(result);
  })
);

router.post(
  '/khalti/initiate',
  validate(
    Joi.object({
      token: Joi.string().required()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await checkoutService.initiateKhalti(req.body.token, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.status(201).json(result);
  })
);

router.post(
  '/esewa/initiate',
  validate(
    Joi.object({
      token: Joi.string().required()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await checkoutService.initiateEsewa(req.body.token, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent')
    });
    res.status(201).json(result);
  })
);

module.exports = router;
