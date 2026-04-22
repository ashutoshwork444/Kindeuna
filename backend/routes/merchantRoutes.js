const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const merchantService = require('../services/merchantService');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  validate(
    Joi.object({
      legalName: Joi.string().required(),
      displayName: Joi.string().required(),
      email: Joi.string().email().required(),
      phone: Joi.string().allow('', null),
      websiteUrl: Joi.string().uri().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const merchant = await merchantService.createMerchantAccount(req.user.id, req.body);
    res.status(201).json(merchant);
  })
);

router.get(
  '/mine',
  asyncHandler(async (req, res) => {
    const merchants = await merchantService.listMerchantAccountsForUser(req.user.id);
    res.json(merchants);
  })
);

module.exports = router;
