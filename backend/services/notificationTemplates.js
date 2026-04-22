const PLATFORM_NAME = 'Kindeuna + CoinEscrow';

function formatMoney(amount, currency = 'NPR') {
  const value = Number(amount || 0);

  return new Intl.NumberFormat('en-NP', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0
  }).format(value);
}

function sanitize(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmail({ subject, intro, details = [], ctaLabel, ctaUrl, closing }) {
  const safeIntro = sanitize(intro);
  const safeClosing = sanitize(closing || `Regards,\n${PLATFORM_NAME}`);
  const detailsText = details
    .filter((item) => item?.label && item?.value !== undefined && item?.value !== null && item?.value !== '')
    .map((item) => `- ${item.label}: ${item.value}`);

  const detailRowsHtml = details
    .filter((item) => item?.label && item?.value !== undefined && item?.value !== null && item?.value !== '')
    .map(
      (item) =>
        `<tr><td style="padding:8px 0;color:#5f5f58;font-size:13px;">${sanitize(item.label)}</td><td style="padding:8px 0;color:#111111;font-size:13px;font-weight:600;text-align:right;">${sanitize(item.value)}</td></tr>`
    )
    .join('');

  const textBody = [
    subject,
    '',
    intro,
    detailsText.length ? ['', ...detailsText] : '',
    ctaUrl ? ['', `${ctaLabel || 'View'}: ${ctaUrl}`] : '',
    '',
    closing || `Regards,\n${PLATFORM_NAME}`
  ]
    .flat()
    .filter(Boolean)
    .join('\n');

  const htmlBody = `
    <div style="background:#f7f6f2;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#111111;">
      <div style="margin:0 auto;max-width:640px;background:#ffffff;border:1px solid #e7e4dd;padding:32px;">
        <p style="margin:0 0 10px;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6c6a63;">${sanitize(PLATFORM_NAME)}</p>
        <h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;color:#111111;">${sanitize(subject)}</h1>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#262621;">${safeIntro}</p>
        ${detailRowsHtml ? `<table style="width:100%;border-collapse:collapse;margin:0 0 24px;">${detailRowsHtml}</table>` : ''}
        ${ctaUrl ? `<p style="margin:0 0 24px;"><a href="${sanitize(ctaUrl)}" style="display:inline-block;padding:11px 16px;background:#111111;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;">${sanitize(ctaLabel || 'View')}</a></p>` : ''}
        <p style="margin:0;font-size:13px;line-height:1.7;color:#5f5f58;white-space:pre-line;">${safeClosing}</p>
      </div>
    </div>
  `;

  return {
    subject,
    htmlBody,
    textBody
  };
}

const templates = {
  merchant_welcome: (payload) =>
    buildEmail({
      subject: 'Merchant workspace created',
      intro: `Hi ${payload.fullName}, your merchant workspace is ready and you can now create orders, issue pay links, and submit KYC details.`,
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Login email', value: payload.email }
      ],
      ctaLabel: 'Open dashboard',
      ctaUrl: payload.loginUrl
    }),
  pay_request_created: (payload) =>
    buildEmail({
      subject: 'A payment request is ready',
      intro: `Hi ${payload.payerName}, a secure pay-on-behalf link has been created for you.`,
      details: [
        { label: 'Pay request', value: payload.payRequestId },
        { label: 'Order', value: payload.orderReference },
        { label: 'Amount', value: formatMoney(payload.amount, payload.currency) },
        { label: 'Expires', value: payload.expiresAt }
      ],
      ctaLabel: 'Open pay link',
      ctaUrl: payload.publicUrl
    }),
  pay_request_regenerated: (payload) =>
    buildEmail({
      subject: 'Your payment link has been refreshed',
      intro: `Hi ${payload.payerName}, the previous pay link was replaced with a fresh secure link.`,
      details: [
        { label: 'Pay request', value: payload.payRequestId },
        { label: 'Order', value: payload.orderReference },
        { label: 'Amount', value: formatMoney(payload.amount, payload.currency) },
        { label: 'Expires', value: payload.expiresAt }
      ],
      ctaLabel: 'Open new pay link',
      ctaUrl: payload.publicUrl
    }),
  payment_succeeded_payer: (payload) =>
    buildEmail({
      subject: 'Payment received successfully',
      intro: `Hi ${payload.payerName}, your payment was completed successfully and recorded by the platform.`,
      details: [
        { label: 'Order', value: payload.orderReference },
        { label: 'Amount', value: formatMoney(payload.amount, payload.currency) },
        { label: 'Gateway', value: payload.gateway }
      ],
      ctaLabel: 'View payment status',
      ctaUrl: payload.statusUrl
    }),
  payment_succeeded_merchant: (payload) =>
    buildEmail({
      subject: 'A pay-on-behalf payment succeeded',
      intro: `A payment linked to your merchant account has been verified successfully.`,
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Order', value: payload.orderReference },
        { label: 'Payer', value: payload.payerName },
        { label: 'Amount', value: formatMoney(payload.amount, payload.currency) },
        { label: 'Gateway', value: payload.gateway }
      ],
      ctaLabel: 'Open dashboard',
      ctaUrl: payload.dashboardUrl
    }),
  escrow_held_merchant: (payload) =>
    buildEmail({
      subject: 'Funds are now held in escrow',
      intro: 'The payment has been recorded and the amount is now held pending release or refund.',
      details: [
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Order', value: payload.orderReference },
        { label: 'Held amount', value: formatMoney(payload.amount, payload.currency) }
      ],
      ctaLabel: 'Review escrow',
      ctaUrl: payload.dashboardUrl
    }),
  delivery_confirmed_merchant: (payload) =>
    buildEmail({
      subject: 'Delivery confirmed for escrow case',
      intro: 'An escrow case has moved into release pending after delivery confirmation.',
      details: [
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Order', value: payload.orderReference }
      ],
      ctaLabel: 'Review payout flow',
      ctaUrl: payload.dashboardUrl
    }),
  escrow_released_merchant: (payload) =>
    buildEmail({
      subject: 'Escrow released',
      intro: 'Funds have been released from escrow for this transaction.',
      details: [
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Order', value: payload.orderReference },
        { label: 'Released amount', value: formatMoney(payload.amount, payload.currency) }
      ],
      ctaLabel: 'View payouts',
      ctaUrl: payload.dashboardUrl
    }),
  escrow_refunded_merchant: (payload) =>
    buildEmail({
      subject: 'Escrow refunded',
      intro: 'Funds have been refunded from escrow for this transaction.',
      details: [
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Order', value: payload.orderReference },
        { label: 'Refund amount', value: formatMoney(payload.amount, payload.currency) }
      ],
      ctaLabel: 'Review transaction',
      ctaUrl: payload.dashboardUrl
    }),
  dispute_created_merchant: (payload) =>
    buildEmail({
      subject: 'A dispute was opened',
      intro: 'A dispute has been created and escrow release is frozen until review is completed.',
      details: [
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Reason', value: payload.reasonCode }
      ],
      ctaLabel: 'Open disputes',
      ctaUrl: payload.dashboardUrl
    }),
  dispute_created_admin: (payload) =>
    buildEmail({
      subject: 'New dispute requires review',
      intro: 'A dispute was opened and may need compliance or escrow-agent review.',
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Reason', value: payload.reasonCode }
      ],
      ctaLabel: 'Open admin disputes',
      ctaUrl: payload.adminUrl
    }),
  dispute_message_added_merchant: (payload) =>
    buildEmail({
      subject: 'A dispute message was added',
      intro: 'There is new activity in a dispute linked to your account.',
      details: [
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Author role', value: payload.authorRole }
      ],
      ctaLabel: 'Review dispute',
      ctaUrl: payload.dashboardUrl
    }),
  dispute_message_added_admin: (payload) =>
    buildEmail({
      subject: 'Dispute conversation updated',
      intro: 'A new dispute message was added and the case may require follow-up.',
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Author role', value: payload.authorRole }
      ],
      ctaLabel: 'Open admin disputes',
      ctaUrl: payload.adminUrl
    }),
  dispute_resolved_release_merchant: (payload) =>
    buildEmail({
      subject: 'Dispute resolved with release',
      intro: 'The dispute has been closed and the escrow was resolved in favor of release.',
      details: [
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Notes', value: payload.resolutionNotes }
      ],
      ctaLabel: 'Open disputes',
      ctaUrl: payload.dashboardUrl
    }),
  dispute_resolved_refund_merchant: (payload) =>
    buildEmail({
      subject: 'Dispute resolved with refund',
      intro: 'The dispute has been closed and the escrow was resolved in favor of refund.',
      details: [
        { label: 'Dispute', value: payload.disputeId },
        { label: 'Escrow', value: payload.escrowId },
        { label: 'Notes', value: payload.resolutionNotes }
      ],
      ctaLabel: 'Open disputes',
      ctaUrl: payload.dashboardUrl
    }),
  kyc_submitted_admin: (payload) =>
    buildEmail({
      subject: 'Merchant KYC submitted',
      intro: 'A merchant has submitted KYC and is ready for compliance review.',
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Merchant email', value: payload.merchantEmail },
        { label: 'Submitted by', value: payload.submittedBy }
      ],
      ctaLabel: 'Open admin KYC',
      ctaUrl: payload.adminUrl
    }),
  kyc_approved_merchant: (payload) =>
    buildEmail({
      subject: 'KYC approved',
      intro: 'Your merchant KYC has been approved and the account can move forward with normal operations.',
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'KYC tier', value: payload.kycTier || 'T1' }
      ],
      ctaLabel: 'Open dashboard',
      ctaUrl: payload.dashboardUrl
    }),
  kyc_needs_info_merchant: (payload) =>
    buildEmail({
      subject: 'KYC needs more information',
      intro: 'Your KYC submission was reviewed and needs additional information before approval.',
      details: [
        { label: 'Merchant', value: payload.merchantDisplayName },
        { label: 'Review note', value: payload.reviewReason }
      ],
      ctaLabel: 'Update KYC',
      ctaUrl: payload.dashboardUrl
    })
};

