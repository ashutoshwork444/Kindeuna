const express = require('express');
const { asyncHandler } = require('../lib/asyncHandler');
const payRequestService = require('../services/payRequestService');

const router = express.Router();

router.get(
  '/:token',
  asyncHandler(async (req, res) => {
    const payLink = await payRequestService.getPublicPayLink(req.params.token, {
      ipAddress: req.ip,
      userAgent: req.get('user-agent'),
      fingerprint: req.get('x-device-fingerprint')
    });
    res.json(payLink);
  })
);

module.exports = router;
