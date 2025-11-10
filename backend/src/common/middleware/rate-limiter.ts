/**
 * Rate Limiting 中间件
 * 使用 Redis 存储请求计数
 */

import rateLimit, { type Store, type IncrementResponse } from 'express-rate-limit';
import { redisConnection } from '@config/database';
import { config } from '@config/index';
import logger from '@common/utils/logger';
import { AppError, ErrorCode } from '@types';

/**
 * Redis Store for express-rate-limit
 */
class RedisStore implements Store {
  async increment(key: string): Promise<IncrementResponse> {
    try {
      const redis = redisConnection.getClient();

      // 增加计数
      const current = await redis.incr(key);

      // 如果是第一次请求，设置过期时间
      if (current === 1) {
        await redis.expire(key, 60); // 60秒窗口
      }

      // 获取 TTL
      const ttl = await redis.ttl(key);
      const resetTime = ttl > 0 ? new Date(Date.now() + ttl * 1000) : undefined;

      return {
        totalHits: current,
        resetTime,
      };
    } catch (error) {
      logger.error('Rate limiter Redis error', error);
      // 出错时允许请求通过（fail open）
      return {
        totalHits: 0,
        resetTime: undefined,
      };
    }
  }

  async decrement(key: string): Promise<void> {
    try {
      const redis = redisConnection.getClient();
      await redis.decr(key);
    } catch (error) {
      logger.error('Rate limiter decrement error', error);
    }
  }

  async resetKey(key: string): Promise<void> {
    try {
      const redis = redisConnection.getClient();
      await redis.del(key);
    } catch (error) {
      logger.error('Rate limiter reset error', error);
    }
  }
}

/**
 * 创建 Rate Limiter
 */
function createRateLimiter(windowMs: number, max: number, prefix: string) {
  const store = new RedisStore();

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true, // 返回标准 RateLimit headers
    legacyHeaders: false,
    keyGenerator: (req) => {
      // 使用 IP 地址作为 key
      const ip = req.ip || req.socket.remoteAddress || 'unknown';
      return `${prefix}:${ip}`;
    },
    handler: (req, res) => {
      logger.security('Rate limit exceeded', undefined, req.ip);

      const error = new AppError(
        ErrorCode.RATE_LIMIT_EXCEEDED,
        'Too many requests, please try again later',
        429
      );

      res.status(429).json({
        success: false,
        error: {
          code: error.code,
          message: error.message,
        },
      });
    },
    skip: (_req) => {
      // 在测试环境跳过 rate limiting
      return config.server.isTest;
    },
    store,
  });
}

/**
 * 登录接口限流：5次/分钟
 */
export const loginRateLimiter = createRateLimiter(
  config.rateLimit.login.windowMs,
  config.rateLimit.login.max,
  'ratelimit:login'
);

/**
 * API 接口限流：100次/分钟
 */
export const apiRateLimiter = createRateLimiter(
  config.rateLimit.api.windowMs,
  config.rateLimit.api.max,
  'ratelimit:api'
);

/**
 * 消息发送限流：20条/秒（用于 Socket.IO）
 */
export async function checkMessageRateLimit(userId: string): Promise<boolean> {
  try {
    const redis = redisConnection.getClient();
    const key = `ratelimit:message:${userId}`;

    const current = await redis.incr(key);

    if (current === 1) {
      await redis.expire(key, 1); // 1秒窗口
    }

    const isAllowed = current <= config.rateLimit.message.max;

    if (!isAllowed) {
      logger.security('Message rate limit exceeded', userId);
    }

    return isAllowed;
  } catch (error) {
    logger.error('Message rate limit check error', error);
    // 出错时允许请求（fail open）
    return true;
  }
}