function renderNotificationTemplate(templateKey, payload) {
  const renderer = templates[templateKey];

  if (!renderer) {
    return buildEmail({
      subject: 'Platform notification',
      intro: 'A new platform notification is available.',
      details: [
        { label: 'Template', value: templateKey }
      ]
    });
  }

  return renderer(payload || {});
}

// Password reset email template
templates.password_reset = (p) =>
  buildEmail({
    subject: 'Reset your password',
    intro: `Hi ${p.fullName}, we received a request to reset your password. Click the link below to set a new one. This link expires in 1 hour.`,
    details: [],
    cta: { label: 'Reset Password', url: p.resetUrl }
  });

// Email verification template
templates.email_verification = (p) =>
  buildEmail({
    subject: 'Verify your email address',
    intro: `Hi ${p.fullName}, welcome to ${PLATFORM_NAME}! Please verify your email address by clicking the link below.`,
    details: [],
    cta: { label: 'Verify Email', url: p.verificationUrl }
  });

const smsTemplates = {
  pay_request_created: (p) =>
    `Hi ${p.payerName}, a payment link is ready for ${formatMoney(p.amount, p.currency)}. Open: ${p.publicUrl}`,
  pay_request_regenerated: (p) =>
    `Hi ${p.payerName}, your payment link has been refreshed. New link for ${formatMoney(p.amount, p.currency)}: ${p.publicUrl}`,
  payment_succeeded_payer: (p) =>
    `Payment of ${formatMoney(p.amount, p.currency)} received for order ${p.orderReference}. Thank you!`,
  payment_succeeded_merchant: (p) =>
    `Payment of ${formatMoney(p.amount, p.currency)} from ${p.payerName} verified for order ${p.orderReference}.`,
  escrow_held_merchant: (p) =>
    `${formatMoney(p.amount, p.currency)} held in escrow for order ${p.orderReference}. ID: ${p.escrowId}`,
  dispute_created_merchant: (p) =>
    `Dispute ${p.disputeId} opened on escrow ${p.escrowId}. Reason: ${p.reasonCode}. Check dashboard.`,
  dispute_created_admin: (p) =>
    `New dispute ${p.disputeId} for merchant ${p.merchantDisplayName}. Reason: ${p.reasonCode}.`
};

