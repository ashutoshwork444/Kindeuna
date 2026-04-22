const ledgerService = require('../../services/ledgerService');
const { LedgerAccount, LedgerEntry, EscrowCase } = require('../../models');

jest.mock('../../models', () => ({
  LedgerAccount: { findOneAndUpdate: jest.fn(), findOne: jest.fn() },
  LedgerEntry: { insertMany: jest.fn() },
  EscrowCase: { create: jest.fn(), findByIdAndUpdate: jest.fn() }
}));

jest.mock('../../utils/id', () => ({
  generatePublicId: jest.fn().mockReturnValue('mocked_id')
}));

describe('ledgerService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('ensureBaseAccounts', () => {
    it('should create base accounts if they do not exist', async () => {
      LedgerAccount.findOneAndUpdate.mockResolvedValue({});
      await ledgerService.ensureBaseAccounts();
      expect(LedgerAccount.findOneAndUpdate).toHaveBeenCalledTimes(6);
    });
  });

  describe('recordFunding', () => {
    it('should record funding entry and create escrow case', async () => {
      LedgerAccount.findOneAndUpdate.mockResolvedValue({});
      LedgerAccount.findOne.mockReturnValue({ _id: 'acc1' });
      EscrowCase.create.mockResolvedValue({ _id: 'esc1' });
      LedgerEntry.insertMany.mockResolvedValue([]);

      const result = await ledgerService.recordFunding({
        merchantAccountId: 'm1',
        orderId: 'o1',
        paymentAttemptId: 'pa1',
        amount: 1000,
        currency: 'NPR',
        statusReason: 'Paid'
      });

      expect(LedgerAccount.findOne).toHaveBeenCalledTimes(2);
      expect(EscrowCase.create).toHaveBeenCalled();
      expect(LedgerEntry.insertMany).toHaveBeenCalled();
      expect(result._id).toBe('esc1');
    });
  });

  describe('recordRelease', () => {
    it('should record release entries and update escrow status', async () => {
      LedgerAccount.findOneAndUpdate.mockResolvedValue({});
      LedgerAccount.findOne.mockReturnValue({ _id: 'acc1' });
      EscrowCase.findByIdAndUpdate.mockResolvedValue({ status: 'RELEASED' });

      const result = await ledgerService.recordRelease({
        escrowId: 'esc1',
        amount: 1000,
        currency: 'NPR',
        description: 'Released'
      });

      expect(LedgerAccount.findOne).toHaveBeenCalledTimes(2);
      expect(LedgerEntry.insertMany).toHaveBeenCalled();
      expect(EscrowCase.findByIdAndUpdate).toHaveBeenCalled();
      expect(result.status).toBe('RELEASED');
    });
  });
});
