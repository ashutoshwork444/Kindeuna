const adminService = require('../../services/adminService');
const { KycProfile, MerchantAccount, Dispute, EscrowCase } = require('../../models');
const { AppError } = require('../../lib/errors');
const ledgerService = require('../../services/ledgerService');
const auditService = require('../../services/auditService');

jest.mock('../../models', () => ({
  KycProfile: { findById: jest.fn(), find: jest.fn() },
  MerchantAccount: { findById: jest.fn() },
  Dispute: { findById: jest.fn(), find: jest.fn() },
  EscrowCase: { findById: jest.fn(), find: jest.fn() }
}));

jest.mock('../../lib/errors', () => {
  class AppError extends Error {
    constructor(message, statusCode) {
      super(message);
      this.statusCode = statusCode;
    }
  }
  return { AppError };
});

jest.mock('../../services/ledgerService', () => ({
  recordRelease: jest.fn(),
  recordRefund: jest.fn()
}));

jest.mock('../../services/auditService', () => ({
  writeAuditLog: jest.fn()
}));

jest.mock('../../services/notificationService', () => ({
  queueMerchantNotification: jest.fn()
}));

describe('adminService', () => {
  const mockUser = { id: 'admin1' };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('reviewKyc', () => {
    it('should review KYC and approve it', async () => {
      const mockKyc = { _id: 'kyc1', merchantAccountId: 'm1', save: jest.fn() };
      KycProfile.findById.mockResolvedValue(mockKyc);
      const mockMerchant = { _id: 'm1', save: jest.fn() };
      MerchantAccount.findById.mockResolvedValue(mockMerchant);

      await adminService.reviewKyc(mockUser, 'kyc1', 'APPROVE', 'Looks good');

      expect(mockKyc.status).toBe('APPROVED');
      expect(mockKyc.save).toHaveBeenCalled();
      expect(mockMerchant.status).toBe('ACTIVE');
      expect(mockMerchant.save).toHaveBeenCalled();
      expect(auditService.writeAuditLog).toHaveBeenCalled();
    });

    it('should throw Error if invalid action', async () => {
      KycProfile.findById.mockResolvedValue({ _id: 'kyc1' });
      await expect(adminService.reviewKyc(mockUser, 'kyc1', 'INVALID', '')).rejects.toThrow(AppError);
    });
  });

  describe('adminReleaseEscrow', () => {
    it('should release escrow manually', async () => {
      EscrowCase.findById.mockResolvedValue({ _id: 'esc1', status: 'HELD', merchantAccountId: 'm1', heldAmount: 1000 });
      await adminService.adminReleaseEscrow(mockUser, 'esc1', 'Admin decision');
      expect(ledgerService.recordRelease).toHaveBeenCalled();
      expect(auditService.writeAuditLog).toHaveBeenCalled();
    });

    it('should throw if escrow not found', async () => {
      EscrowCase.findById.mockResolvedValue(null);
      await expect(adminService.adminReleaseEscrow(mockUser, 'esc1')).rejects.toThrow(AppError);
    });
  });
});
