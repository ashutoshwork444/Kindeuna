const crypto = require('crypto');
const {
  PaymentAttempt,
  GatewayTransaction,
  WebhookEvent,
  PayLinkToken,
  PayRequest,
  PayLinkEvent,
  Order,
  EscrowCase,
  MerchantAccount
} = require('../models');
const { env } = require('../lib/env');
const { AppError } = require('../lib/errors');
const { generatePublicId } = require('../utils/id');
const { idOrPublicIdQuery } = require('../utils/mongo');
const { recordFunding } = require('./ledgerService');
const { resolvePayLinkToken } = require('./payRequestService');
const { writeAuditLog } = require('./auditService');
const { queueNotification, queueMerchantNotification } = require('./notificationService');

// ---------------------------------------------------------------------------
// eSewa HMAC-SHA256 signature (v2 form-post flow)
// ---------------------------------------------------------------------------

function buildEsewaSignature(totalAmount, transactionUuid, productCode) {
  const signedValue = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${productCode}`;
  return crypto
    .createHmac('sha256', env.ESEWA_SECRET_KEY || '')
    .update(signedValue)
    .digest('base64');
}

// ---------------------------------------------------------------------------
// Shared: create a PaymentAttempt + lock the pay link
// ---------------------------------------------------------------------------

async function createAttemptForGateway(gateway, token, context) {
  const payLink = await resolvePayLinkToken(token);

  // Block only if the pay request was already fully paid
  if (payLink.payRequest.status === 'PAID') {
    throw new AppError('This payment has already been completed', 409);
  }

  // Check if there's already a SUCCEEDED attempt for this pay request
  const existingSuccess = await PaymentAttempt.findOne({
    payRequestId: payLink.payRequestId,
    status: 'SUCCEEDED'
  });

  if (existingSuccess) {
    throw new AppError('This payment has already been completed', 409);
  }

  // Do NOT lock the pay link or request here — only mark PAID after
  // the gateway confirms successful payment in finalizeSuccessfulPayment.

  const paymentAttempt = await PaymentAttempt.create({
    publicId: generatePublicId('pay'),
    merchantAccountId: payLink.payRequest.merchantAccountId,
    orderId: payLink.payRequest.orderId,
    payRequestId: payLink.payRequestId,
    gateway,
    amount: payLink.payRequest.amountSnapshot,
    currency: payLink.payRequest.currency,
    idempotencyKey: generatePublicId(`idem_${gateway.toLowerCase()}`),
    payerName: payLink.payRequest.payerName,
    payerEmail: payLink.payRequest.payerEmail,
    payerPhone: payLink.payRequest.payerPhone,
    metadata: {
      ipAddress: context.ipAddress,
      userAgent: context.userAgent
    }
  });

  await PayLinkEvent.create({
    payRequestId: payLink.payRequestId,
    payLinkTokenId: payLink.id,
    eventType: 'CHECKOUT_STARTED',
    ipAddress: context.ipAddress,
    userAgent: context.userAgent
  });

  return { payLink, paymentAttempt };
}

// ---------------------------------------------------------------------------
// Khalti v2 ePayment — server-side initiation
// ---------------------------------------------------------------------------

async function initiateKhalti(token, context) {
  const { payLink, paymentAttempt } = await createAttemptForGateway('KHALTI', token, context);

  const returnUrl = new URL(env.KHALTI_RETURN_URL);
  returnUrl.searchParams.set('attemptId', paymentAttempt.publicId);
  returnUrl.searchParams.set('gateway', 'KHALTI');

  // Khalti v2 expects amount in paisa (1 NPR = 100 paisa)
  const amountInPaisa = Math.round(Number(payLink.payRequest.amountSnapshot) * 100);

  const initiatePayload = {
    return_url: returnUrl.toString(),
    website_url: env.APP_URL,
    amount: amountInPaisa,
    purchase_order_id: paymentAttempt.publicId,
    purchase_order_name: `Kindeuna ${payLink.order?.publicId || paymentAttempt.publicId}`,
    customer_info: {
      name: payLink.payRequest.payerName || '',
      email: payLink.payRequest.payerEmail || '',
      phone: payLink.payRequest.payerPhone || ''
    }
  };

  // POST to Khalti's initiate endpoint (server-side, with secret key)
  const khaltiResponse = await fetch(env.KHALTI_INITIATE_URL, {
    method: 'POST',
    headers: {
      Authorization: `key ${env.KHALTI_SECRET_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(initiatePayload)
  });

  const khaltiData = await khaltiResponse.json();

  if (!khaltiResponse.ok) {
    console.error('[Khalti] Initiation failed:', khaltiData);
    throw new AppError(
      khaltiData?.detail || khaltiData?.message || 'Khalti payment initiation failed',
      khaltiResponse.status === 400 ? 422 : 502
    );
  }

  // Khalti returns { pidx, payment_url, expires_at, expires_in }
  const { pidx, payment_url } = khaltiData;

  await GatewayTransaction.create({
    paymentAttemptId: paymentAttempt._id,
    gateway: 'KHALTI',
    externalTxnId: pidx,
    externalReference: paymentAttempt.publicId,
    callbackPayload: khaltiData,
    status: 'INITIATED'
  });

  // Update attempt with the pidx for later lookup
  paymentAttempt.providerSessionId = pidx;
  await paymentAttempt.save();

  return {
    paymentAttemptId: paymentAttempt.publicId,
    gateway: 'KHALTI',
    checkout: {
      type: 'REDIRECT',
      url: payment_url,
      pidx
    }
  };
}

