const express = require('express');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../lib/asyncHandler');
const { Notification } = require('../models');

const router = express.Router();

router.use(authenticate);

// List user's in-app notifications
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const notifications = await Notification.find({
      userId: req.user.id,
      channel: 'IN_APP'
    })
      .sort({ createdAt: -1 })
      .limit(50);

    const unreadCount = await Notification.countDocuments({
      userId: req.user.id,
      channel: 'IN_APP',
      readAt: null,
      status: 'SENT'
    });

    res.json({ items: notifications, unreadCount });
  })
);

// Mark a notification as read
router.post(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const notification = await Notification.findOne({
      _id: req.params.id,
      userId: req.user.id
    });

    if (notification && !notification.readAt) {
      notification.readAt = new Date();
      await notification.save();
    }

    res.json({ success: true });
  })
);

// Mark all as read
router.post(
  '/read-all',
  asyncHandler(async (_req, res) => {
    await Notification.updateMany(
      { userId: _req.user.id, channel: 'IN_APP', readAt: null },
      { readAt: new Date() }
    );
    res.json({ success: true });
  })
);

module.exports = router;
