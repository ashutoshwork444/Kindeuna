process.env.JWT_ACCESS_SECRET = 'super_secret_jwt_access_key12345';
process.env.JWT_REFRESH_SECRET = 'super_secret_jwt_refresh_key12345';
process.env.ESEWA_SECRET_KEY = 'super_secret_esewa_key_1234567890';
const checkoutService = require('../../services/checkoutService');
const { PaymentAttempt, GatewayTransaction, WebhookEvent } = require('../../models');

jest.mock('../../models', () => ({
  PaymentAttempt: { findOne: jest.fn(), create: jest.fn(), findByIdAndUpdate: jest.fn() },
  GatewayTransaction: { create: jest.fn(), findOneAndUpdate: jest.fn(), findOne: jest.fn() },
  WebhookEvent: { findOneAndUpdate: jest.fn() },
  PayLinkToken: { updateMany: jest.fn() },
  PayRequest: { findByIdAndUpdate: jest.fn() },
  PayLinkEvent: { create: jest.fn() },
  Order: { findByIdAndUpdate: jest.fn(), findById: jest.fn() },
  EscrowCase: { findOne: jest.fn() },
  MerchantAccount: { findById: jest.fn() }
}));

jest.mock('../../services/payRequestService', () => ({
  resolvePayLinkToken: jest.fn()
}));

jest.mock('../../services/notificationService', () => ({
  queueNotification: jest.fn(),
  queueMerchantNotification: jest.fn()
}));

jest.mock('../../services/auditService', () => ({
  writeAuditLog: jest.fn()
}));

jest.mock('../../services/ledgerService', () => ({
  recordFunding: jest.fn()
}));

jest.mock('../../utils/id', () => ({
  generatePublicId: jest.fn().mockReturnValue('mocked_id')
}));

global.fetch = jest.fn(() =>
  Promise.resolve({
    json: () => Promise.resolve({ pidx: 'pidx1', payment_url: 'url' }),
    ok: true
  })
);

describe('checkoutService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('getCheckoutStatus', () => {
    it('should throw an error if payment attempt is not found', async () => {
      PaymentAttempt.findOne.mockResolvedValue(null);
      await expect(checkoutService.getCheckoutStatus('pid')).rejects.toThrow('Payment attempt not found');
    });

    it('should return checkout status successfully', async () => {
      PaymentAttempt.findOne.mockResolvedValue({ _id: 'pa1', orderId: 'o1' });
      const result = await checkoutService.getCheckoutStatus('pid');
      expect(result).toHaveProperty('paymentAttempt');
    });
  });
});