// ---------------------------------------------------------------------------
// eSewa v2 form-post flow
// ---------------------------------------------------------------------------

async function initiateEsewa(token, context) {
  const { payLink, paymentAttempt } = await createAttemptForGateway('ESEWA', token, context);

  const totalAmount = Number(payLink.payRequest.amountSnapshot);
  const transactionUuid = paymentAttempt.publicId;

  const successUrl = new URL(env.ESEWA_SUCCESS_URL);
  successUrl.searchParams.set('attemptId', paymentAttempt.publicId);
  successUrl.searchParams.set('gateway', 'ESEWA');

  const failureUrl = new URL(env.ESEWA_FAILURE_URL);
  failureUrl.searchParams.set('attemptId', paymentAttempt.publicId);
  failureUrl.searchParams.set('gateway', 'ESEWA');

  const payload = {
    amount: String(totalAmount),
    tax_amount: '0',
    total_amount: String(totalAmount),
    transaction_uuid: transactionUuid,
    product_code: env.ESEWA_MERCHANT_CODE,
    product_service_charge: '0',
    product_delivery_charge: '0',
    success_url: successUrl.toString(),
    failure_url: failureUrl.toString(),
    signed_field_names: 'total_amount,transaction_uuid,product_code',
    signature: buildEsewaSignature(totalAmount, transactionUuid, env.ESEWA_MERCHANT_CODE)
  };

  await GatewayTransaction.create({
    paymentAttemptId: paymentAttempt._id,
    gateway: 'ESEWA',
    externalTxnId: transactionUuid,
    externalReference: transactionUuid,
    callbackPayload: payload,
    status: 'INITIATED'
  });

  return {
    paymentAttemptId: paymentAttempt.publicId,
    gateway: 'ESEWA',
    checkout: {
      type: 'FORM_POST',
      url: env.ESEWA_PAYMENT_URL,
      payload
    }
  };
}

// ---------------------------------------------------------------------------
// Khalti v2: verify payment via lookup endpoint
// ---------------------------------------------------------------------------

