const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { requireRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const kycService = require('../services/kycService');

const router = express.Router();

router.get(
  '/current',
  authenticate,
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const profile = await kycService.getCurrentProfile(req.user, req.query.merchantAccountId);
    res.json(profile);
  })
);

router.post(
  '/submissions',
  authenticate,
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      businessPan: Joi.string().allow('', null),
      vatNumber: Joi.string().allow('', null),
      bankAccountLast4: Joi.string().length(4).allow('', null),
      bankAccountNumber: Joi.string().allow('', null),
      businessAddress: Joi.object().unknown(true).optional(),
      directors: Joi.array().items(Joi.object().unknown(true)).default([]),
      documentObjectKeys: Joi.array().items(Joi.string()).default([])
    })
  ),
  asyncHandler(async (req, res) => {
    const profile = await kycService.upsertSubmission(req.user, req.body);
    res.status(201).json(profile);
  })
);

router.post(
  '/:id/submit',
  authenticate,
  asyncHandler(async (req, res) => {
    const profile = await kycService.submitKyc(req.user, req.params.id);
    res.json(profile);
  })
);

router.post(
  '/:id/review',
  authenticate,
  requireRoles('COMPLIANCE_ADMIN', 'PLATFORM_ADMIN'),
  validate(
    Joi.object({
      approved: Joi.boolean().required(),
      reviewReason: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const profile = await kycService.reviewKyc(req.user, req.params.id, req.body);
    res.json(profile);
  })
);

module.exports = router;
