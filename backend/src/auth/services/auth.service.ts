/**
 * 认证服务
 * 处理用户注册、登录、登出等业务逻辑
 */

import User, { IUserDocument } from '@models/User';
import jwtService, { TokenPair } from './jwt.service';
import { IJWTPayload, AppError, ErrorCode } from '@types';
import logger from '@common/utils/logger';

/**
 * 注册参数接口
 */
export interface RegisterParams {
  username: string;
  email: string;
  password: string;
}

/**
 * 登录参数接口
 */
export interface LoginParams {
  email: string;
  password: string;
}

/**
 * 认证服务类
 */
class AuthService {
  /**
   * 用户注册
   */
  async register(params: RegisterParams): Promise<{ user: IUserDocument; tokens: TokenPair }> {
    const { username, email, password } = params;

    try {
      // 1. 检查邮箱是否已存在
      const existingEmail = await User.findByEmail(email);
      if (existingEmail) {
        throw new AppError(ErrorCode.EMAIL_ALREADY_EXISTS, 'Email already exists', 400);
      }

      // 2. 检查用户名是否已存在
      const existingUsername = await User.findByUsername(username);
      if (existingUsername) {
        throw new AppError(ErrorCode.USERNAME_ALREADY_EXISTS, 'Username already exists', 400);
      }

      // 3. 创建用户
      const user = new User({
        username,
        email,
        passwordHash: password, // pre-save hook 会自动加密
      });

      await user.save();

      logger.info('User registered successfully', {
        userId: user._id.toString(),
        username: user.username,
        email: user.email,
      });

      // 4. 生成 Token
      const tokens = this.generateUserTokens(user);

      // 5. 存储 Refresh Token
      await jwtService.storeRefreshToken(user._id.toString(), tokens.refreshToken);

      return { user, tokens };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('User registration failed', error, { username, email });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Registration failed', 500);
    }
  }

  /**
   * 用户登录
   */
  async login(params: LoginParams): Promise<{ user: IUserDocument; tokens: TokenPair }> {
    const { email, password } = params;

    try {
      // 1. 查找用户（需要包含 passwordHash）
      const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
      if (!user) {
        throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Invalid email or password', 401);
      }

      // 2. 验证密码
      const isPasswordValid = await user.comparePassword(password);
      if (!isPasswordValid) {
        logger.security('Failed login attempt', user._id.toString(), undefined, { email });
        throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Invalid email or password', 401);
      }

      // 3. 更新最后登录时间
      user.lastSeen = new Date();
      await user.save();

      logger.info('User logged in successfully', {
        userId: user._id.toString(),
        username: user.username,
      });

      // 4. 生成 Token
      const tokens = this.generateUserTokens(user);

      // 5. 存储 Refresh Token
      await jwtService.storeRefreshToken(user._id.toString(), tokens.refreshToken);

      // 6. 移除 passwordHash（返回给客户端前）
      user.passwordHash = '';

      return { user, tokens };
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('User login failed', error, { email });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Login failed', 500);
    }
  }

  /**
   * 刷新 Token
   */
  async refreshToken(refreshToken: string): Promise<TokenPair> {
    try {
      // 1. 验证 Refresh Token
      const decoded = jwtService.verifyRefreshToken(refreshToken);

      // 2. 验证存储的 Refresh Token
      const isValid = await jwtService.validateStoredRefreshToken(decoded.userId, refreshToken);
      if (!isValid) {
        throw new AppError(ErrorCode.INVALID_TOKEN, 'Invalid refresh token', 401);
      }

      // 3. 查找用户
      const user = await User.findById(decoded.userId);
      if (!user) {
        throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
      }

      // 4. 生成新的 Token 对
      const newTokens = this.generateUserTokens(user);

      // 5. 更新存储的 Refresh Token
      await jwtService.storeRefreshToken(user._id.toString(), newTokens.refreshToken);

      logger.info('Token refreshed successfully', {
        userId: user._id.toString(),
      });

      return newTokens;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Token refresh failed', error);
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Token refresh failed', 500);
    }
  }

  /**
   * 用户登出
   */
  async logout(userId: string, accessToken?: string): Promise<void> {
    try {
      // 1. 删除存储的 Refresh Token
      await jwtService.removeRefreshToken(userId);

      // 2. 将 Access Token 加入黑名单（可选）
      if (accessToken) {
        await jwtService.blacklistAccessToken(accessToken);
      }

      logger.info('User logged out successfully', { userId });
    } catch (error) {
      logger.error('User logout failed', error, { userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Logout failed', 500);
    }
  }

  /**
   * 获取当前用户信息
   */
  async getCurrentUser(userId: string): Promise<IUserDocument> {
    try {
      const user = await User.findById(userId);
      if (!user) {
        throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
      }

      return user;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Get current user failed', error, { userId });
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to get user', 500);
    }
  }

  /**
   * 验证 Access Token
   */
  async verifyAccessToken(token: string): Promise<IJWTPayload> {
    try {
      // 1. 验证 Token 签名和有效期
      const decoded = jwtService.verifyAccessToken(token);

      // 2. 检查是否在黑名单中
      const isBlacklisted = await jwtService.isTokenBlacklisted(token);
      if (isBlacklisted) {
        throw new AppError(ErrorCode.INVALID_TOKEN, 'Token has been revoked', 401);
      }

      // 3. 验证用户是否存在
      const user = await User.findById(decoded.userId);
      if (!user) {
        throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
      }

      return decoded;
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      logger.error('Token verification failed', error);
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Token verification failed', 401);
    }
  }

  /**
   * 生成用户 Token 对（私有方法）
   */
  private generateUserTokens(user: IUserDocument): TokenPair {
    const payload: IJWTPayload = {
      userId: user._id.toString(),
      email: user.email,
      username: user.username,
    };

    return jwtService.generateTokenPair(payload);
  }

  /**
   * Web3 登录（预留接口）
   */
  loginWithWeb3(
    _address: string,
    _signature: string,
    _message: string
  ): Promise<{ user: IUserDocument; tokens: TokenPair }> {
    // TODO: 实现 Web3 签名验证
    // 1. 验证签名
    // 2. 查找或创建用户
    // 3. 生成 Token

    throw new AppError(ErrorCode.INTERNAL_ERROR, 'Web3 login not implemented yet', 501);
  }
}

export default new AuthService();
