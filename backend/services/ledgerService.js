const { LedgerAccount, LedgerEntry, EscrowCase } = require('../models');
const { LEDGER_ACCOUNT_CODES } = require('../constants/enums');
const { generatePublicId } = require('../utils/id');

async function ensureBaseAccounts() {
  const accounts = [
    {
      code: LEDGER_ACCOUNT_CODES.PLATFORM_CASH_PENDING_SETTLEMENT,
      name: 'Platform cash pending settlement',
      type: 'ASSET'
    },
    {
      code: LEDGER_ACCOUNT_CODES.ESCROW_LIABILITY,
      name: 'Escrow liability',
      type: 'LIABILITY'
    },
    {
      code: LEDGER_ACCOUNT_CODES.MERCHANT_RECEIVABLE,
      name: 'Merchant receivable',
      type: 'LIABILITY'
    },
    {
      code: LEDGER_ACCOUNT_CODES.PLATFORM_CASH_SETTLED,
      name: 'Platform cash settled',
      type: 'ASSET'
    },
    {
      code: LEDGER_ACCOUNT_CODES.CUSTOMER_REFUND_CLEARING,
      name: 'Customer refund clearing',
      type: 'LIABILITY'
    },
    {
      code: LEDGER_ACCOUNT_CODES.PAYOUT_PAYABLE,
      name: 'Payout payable',
      type: 'LIABILITY'
    }
  ];

  await Promise.all(
    accounts.map((account) =>
      LedgerAccount.findOneAndUpdate({ code: account.code }, account, {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true
      })
    )
  );
}

async function recordFunding({ merchantAccountId, orderId, paymentAttemptId, amount, currency, statusReason }) {
  await ensureBaseAccounts();

  const cashAccount = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.PLATFORM_CASH_PENDING_SETTLEMENT
  });
  const escrowLiability = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.ESCROW_LIABILITY
  });

  const escrow = await EscrowCase.create({
    publicId: generatePublicId('esc'),
    merchantAccountId,
    orderId,
    paymentAttemptId,
    status: 'HELD',
    heldAmount: amount,
    heldAt: new Date(),
    settlementDate: new Date(),
    autoReleaseAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    refundDeadlineAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
    statusReason
  });

  const entryGroupId = generatePublicId('leg');

  await LedgerEntry.insertMany([
    {
      ledgerAccountId: cashAccount._id,
      escrowCaseId: escrow._id,
      paymentAttemptId,
      entryGroupId,
      direction: 'DEBIT',
      amount,
      currency,
      description: 'Funds received into platform pending settlement'
    },
    {
      ledgerAccountId: escrowLiability._id,
      escrowCaseId: escrow._id,
      paymentAttemptId,
      entryGroupId,
      direction: 'CREDIT',
      amount,
      currency,
      description: 'Escrow liability created'
    }
  ]);

  return escrow;
}

async function recordRelease({ escrowId, amount, currency, description }) {
  await ensureBaseAccounts();

  const escrowLiability = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.ESCROW_LIABILITY
  });
  const merchantReceivable = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.MERCHANT_RECEIVABLE
  });
  const entryGroupId = generatePublicId('leg');

  await LedgerEntry.insertMany([
    {
      ledgerAccountId: escrowLiability._id,
      escrowCaseId: escrowId,
      entryGroupId,
      direction: 'DEBIT',
      amount,
      currency,
      description
    },
    {
      ledgerAccountId: merchantReceivable._id,
      escrowCaseId: escrowId,
      entryGroupId,
      direction: 'CREDIT',
      amount,
      currency,
      description: 'Merchant receivable recognized'
    }
  ]);

  return EscrowCase.findByIdAndUpdate(
    escrowId,
    {
      status: 'RELEASED',
      releasedAmount: amount,
      releasedAt: new Date(),
      releaseFrozen: false
    },
    { new: true }
  );
}

async function recordRefund({ escrowId, amount, currency, description }) {
  await ensureBaseAccounts();

  const escrowLiability = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.ESCROW_LIABILITY
  });
  const refundClearing = await LedgerAccount.findOne({
    code: LEDGER_ACCOUNT_CODES.CUSTOMER_REFUND_CLEARING
  });
  const entryGroupId = generatePublicId('leg');

  await LedgerEntry.insertMany([
    {
      ledgerAccountId: escrowLiability._id,
      escrowCaseId: escrowId,
      entryGroupId,
      direction: 'DEBIT',
      amount,
      currency,
      description
    },
    {
      ledgerAccountId: refundClearing._id,
      escrowCaseId: escrowId,
      entryGroupId,
      direction: 'CREDIT',
      amount,
      currency,
      description: 'Customer refund clearing recognized'
    }
  ]);

  return EscrowCase.findByIdAndUpdate(
    escrowId,
    {
      status: 'REFUNDED',
      refundedAmount: amount,
      releaseFrozen: false,
      statusReason: description
    },
    { new: true }
  );
}

module.exports = {
  ensureBaseAccounts,
  recordFunding,
  recordRelease,
  recordRefund
};
