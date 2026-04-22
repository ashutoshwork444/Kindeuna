const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { requireRoles } = require('../middleware/roles');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const adminService = require('../services/adminService');

const router = express.Router();

router.use(authenticate);
router.use(requireRoles('ESCROW_AGENT', 'PLATFORM_ADMIN', 'COMPLIANCE_ADMIN'));

// KYC
router.get(
  '/kyc',
  asyncHandler(async (_req, res) => {
    const profiles = await adminService.listKycQueue();
    res.json(profiles);
  })
);

router.post(
  '/kyc/:id/review',
  validate(
    Joi.object({
      action: Joi.string().valid('APPROVE', 'REJECT', 'REQUEST_INFO').required(),
      reviewNotes: Joi.string().allow('', null).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await adminService.reviewKyc(req.user, req.params.id, req.body.action, req.body.reviewNotes);
    res.json(result);
  })
);

// Disputes
router.get(
  '/disputes',
  asyncHandler(async (_req, res) => {
    const disputes = await adminService.listDisputesQueue();
    res.json(disputes);
  })
);

router.post(
  '/disputes/:id/decide',
  validate(
    Joi.object({
      decision: Joi.string().valid('RELEASE', 'REFUND').required(),
      reason: Joi.string().allow('', null).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await adminService.decideDispute(req.user, req.params.id, req.body.decision, req.body.reason);
    res.json(result);
  })
);

// Escrows
router.get(
  '/escrows',
  asyncHandler(async (_req, res) => {
    const escrows = await adminService.listEscrowsQueue();
    res.json(escrows);
  })
);

router.post(
  '/escrows/:id/release',
  validate(
    Joi.object({
      reason: Joi.string().allow('', null).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await adminService.adminReleaseEscrow(req.user, req.params.id, req.body.reason);
    res.json(result);
  })
);

router.post(
  '/escrows/:id/refund',
  validate(
    Joi.object({
      reason: Joi.string().allow('', null).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await adminService.adminRefundEscrow(req.user, req.params.id, req.body.reason);
    res.json(result);
  })
);

module.exports = router;
