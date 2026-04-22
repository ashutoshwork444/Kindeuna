const express = require('express');
const Joi = require('joi');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../lib/asyncHandler');
const orderService = require('../services/orderService');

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
    const orders = await orderService.listOrders(req.user, req.query.merchantAccountId);
    res.json(orders);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const order = await orderService.getOrder(req.user, req.params.id);
    res.json(order);
  })
);

router.post(
  '/',
  validate(
    Joi.object({
      merchantAccountId: Joi.string().required(),
      externalOrderId: Joi.string().required(),
      buyerName: Joi.string().required(),
      buyerEmail: Joi.string().email().allow('', null),
      buyerPhone: Joi.string().allow('', null),
      currency: Joi.string().default('NPR'),
      totalAmount: Joi.number().positive().required(),
      shippingAddress: Joi.object().unknown(true).optional(),
      metadata: Joi.object().unknown(true).optional(),
      items: Joi.array()
        .items(
          Joi.object({
            sku: Joi.string().allow('', null),
            name: Joi.string().required(),
            quantity: Joi.number().integer().positive().required(),
            unitAmount: Joi.number().positive().required(),
            totalAmount: Joi.number().positive().optional(),
            metadata: Joi.object().unknown(true).optional()
          })
        )
        .min(1)
        .required()
    })
  ),
  asyncHandler(async (req, res) => {
    const order = await orderService.createOrder(req.user, req.body);
    res.status(201).json(order);
  })
);

router.patch(
  '/:id',
  validate(
    Joi.object({
      buyerName: Joi.string().optional(),
      buyerEmail: Joi.string().email().allow('', null).optional(),
      buyerPhone: Joi.string().allow('', null).optional(),
      totalAmount: Joi.number().positive().optional(),
      shippingAddress: Joi.object().unknown(true).optional(),
      metadata: Joi.object().unknown(true).optional(),
      items: Joi.array().items(
        Joi.object({
          sku: Joi.string().allow('', null),
          name: Joi.string().required(),
          quantity: Joi.number().integer().positive().required(),
          unitAmount: Joi.number().positive().required(),
          totalAmount: Joi.number().positive().optional(),
          metadata: Joi.object().unknown(true).optional()
        })
      ).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const order = await orderService.updateOrder(req.user, req.params.id, req.body);
    res.json(order);
  })
);

router.post(
  '/:id/cancel',
  asyncHandler(async (req, res) => {
    const order = await orderService.cancelOrder(req.user, req.params.id);
    res.json(order);
  })
);

module.exports = router;
