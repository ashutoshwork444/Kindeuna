const nodemailer = require('nodemailer');
const { Notification, OutboxEvent, MerchantAccount } = require('../models');
const { env } = require('../lib/env');
const { renderNotificationTemplate, renderSmsTemplate, renderInAppTemplate } = require('./notificationTemplates');
const { sendSms, isSmsConfigured } = require('./smsService');

const MAX_ATTEMPTS = 3;
const RETRY_BACKOFF_MS = 60 * 1000;

let workerInterval = null;
let workerRunning = false;
let workerBusy = false;
let cachedTransporter = null;

function isSmtpConfigured() {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
}

function getAdminAlertRecipient() {
  return env.ADMIN_ALERT_EMAIL || null;
}

function createTransporter() {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER
        ? {
            user: env.SMTP_USER,
            pass: env.SMTP_PASS
          }
        : undefined
    });
  }

  return cachedTransporter;
}

async function createOutboxEvent(notification, channel) {
  await OutboxEvent.create({
    aggregateType: 'notification',
    aggregateId: String(notification._id),
    eventType: `notification.${String(channel).toLowerCase()}.queued`,
    payload: {
      notificationId: String(notification._id),
      templateKey: notification.templateKey,
      recipient: notification.recipient
    }
  });
}

async function queueNotification(input) {
  const channel = input.channel || 'EMAIL';

  if (channel === 'IN_APP') {
    const textBody = renderInAppTemplate(input.templateKey, input.payload);

    const notification = await Notification.create({
      merchantAccountId: input.merchantAccountId,
      userId: input.userId,
      channel: 'IN_APP',
      templateKey: input.templateKey,
      recipient: input.userId || 'system',
      payload: input.payload,
      subject: null,
      htmlBody: null,
      textBody,
      status: 'SENT',
      sentAt: new Date()
    });

    return notification;
  }

  if (channel === 'SMS') {
    const smsText = renderSmsTemplate(input.templateKey, input.payload);

    const notification = await Notification.create({
      merchantAccountId: input.merchantAccountId,
      userId: input.userId,
      channel: 'SMS',
      templateKey: input.templateKey,
      recipient: input.recipient,
      payload: input.payload,
      subject: null,
      htmlBody: null,
      textBody: smsText,
      nextAttemptAt: new Date()
    });

    await createOutboxEvent(notification, 'SMS');
    return notification;
  }

  const template = renderNotificationTemplate(input.templateKey, input.payload);

  const notification = await Notification.create({
    merchantAccountId: input.merchantAccountId,
    userId: input.userId,
    channel: 'EMAIL',
    templateKey: input.templateKey,
    recipient: input.recipient,
    payload: input.payload,
    subject: template.subject,
    htmlBody: template.htmlBody,
    textBody: template.textBody,
    nextAttemptAt: new Date()
  });

  await createOutboxEvent(notification, 'EMAIL');
  return notification;
}

async function queueMerchantNotification(input) {
  const merchant = await MerchantAccount.findById(input.merchantAccountId);

  if (!merchant?.email) {
    return null;
  }

  return queueNotification({
    ...input,
    channel: input.channel || 'EMAIL',
    recipient: input.recipient || merchant.email
  });
}

async function queueAdminNotification(input) {
  const recipient = input.recipient || getAdminAlertRecipient();

  if (!recipient) {
    return null;
  }

  return queueNotification({
    ...input,
    channel: input.channel || 'EMAIL',
    recipient
  });
}

async function claimNextNotification(channel) {
  const now = new Date();

  return Notification.findOneAndUpdate(
    {
      channel,
      status: { $in: ['QUEUED', 'FAILED'] },
      attemptCount: { $lt: MAX_ATTEMPTS },
      $or: [
        { nextAttemptAt: { $exists: false } },
        { nextAttemptAt: null },
        { nextAttemptAt: { $lte: now } }
      ]
    },
    {
      $set: {
        status: 'PROCESSING',
        lastAttemptAt: now,
        failedAt: null
      },
      $inc: {
        attemptCount: 1
      }
    },
    {
      new: true,
      sort: { createdAt: 1 }
    }
  );
}

