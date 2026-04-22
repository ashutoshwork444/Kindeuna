const orderService = require('../../services/orderService');
const { Order } = require('../../models');
const { AppError } = require('../../lib/errors');
const auditService = require('../../services/auditService');
const { assertMerchantAccess } = require('../../utils/access');

jest.mock('../../models', () => ({
  Order: { findOne: jest.fn(), create: jest.fn(), find: jest.fn() }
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

jest.mock('../../utils/id', () => ({
  generatePublicId: jest.fn().mockReturnValue('mocked_id')
}));

jest.mock('../../utils/money', () => ({
  toMoneyUnit: jest.fn().mockImplementation((val) => val)
}));

jest.mock('../../utils/access', () => ({
  assertMerchantAccess: jest.fn()
}));

jest.mock('../../utils/mongo', () => ({
  idOrPublicIdQuery: jest.fn().mockReturnValue({})
}));

jest.mock('../../services/auditService', () => ({
  writeAuditLog: jest.fn()
}));

describe('orderService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const mockUser = { id: 'user1' };

  describe('createOrder', () => {
    it('should throw AppError if order is duplicate', async () => {
      Order.findOne.mockResolvedValue({});
      await expect(orderService.createOrder(mockUser, { merchantAccountId: 'm1', externalOrderId: 'ext1' })).rejects.toThrow(AppError);
    });

    it('should create an order successfully', async () => {
      Order.findOne.mockResolvedValue(null);
      const mockOrder = { _id: 'order1' };
      Order.create.mockResolvedValue(mockOrder);

      const result = await orderService.createOrder(mockUser, {
        merchantAccountId: 'm1',
        externalOrderId: 'ext1',
        totalAmount: 1000,
        items: [{ sku: '1', quantity: 1, unitAmount: 1000 }]
      });

      expect(assertMerchantAccess).toHaveBeenCalledWith(mockUser, 'm1');
      expect(Order.create).toHaveBeenCalled();
      expect(auditService.writeAuditLog).toHaveBeenCalled();
      expect(result).toEqual(mockOrder);
    });
  });

  describe('cancelOrder', () => {
    it('should throw AppError if order does not exist', async () => {
      Order.findOne.mockResolvedValue(null);
      await expect(orderService.cancelOrder(mockUser, 'ref1')).rejects.toThrow(AppError);
    });

    it('should throw AppError if order is already cancelled', async () => {
      Order.findOne.mockResolvedValue({ status: 'CANCELLED', merchantAccountId: 'm1' });
      await expect(orderService.cancelOrder(mockUser, 'ref1')).rejects.toThrow(AppError);
    });

    it('should cancel the order', async () => {
      const mockOrder = { status: 'OPEN', merchantAccountId: 'm1', save: jest.fn() };
      Order.findOne.mockResolvedValue(mockOrder);

      await orderService.cancelOrder(mockUser, 'ref1');

      expect(mockOrder.status).toBe('CANCELLED');
      expect(mockOrder.save).toHaveBeenCalled();
      expect(auditService.writeAuditLog).toHaveBeenCalled();
    });
  });
});
