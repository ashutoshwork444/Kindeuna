const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const dashboardService = require('../services/dashboardService');
const disputeService = require('../services/disputeService');
const payoutService = require('../services/payoutService');

const router = express.Router();

router.use(authenticate);

router.get(
  '/summary',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      startDate: Joi.string().isoDate().optional(),
      endDate: Joi.string().isoDate().optional()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const summary = await dashboardService.getSummary(req.user, req.query.merchantAccountId, req.query);
    res.json(summary);
  })
);

router.get(
  '/transactions',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      page: Joi.number().integer().min(1).optional(),
      pageSize: Joi.number().integer().min(1).max(100).optional(),
      startDate: Joi.string().isoDate().optional(),
      endDate: Joi.string().isoDate().optional()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const transactions = await dashboardService.listTransactions(req.user, req.query.merchantAccountId, req.query);
    res.json(transactions);
  })
);

router.get(
  '/transactions/export',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      startDate: Joi.string().isoDate().optional(),
      endDate: Joi.string().isoDate().optional()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const csv = await dashboardService.exportTransactionsCsv(req.user, req.query.merchantAccountId, req.query);
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
    res.send(csv);
  })
);

router.get(
  '/payouts',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    }),
    'query'
  ),
  asyncHandler(async (req, res) => {
    const payouts = await dashboardService.listPayouts(req.user, req.query.merchantAccountId);
    res.json(payouts);
  })
);

router.post(
  '/payouts/request',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required()
    })
  ),
  asyncHandler(async (req, res) => {
    const batch = await payoutService.requestPayout(req.user, req.body.merchantAccountId);
    res.status(201).json(batch);
  })
);

router.get(
  '/disputes',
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