async function sendEmailNotification(notification) {
  const transporter = createTransporter();
  const result = await transporter.sendMail({
    from: env.EMAIL_FROM,
    to: notification.recipient,
    subject: notification.subject,
    html: notification.htmlBody,
    text: notification.textBody
  });

  await Notification.findByIdAndUpdate(notification._id, {
    status: 'SENT',
    sentAt: new Date(),
    errorMessage: null,
    providerMessageId: result.messageId,
    nextAttemptAt: null
  });
}

async function sendSmsNotification(notification) {
  const result = await sendSms(notification.recipient, notification.textBody);

  await Notification.findByIdAndUpdate(notification._id, {
    status: 'SENT',
    sentAt: new Date(),
    errorMessage: null,
    providerMessageId: `${result.provider}:${result.phone}`,
    nextAttemptAt: null
  });
}

async function failNotification(notification, error) {
  const exhausted = notification.attemptCount >= MAX_ATTEMPTS;
  const now = new Date();

  await Notification.findByIdAndUpdate(notification._id, {
    status: 'FAILED',
    failedAt: now,
    errorMessage: error.message,
    nextAttemptAt: exhausted ? null : new Date(now.getTime() + RETRY_BACKOFF_MS)
  });
}

async function processNotificationBatch() {
  if (workerBusy) {
    return;
  }

  workerBusy = true;

  try {
    // Process EMAIL queue
    if (isSmtpConfigured()) {
      for (let index = 0; index < env.MAIL_BATCH_SIZE; index += 1) {
        const notification = await claimNextNotification('EMAIL');

        if (!notification) {
          break;
        }

        try {
          await sendEmailNotification(notification);
        } catch (error) {
          await failNotification(notification, error);
        }
      }
    }

    // Process SMS queue
    if (isSmsConfigured()) {
      for (let index = 0; index < env.MAIL_BATCH_SIZE; index += 1) {
        const notification = await claimNextNotification('SMS');

        if (!notification) {
          break;
        }

        try {
          await sendSmsNotification(notification);
        } catch (error) {
          await failNotification(notification, error);
        }
      }
    }
  } finally {
    workerBusy = false;
  }
}

function startNotificationWorker() {
  if (workerRunning) {
    return;
  }

  const smtpReady = isSmtpConfigured();
  const smsReady = isSmsConfigured();

  if (!smtpReady && !smsReady) {
    workerRunning = false;
    // eslint-disable-next-line no-console
    console.log('[notify] No channels configured. Notification worker is disabled.');
    return;
  }

  workerRunning = true;
  workerInterval = setInterval(() => {
    void processNotificationBatch();
  }, env.MAIL_POLL_INTERVAL_MS);

  workerInterval.unref?.();
  void processNotificationBatch();

  // eslint-disable-next-line no-console
  if (smtpReady) {
    console.log(`[mail] SMTP worker started on ${env.SMTP_HOST}:${env.SMTP_PORT}`);
  } else {
    console.log('[mail] SMTP not configured. Email worker is disabled.');
  }

  // eslint-disable-next-line no-console
  if (smsReady) {
    console.log(`[sms] SMS worker started (provider: ${env.SMS_PROVIDER})`);
  } else {
    console.log('[sms] SMS not configured. SMS worker is disabled.');
  }
}

function stopNotificationWorker() {
  workerRunning = false;

  if (workerInterval) {
    clearInterval(workerInterval);
    workerInterval = null;
  }
}

module.exports = {
  queueNotification,
  queueMerchantNotification,
  queueAdminNotification,
  startNotificationWorker,
  stopNotificationWorker,
  processNotificationBatch
};
