const jwt = require('jsonwebtoken');
const authService = require('../../services/authService');
const { User, RefreshToken, MerchantAccount, MerchantMembership, KycProfile } = require('../../models');
process.env.JWT_ACCESS_SECRET = 'super_secret_jwt_access_key12345';
process.env.JWT_REFRESH_SECRET = 'super_secret_jwt_refresh_key12345';
const bcrypt = require('bcryptjs');
const { AppError } = require('../../lib/errors');
const auditService = require('../../services/auditService');
const notificationService = require('../../services/notificationService');

jest.mock('../../models', () => ({
  User: { findOne: jest.fn(), findById: jest.fn(), create: jest.fn() },
  RefreshToken: { findOne: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
  MerchantAccount: { create: jest.fn() },
  MerchantMembership: { find: jest.fn(), create: jest.fn() },
  KycProfile: { create: jest.fn() }
}));

jest.mock('../../lib/env', () => ({
  env: {
    JWT_ACCESS_SECRET: 'secret',
    JWT_ACCESS_TTL: '15m',
    JWT_REFRESH_TTL: '7d',
    APP_URL: 'http://localhost'
  }
}));

jest.mock('../../services/auditService', () => ({
  writeAuditLog: jest.fn()
}));

jest.mock('../../services/notificationService', () => ({
  queueNotification: jest.fn()
}));

jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed_password'),
  compare: jest.fn()
}));



describe('authService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('login', () => {
    it('should throw AppError if user not found', async () => {
      User.findOne.mockResolvedValue(null);
      await expect(authService.login({ email: 'test@test.com', password: 'password' })).rejects.toThrow(AppError);
    });

    it('should throw AppError if password does not match', async () => {
      User.findOne.mockResolvedValue({ _id: 'user1', email: 'test@test.com', passwordHash: 'hash' });
      bcrypt.compare.mockResolvedValue(false);
      await expect(authService.login({ email: 'test@test.com', password: 'password' })).rejects.toThrow(AppError);
    });

    it('should return tokens if login is successful', async () => {
      const mockUser = { _id: 'user1', email: 'test@test.com', passwordHash: 'hash', primaryRole: 'MERCHANT_ADMIN' };
      User.findOne.mockResolvedValue(mockUser);
      User.findById.mockResolvedValue(mockUser); // for getUserProfile
      bcrypt.compare.mockResolvedValue(true);
      MerchantMembership.find.mockReturnValue({
        populate: jest.fn().mockResolvedValue([])
      });

      const result = await authService.login({ email: 'test@test.com', password: 'password' });
      expect(result).toHaveProperty('accessToken');
      expect(result).toHaveProperty('refreshToken');
      expect(result.user).toHaveProperty('email', 'test@test.com');
    });
  });

  describe('register', () => {
    it('should throw AppError if email already exists', async () => {
      User.findOne.mockResolvedValue({ email: 'test@test.com' });
      await expect(authService.register({ email: 'test@test.com', password: 'password' })).rejects.toThrow(AppError);
    });

    it('should register a new user and issue tokens', async () => {
      User.findOne.mockResolvedValue(null);
      const mockUser = { _id: 'newuser', email: 'test@test.com', fullName: 'Test User' };
      User.create.mockResolvedValue(mockUser);
      User.findById.mockResolvedValue(mockUser);
      MerchantAccount.create.mockResolvedValue({ _id: 'merchant1', displayName: 'Test Merchant' });
      MerchantMembership.find.mockReturnValue({
        populate: jest.fn().mockResolvedValue([])
      });

      const result = await authService.register({
        email: 'test@test.com',
        password: 'password',
        fullName: 'Test User'
      });

      expect(User.create).toHaveBeenCalled();
      expect(MerchantAccount.create).toHaveBeenCalled();
      expect(auditService.writeAuditLog).toHaveBeenCalled();
      expect(notificationService.queueNotification).toHaveBeenCalledTimes(2);
      expect(result).toHaveProperty('accessToken');
    });
  });
});