function renderSmsTemplate(templateKey, payload) {
  const renderer = smsTemplates[templateKey];

  if (!renderer) {
    return `[${PLATFORM_NAME}] You have a new notification (${templateKey}).`;
  }

  return renderer(payload || {});
}

// In-app notification short text renderer
const inAppTemplates = {
  payment_succeeded_merchant: (p) => `Payment of ${formatMoney(p.amount, p.currency)} received from ${p.payerName}.`,
  escrow_held_merchant: (p) => `${formatMoney(p.amount, p.currency)} held in escrow for ${p.orderReference}.`,
  escrow_released_merchant: (p) => `${formatMoney(p.amount, p.currency)} released from escrow ${p.escrowId}.`,
  escrow_refunded_merchant: (p) => `${formatMoney(p.amount, p.currency)} refunded from escrow ${p.escrowId}.`,
  dispute_created_merchant: (p) => `Dispute ${p.disputeId} opened: ${p.reasonCode}.`,
  dispute_message_added_merchant: (p) => `New message on dispute ${p.disputeId}.`,
  dispute_resolved_release_merchant: (p) => `Dispute ${p.disputeId} resolved — funds released.`,
  dispute_resolved_refund_merchant: (p) => `Dispute ${p.disputeId} resolved — funds refunded.`,
  kyc_approved_merchant: () => `Your KYC has been approved! You can now accept payments.`,
  kyc_needs_info_merchant: (p) => `KYC review needs more info: ${p.reviewReason || 'check dashboard'}.`,
  delivery_confirmed_merchant: (p) => `Delivery confirmed for escrow ${p.escrowId}. Release pending.`,
  pay_request_created: (p) => `Payment link created for ${formatMoney(p.amount, p.currency)}.`,
};

function renderInAppTemplate(templateKey, payload) {
  const renderer = inAppTemplates[templateKey];
  if (!renderer) return `You have a new notification.`;
  return renderer(payload || {});
}

module.exports = {
  renderNotificationTemplate,
  renderSmsTemplate,
  renderInAppTemplate
};

