const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const escrowService = require('../services/escrowService');

const router = express.Router();

router.use(authenticate);

router.get(
  '/',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const escrows = await escrowService.listEscrows(req.user, req.query.merchantAccountId);
    res.json(escrows);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const escrow = await escrowService.getEscrow(req.user, req.params.id);
    res.json(escrow);
  })
);

router.post(
  '/:id/confirm-delivery',
  asyncHandler(async (req, res) => {
    const escrow = await escrowService.confirmDelivery(req.user, req.params.id);
    res.json(escrow);
  })
);

router.post(
  '/:id/release',
  validate(
    Joi.object({
      reason: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const escrow = await escrowService.releaseEscrow(req.user, req.params.id, req.body.reason);
    res.json(escrow);
  })
);

router.post(
  '/:id/refund',
  validate(
    Joi.object({
      reason: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const escrow = await escrowService.refundEscrow(req.user, req.params.id, req.body.reason);
    res.json(escrow);
  })
);

module.exports = router;
