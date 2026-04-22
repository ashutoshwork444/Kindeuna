const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { requireRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const disputeService = require('../services/disputeService');

const router = express.Router();

router.use(authenticate);

router.post(
  '/',
  validate(
    Joi.object({
      escrowId: Joi.string().required(),
      reasonCode: Joi.string().required(),
      description: Joi.string().required()
    })
  ),
  asyncHandler(async (req, res) => {
    const dispute = await disputeService.createDispute(req.user, req.body);
    res.status(201).json(dispute);
  })
);

router.post(
  '/:id/messages',
  validate(
    Joi.object({
      body: Joi.string().required(),
      attachments: Joi.array().items(Joi.object().unknown(true)).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const message = await disputeService.addDisputeMessage(req.user, req.params.id, req.body);
    res.status(201).json(message);
  })
);

router.post(
  '/:id/evidence',
  validate(
    Joi.object({
      objectKey: Joi.string().required(),
      fileName: Joi.string().required(),
      mimeType: Joi.string().required(),
      sizeBytes: Joi.number().integer().positive().required(),
      description: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const evidence = await disputeService.addDisputeEvidence(req.user, req.params.id, req.body);
    res.status(201).json(evidence);
  })
);

router.post(
  '/:id/decision',
  requireRoles('ESCROW_AGENT', 'PLATFORM_ADMIN', 'COMPLIANCE_ADMIN', 'MERCHANT_ADMIN'),
  validate(
    Joi.object({
      decision: Joi.string().valid('release', 'refund').required(),
      resolutionNotes: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const dispute = await disputeService.decideDispute(req.user, req.params.id, req.body);
    res.json(dispute);
  })
);

router.get(
  '/',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const disputes = await disputeService.listDisputes(req.user, req.query.merchantAccountId);
    res.json(disputes);
  })
);

module.exports = router;