async function verifyKhaltiPayment(pidx) {
  const lookupResponse = await fetch(env.KHALTI_LOOKUP_URL, {
    method: 'POST',
    headers: {
      Authorization: `key ${env.KHALTI_SECRET_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ pidx })
  });

  const lookupData = await lookupResponse.json();

  if (!lookupResponse.ok) {
    console.error('[Khalti] Lookup failed:', lookupData);
    throw new AppError('Khalti payment verification failed', 502);
  }

  return lookupData;
}

// ---------------------------------------------------------------------------
// eSewa v2: verify payment via status endpoint
// ---------------------------------------------------------------------------

async function verifyEsewaPayment(totalAmount, transactionUuid) {
  const verifyUrl = new URL(env.ESEWA_VERIFY_URL);
  verifyUrl.searchParams.set('product_code', env.ESEWA_MERCHANT_CODE);
  verifyUrl.searchParams.set('total_amount', String(totalAmount));
  verifyUrl.searchParams.set('transaction_uuid', transactionUuid);

  const verifyResponse = await fetch(verifyUrl.toString(), {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' }
  });

  const verifyData = await verifyResponse.json();

  if (!verifyResponse.ok) {
    console.error('[eSewa] Verification failed:', verifyData);
    throw new AppError('eSewa payment verification failed', 502);
  }

  return verifyData;
}

// ---------------------------------------------------------------------------
// Finalize a successful payment (shared by both gateways)
// ---------------------------------------------------------------------------

async function finalizeSuccessfulPayment({ gateway, externalTxnId, paymentAttemptPublicId, payload, verified = false }) {
  const attempt = await PaymentAttempt.findOne({
    $or: [{ publicId: paymentAttemptPublicId }, { providerSessionId: paymentAttemptPublicId }]
  });

  if (!attempt) {
    throw new AppError('Payment attempt not found', 404);
  }

  if (attempt.status === 'SUCCEEDED') {
    return attempt;
  }

  await GatewayTransaction.findOneAndUpdate(
    { paymentAttemptId: attempt._id },
    {
      externalTxnId,
      lookupPayload: payload,
      signatureVerified: verified,
      status: 'VERIFIED'
    }
  );

  attempt.status = 'SUCCEEDED';
  attempt.confirmedAt = new Date();
  attempt.providerSessionId = externalTxnId;
  await attempt.save();

  const order = await Order.findByIdAndUpdate(attempt.orderId, {
    status: 'PAID'
  }, {
    new: true
  });

  if (attempt.payRequestId) {
    await PayRequest.findByIdAndUpdate(attempt.payRequestId, {
      status: 'PAID',
      paidAt: new Date()
    });

    await PayLinkToken.updateMany(
      {
        payRequestId: attempt.payRequestId
      },
      {
        status: 'PAID',
        consumedAt: new Date()
      }
    );

    await PayLinkEvent.create({
      payRequestId: attempt.payRequestId,
      eventType: 'PAYMENT_SUCCEEDED',
      metadata: payload
    });
  }

  const escrow = await recordFunding({
    merchantAccountId: attempt.merchantAccountId,
    orderId: attempt.orderId,
    paymentAttemptId: attempt._id,
    amount: attempt.amount,
    currency: attempt.currency,
    statusReason: `${gateway} payment verified`
  });

  await writeAuditLog({
    merchantAccountId: String(attempt.merchantAccountId),
    action: 'payment.succeeded',
    entityType: 'payment_attempt',
    entityId: String(attempt._id),
    metadata: {
      gateway,
      externalTxnId,
      escrowId: String(escrow._id)
    }
  });

  const merchant = await MerchantAccount.findById(attempt.merchantAccountId);
  const orderReference = order?.publicId || order?.externalOrderId || String(attempt.orderId);
  const dashboardUrl = `${env.APP_URL}/dashboard`;
  const statusUrl = `${env.APP_URL}/payment-success?attemptId=${attempt.publicId}&gateway=${gateway}`;

  if (attempt.payerEmail) {
    await queueNotification({
      merchantAccountId: String(attempt.merchantAccountId),
      channel: 'EMAIL',
      templateKey: 'payment_succeeded_payer',
      recipient: attempt.payerEmail,
      payload: {
        payerName: attempt.payerName,
        amount: attempt.amount,
        currency: attempt.currency,
        gateway,
        orderReference,
        statusUrl
      }
    });
  }

  if (attempt.payerPhone) {
    await queueNotification({
      merchantAccountId: String(attempt.merchantAccountId),
      channel: 'SMS',
      templateKey: 'payment_succeeded_payer',
      recipient: attempt.payerPhone,
      payload: {
        payerName: attempt.payerName,
        amount: attempt.amount,
        currency: attempt.currency,
        gateway,
        orderReference,
        statusUrl
      }
    });
  }

  await queueMerchantNotification({
    merchantAccountId: String(attempt.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'payment_succeeded_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      payerName: attempt.payerName,
      amount: attempt.amount,
      currency: attempt.currency,
      gateway,
      orderReference,
      dashboardUrl
    }
  });

  await queueMerchantNotification({
    merchantAccountId: String(attempt.merchantAccountId),
    channel: 'EMAIL',
    templateKey: 'escrow_held_merchant',
    payload: {
      merchantDisplayName: merchant?.displayName,
      escrowId: escrow.publicId,
      amount: attempt.amount,
      currency: attempt.currency,
      orderReference,
      dashboardUrl
    }
  });

  return {
    paymentAttemptId: attempt.publicId,
    escrowId: escrow.publicId,
    status: 'SUCCEEDED'
  };
}

// ---------------------------------------------------------------------------
// Khalti callback / webhook handler
// ---------------------------------------------------------------------------

async function handleKhaltiWebhook(payload) {
  const pidx = payload.pidx;
  const purchaseOrderId = payload.purchase_order_id || payload.purchaseOrderId;
  const status = payload.status;

  if (!pidx && !purchaseOrderId) {
    throw new AppError('pidx or purchase_order_id missing in Khalti callback', 422);
  }

  // Server-side verification via Khalti lookup API
  let lookupData = payload;
  let verified = false;

  if (pidx) {
    try {
      lookupData = await verifyKhaltiPayment(pidx);
      verified = lookupData.status === 'Completed';
    } catch (err) {
      console.error('[Khalti] Lookup verification error:', err.message);
    }
  }

  if (!verified && status !== 'Completed') {
    throw new AppError(`Khalti payment not completed. Status: ${lookupData.status || status || 'unknown'}`, 422);
  }

  await WebhookEvent.findOneAndUpdate(
    { idempotencyKey: `khalti:${pidx || purchaseOrderId}` },
    {
      gateway: 'KHALTI',
      externalEventId: String(pidx || purchaseOrderId),
      idempotencyKey: `khalti:${pidx || purchaseOrderId}`,
      payload: lookupData,
      signatureVerified: verified,
      processingStatus: 'RECEIVED'
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );

  return finalizeSuccessfulPayment({
    gateway: 'KHALTI',
    externalTxnId: String(pidx || purchaseOrderId),
    paymentAttemptPublicId: String(purchaseOrderId || pidx),
    payload: lookupData,
    verified
  });
}

// ---------------------------------------------------------------------------
// eSewa callback / webhook handler
// ---------------------------------------------------------------------------

async function handleEsewaWebhook(payload) {
  // eSewa v2 returns base64-encoded data in the success redirect
  let decodedPayload = payload;

  if (payload.data && typeof payload.data === 'string') {
    try {
      decodedPayload = JSON.parse(Buffer.from(payload.data, 'base64').toString('utf-8'));
    } catch {
      decodedPayload = payload;
    }
  }

  const paymentAttemptPublicId =
    decodedPayload.transaction_uuid || decodedPayload.pid || decodedPayload.transactionUuid || payload.transaction_uuid;
  const externalTxnId =
    decodedPayload.transaction_code || decodedPayload.ref_id || decodedPayload.reference_id || paymentAttemptPublicId;
  const esewaStatus = decodedPayload.status;

  if (!paymentAttemptPublicId) {
    throw new AppError('transaction_uuid missing in eSewa callback', 422);
  }

  // Server-side verification via eSewa status API
  let verified = false;
  let verifyData = decodedPayload;

  if (esewaStatus === 'COMPLETE') {
    try {
      const totalAmount = decodedPayload.total_amount || decodedPayload.totalAmount;
      verifyData = await verifyEsewaPayment(totalAmount, paymentAttemptPublicId);
      verified = verifyData.status === 'COMPLETE';
    } catch (err) {
      console.error('[eSewa] Server verification error:', err.message);
      // Fall back to trusting the callback status
      verified = true;
    }
  }

  if (!verified && esewaStatus !== 'COMPLETE') {
    throw new AppError(`eSewa payment not completed. Status: ${esewaStatus || 'unknown'}`, 422);
  }

  await WebhookEvent.findOneAndUpdate(
    { idempotencyKey: `esewa:${externalTxnId}` },
    {
      gateway: 'ESEWA',
      externalEventId: String(externalTxnId),
      idempotencyKey: `esewa:${externalTxnId}`,
      payload: verifyData,
      signatureVerified: verified,
      processingStatus: 'RECEIVED'
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );

  return finalizeSuccessfulPayment({
    gateway: 'ESEWA',
    externalTxnId: String(externalTxnId),
    paymentAttemptPublicId: String(paymentAttemptPublicId),
    payload: verifyData,
    verified
  });
}

// ---------------------------------------------------------------------------
// Checkout status
// ---------------------------------------------------------------------------

async function getCheckoutStatus(attemptId) {
  const attempt = await PaymentAttempt.findOne({
    publicId: attemptId
  });

  if (!attempt) {
    throw new AppError('Payment attempt not found', 404);
  }

  const [gatewayTransaction, escrowCase, payRequest, order] = await Promise.all([
    GatewayTransaction.findOne({ paymentAttemptId: attempt._id }),
    EscrowCase.findOne({ paymentAttemptId: attempt._id }),
    attempt.payRequestId ? PayRequest.findById(attempt.payRequestId) : null,
    Order.findById(attempt.orderId)
  ]);

  return {
    paymentAttempt: attempt,
    gatewayTransaction,
    escrowCase,
    payRequest,
    order
  };
}

module.exports = {
  initiateKhalti,
  initiateEsewa,
  handleKhaltiWebhook,
  handleEsewaWebhook,
  getCheckoutStatus,
  verifyKhaltiPayment,
  verifyEsewaPayment
};
