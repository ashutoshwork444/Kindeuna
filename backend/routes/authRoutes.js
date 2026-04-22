const express = require('express');
const Joi = require('joi');
const { asyncHandler } = require('../lib/asyncHandler');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const authService = require('../services/authService');
const { AppError } = require('../lib/errors');

const router = express.Router();

router.post(
  '/register',
  validate(
    Joi.object({
      fullName: Joi.string().min(2).required(),
      email: Joi.string().email().required(),
      phone: Joi.string().allow('', null),
      password: Joi.string().min(8).required(),
      merchantLegalName: Joi.string().allow('', null)
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await authService.register(req.body);
    res.status(201).json(result);
  })
);

router.post(
  '/login',
  validate(
    Joi.object({
      email: Joi.string().email().required(),
      password: Joi.string().min(8).required()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await authService.login(req.body);
    res.json(result);
  })
);

router.post(
  '/refresh',
  validate(
    Joi.object({
      refreshToken: Joi.string().min(16).required()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await authService.refresh(req.body.refreshToken);
    res.json(result);
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await authService.getUserProfile(req.user.id);
    res.json(result);
  })
);

router.patch(
  '/me',
  authenticate,
  validate(
    Joi.object({
      fullName: Joi.string().min(2).optional(),
      phone: Joi.string().allow('', null).optional()
    })
  ),
  asyncHandler(async (req, res) => {
    const result = await authService.updateProfile(req.user.id, req.body);
    res.json(result);
  })
);

router.post(
  '/logout',
  validate(
    Joi.object({
      refreshToken: Joi.string().min(16).required()
    })
  ),
  asyncHandler(async (req, res) => {
    await authService.logout(req.body.refreshToken);
    res.json({ success: true });
  })
);

router.post(
  '/change-password',
  authenticate,
  validate(
    Joi.object({
      currentPassword: Joi.string().required(),
      newPassword: Joi.string().min(8).required()
    })
  ),
  asyncHandler(async (req, res) => {
    await authService.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword);
    res.json({ success: true });
  })
);

router.post(
  '/forgot-password',
  validate(
    Joi.object({
      email: Joi.string().email().required()
    })
  ),
  asyncHandler(async (req, res) => {
    await authService.forgotPassword(req.body.email);
    res.json({ success: true, message: 'If that email exists, a reset link has been sent.' });
  })
);

router.post(
  '/reset-password',
  validate(
    Joi.object({
      token: Joi.string().required(),
      newPassword: Joi.string().min(8).required()
    })
  ),
  asyncHandler(async (req, res) => {
    await authService.resetPassword(req.body.token, req.body.newPassword);
    res.json({ success: true });
  })
);

router.get(
  '/verify-email',
  asyncHandler(async (req, res) => {
    if (!req.query.token) throw new AppError('Missing verification token', 400);
    await authService.verifyEmail(req.query.token);
    res.json({ success: true, message: 'Email verified successfully.' });
  })
);

module.exports = router;
