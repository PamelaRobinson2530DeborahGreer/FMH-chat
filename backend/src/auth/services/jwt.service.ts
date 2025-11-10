/**
 * JWT 服务
 * 处理 Token 签发、验证和管理
 */

import jwt, { SignOptions } from 'jsonwebtoken';
import { config } from '@config/index';
import { redisConnection } from '@config/database';
import { IJWTPayload, AppError, ErrorCode } from '@types';
import logger from '@common/utils/logger';

/**
 * Token 类型
 */
export enum TokenType {
  ACCESS = 'access',
  REFRESH = 'refresh',
}

/**
 * Token 对
 */
export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

/**
 * JWT 服务类
 */
class JWTService {
  /**
   * 生成 Access Token
   */
  generateAccessToken(payload: IJWTPayload): string {
    try {
      return jwt.sign(payload, config.jwt.accessSecret, {
        expiresIn: config.jwt.accessTtl as string | number,
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
      } as SignOptions);
    } catch (error: unknown) {
      logger.error('Failed to generate access token', error);
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to generate access token');
    }
  }

  /**
   * 生成 Refresh Token
   */
  generateRefreshToken(payload: IJWTPayload): string {
    try {
      return jwt.sign(payload, config.jwt.refreshSecret, {
        expiresIn: config.jwt.refreshTtl as string | number,
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
      } as SignOptions);
    } catch (error: unknown) {
      logger.error('Failed to generate refresh token', error);
      throw new AppError(ErrorCode.INTERNAL_ERROR, 'Failed to generate refresh token');
    }
  }

  /**
   * 生成 Token 对（Access + Refresh）
   */
  generateTokenPair(payload: IJWTPayload): TokenPair {
    const accessToken = this.generateAccessToken(payload);
    const refreshToken = this.generateRefreshToken(payload);

    logger.info('Token pair generated', { userId: payload.userId });

    return {
      accessToken,
      refreshToken,
    };
  }

  /**
   * 验证 Access Token
   */
  verifyAccessToken(token: string): IJWTPayload {
    try {
      const decoded = jwt.verify(token, config.jwt.accessSecret, {
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
      }) as IJWTPayload;

      return decoded;
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw new AppError(ErrorCode.TOKEN_EXPIRED, 'Access token has expired', 401);
      }
      if (error instanceof Error && error.name === 'JsonWebTokenError') {
        throw new AppError(ErrorCode.INVALID_TOKEN, 'Invalid access token', 401);
      }
      logger.error('Access token verification failed', error);
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Token verification failed', 401);
    }
  }

  /**
   * 验证 Refresh Token
   */
  verifyRefreshToken(token: string): IJWTPayload {
    try {
      const decoded = jwt.verify(token, config.jwt.refreshSecret, {
        issuer: config.jwt.issuer,
        audience: config.jwt.audience,
      }) as IJWTPayload;

      return decoded;
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'TokenExpiredError') {
        throw new AppError(ErrorCode.TOKEN_EXPIRED, 'Refresh token has expired', 401);
      }
      if (error instanceof Error && error.name === 'JsonWebTokenError') {
        throw new AppError(ErrorCode.INVALID_TOKEN, 'Invalid refresh token', 401);
      }
      logger.error('Refresh token verification failed', error);
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Token verification failed', 401);
    }
  }

  /**
   * 存储 Refresh Token 到 Redis
   */
  async storeRefreshToken(userId: string, token: string): Promise<void> {
    try {
      const redis = redisConnection.getClient();
      const key = `session:${userId}`;

      // 存储 Refresh Token，过期时间取决于配置
      await redis.set(key, token, {
        EX: config.jwt.refreshTtlSeconds,
      });

      logger.redis('SET', key);
    } catch (error: unknown) {
      logger.error('Failed to store refresh token', error);
      throw new AppError(ErrorCode.REDIS_ERROR, 'Failed to store refresh token');
    }
  }

  /**
   * 验证存储的 Refresh Token
   */
  async validateStoredRefreshToken(userId: string, token: string): Promise<boolean> {
    try {
      const redis = redisConnection.getClient();
      const key = `session:${userId}`;

      const storedToken = await redis.get(key);
      logger.redis('GET', key);

      if (!storedToken) {
        return false;
      }

      return storedToken === token;
    } catch (error: unknown) {
      logger.error('Failed to validate stored refresh token', error);
      return false;
    }
  }

  /**
   * 删除存储的 Refresh Token（登出）
   */
  async removeRefreshToken(userId: string): Promise<void> {
    try {
      const redis = redisConnection.getClient();
      const key = `session:${userId}`;

      await redis.del(key);
      logger.redis('DEL', key);

      logger.info('Refresh token removed', { userId });
    } catch (error: unknown) {
      logger.error('Failed to remove refresh token', error);
      throw new AppError(ErrorCode.REDIS_ERROR, 'Failed to remove refresh token');
    }
  }

  /**
   * 将 Access Token 加入黑名单（用于登出后使其失效）
   */
  async blacklistAccessToken(token: string): Promise<void> {
    try {
      const redis = redisConnection.getClient();
      const decoded = this.verifyAccessToken(token);

      if (!decoded.exp) {
        return;
      }

      const key = `session:blacklist:${token}`;
      const ttl = decoded.exp - Math.floor(Date.now() / 1000);

      if (ttl > 0) {
        await redis.set(key, '1', { EX: ttl });
        logger.redis('SET', key, { ttl });
      }
    } catch (error: unknown) {
      logger.error('Failed to blacklist access token', error);
      // 不抛出错误，因为黑名单是可选的
    }
  }

  /**
   * 检查 Token 是否在黑名单中
   */
  async isTokenBlacklisted(token: string): Promise<boolean> {
    try {
      const redis = redisConnection.getClient();
      const key = `session:blacklist:${token}`;

      const result = await redis.exists(key);
      logger.redis('EXISTS', key, { result });

      return result === 1;
    } catch (error: unknown) {
      logger.error('Failed to check token blacklist', error);
      // 发生错误时，保守处理，视为未黑名单
      return false;
    }
  }

  /**
   * 解码 Token（不验证签名，用于调试）
   */
  decodeToken(token: string): IJWTPayload | null {
    try {
      return jwt.decode(token) as IJWTPayload;
    } catch (error: unknown) {
      logger.error('Failed to decode token', error);
      return null;
    }
  }
}

export default new JWTService();
