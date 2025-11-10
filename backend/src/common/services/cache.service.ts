/**
 * Redis 缓存服务
 * 统一封装 Redis 操作，提供类型安全的缓存接口
 */

import { redisConnection } from '@config/database';
import logger from '@common/utils/logger';

// 获取 Redis 客户端
const getRedis = () => redisConnection.getClient();

/**
 * 缓存键前缀
 */
export enum CachePrefix {
  USER_ONLINE = 'user:online:',
  USER_STATUS = 'user:status:',
  CHANNEL_INFO = 'channel:info:',
  CHANNEL_MEMBERS = 'channel:members:',
  USER_ROLE = 'user:role:',
  UNREAD_COUNT = 'unread:count:',
  PUBLIC_CHANNELS = 'channels:public',
  RECENT_MESSAGES = 'channel:messages:',
  SESSION = 'session:',
  BLACKLIST = 'session:blacklist:',
}

/**
 * 缓存 TTL 配置（秒）
 */
export const CacheTTL = {
  USER_ONLINE: 60, // 1 分钟
  USER_STATUS: 60, // 1 分钟
  CHANNEL_INFO: 15 * 60, // 15 分钟
  CHANNEL_MEMBERS: 5 * 60, // 5 分钟
  USER_ROLE: 15 * 60, // 15 分钟
  UNREAD_COUNT: 5 * 60, // 5 分钟
  PUBLIC_CHANNELS: 10 * 60, // 10 分钟
  RECENT_MESSAGES: 60, // 1 分钟
  SESSION: 30 * 60, // 30 分钟
} as const;

/**
 * Redis 缓存服务类
 */
class CacheService {
  /**
   * 设置缓存（字符串）
   */
  async set(key: string, value: string, ttl?: number): Promise<void> {
    try {
      const redis = getRedis();
      if (ttl) {
        await redis.set(key, value, { EX: ttl });
      } else {
        await redis.set(key, value);
      }
      logger.debug('Cache set', { key, ttl });
    } catch (error) {
      logger.error('Cache set failed', error, { key });
      throw error;
    }
  }

  /**
   * 获取缓存（字符串）
   */
  async get(key: string): Promise<string | null> {
    try {
      const redis = getRedis();
      const value = await redis.get(key);
      logger.debug('Cache get', { key, hit: !!value });
      return value;
    } catch (error) {
      logger.error('Cache get failed', error, { key });
      return null;
    }
  }

  /**
   * 设置缓存（对象，自动序列化）
   */
  async setObject<T>(key: string, value: T, ttl?: number): Promise<void> {
    try {
      const serialized = JSON.stringify(value);
      await this.set(key, serialized, ttl);
    } catch (error) {
      logger.error('Cache setObject failed', error, { key });
      throw error;
    }
  }

  /**
   * 获取缓存（对象，自动反序列化）
   */
  async getObject<T>(key: string): Promise<T | null> {
    try {
      const value = await this.get(key);
      if (!value) return null;
      return JSON.parse(value) as T;
    } catch (error) {
      logger.error('Cache getObject failed', error, { key });
      return null;
    }
  }

  /**
   * 删除缓存
   */
  async del(key: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.del(key);
      logger.debug('Cache deleted', { key });
    } catch (error) {
      logger.error('Cache del failed', error, { key });
      throw error;
    }
  }

  /**
   * 批量删除缓存（支持通配符）
   */
  async delPattern(pattern: string): Promise<void> {
    try {
      const redis = getRedis();
      const keys = await redis.keys(pattern);
      if (keys.length > 0) {
        await redis.del(keys);
        logger.debug('Cache pattern deleted', { pattern, count: keys.length });
      }
    } catch (error) {
      logger.error('Cache delPattern failed', error, { pattern });
      throw error;
    }
  }

  /**
   * 检查键是否存在
   */
  async exists(key: string): Promise<boolean> {
    try {
      const redis = getRedis();
      const result = await redis.exists(key);
      return result === 1;
    } catch (error) {
      logger.error('Cache exists failed', error, { key });
      return false;
    }
  }

  /**
   * 设置过期时间
   */
  async expire(key: string, ttl: number): Promise<void> {
    try {
      const redis = getRedis();
      await redis.expire(key, ttl);
      logger.debug('Cache expire set', { key, ttl });
    } catch (error) {
      logger.error('Cache expire failed', error, { key });
      throw error;
    }
  }

  /**
   * 获取剩余过期时间
   */
  async ttl(key: string): Promise<number> {
    try {
      const redis = getRedis();
      return await redis.ttl(key);
    } catch (error) {
      logger.error('Cache ttl failed', error, { key });
      return -1;
    }
  }

  /**
   * 递增计数器
   */
  async incr(key: string): Promise<number> {
    try {
      const redis = getRedis();
      const value = await redis.incr(key);
      logger.debug('Cache incr', { key, value });
      return value;
    } catch (error) {
      logger.error('Cache incr failed', error, { key });
      throw error;
    }
  }

  /**
   * 递减计数器
   */
  async decr(key: string): Promise<number> {
    try {
      const redis = getRedis();
      const value = await redis.decr(key);
      logger.debug('Cache decr', { key, value });
      return value;
    } catch (error) {
      logger.error('Cache decr failed', error, { key });
      throw error;
    }
  }

  /**
   * 增加指定数量
   */
  async incrBy(key: string, increment: number): Promise<number> {
    try {
      const redis = getRedis();
      const value = await redis.incrBy(key, increment);
      logger.debug('Cache incrBy', { key, increment, value });
      return value;
    } catch (error) {
      logger.error('Cache incrBy failed', error, { key });
      throw error;
    }
  }

  /**
   * 减少指定数量
   */
  async decrBy(key: string, decrement: number): Promise<number> {
    try {
      const redis = getRedis();
      const value = await redis.decrBy(key, decrement);
      logger.debug('Cache decrBy', { key, decrement, value });
      return value;
    } catch (error) {
      logger.error('Cache decrBy failed', error, { key });
      throw error;
    }
  }

  /**
   * Hash 操作：设置字段
   */
  async hset(key: string, field: string, value: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.hSet(key, field, value);
      logger.debug('Cache hset', { key, field });
    } catch (error) {
      logger.error('Cache hset failed', error, { key, field });
      throw error;
    }
  }

  /**
   * Hash 操作：获取字段
   */
  async hget(key: string, field: string): Promise<string | undefined> {
    try {
      const redis = getRedis();
      const value = await redis.hGet(key, field);
      logger.debug('Cache hget', { key, field, hit: !!value });
      return value;
    } catch (error) {
      logger.error('Cache hget failed', error, { key, field });
      return undefined;
    }
  }

  /**
   * Hash 操作：获取所有字段
   */
  async hgetall(key: string): Promise<Record<string, string>> {
    try {
      const redis = getRedis();
      const value = await redis.hGetAll(key);
      logger.debug('Cache hgetall', { key, count: Object.keys(value).length });
      return value;
    } catch (error) {
      logger.error('Cache hgetall failed', error, { key });
      return {};
    }
  }

  /**
   * Hash 操作：删除字段
   */
  async hdel(key: string, field: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.hDel(key, field);
      logger.debug('Cache hdel', { key, field });
    } catch (error) {
      logger.error('Cache hdel failed', error, { key, field });
      throw error;
    }
  }

  /**
   * Set 操作：添加成员
   */
  async sadd(key: string, member: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.sAdd(key, member);
      logger.debug('Cache sadd', { key, member });
    } catch (error) {
      logger.error('Cache sadd failed', error, { key, member });
      throw error;
    }
  }

  /**
   * Set 操作：移除成员
   */
  async srem(key: string, member: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.sRem(key, member);
      logger.debug('Cache srem', { key, member });
    } catch (error) {
      logger.error('Cache srem failed', error, { key, member });
      throw error;
    }
  }

  /**
   * Set 操作：检查成员是否存在
   */
  async sismember(key: string, member: string): Promise<boolean> {
    try {
      const redis = getRedis();
      const result = await redis.sIsMember(key, member);
      logger.debug('Cache sismember', { key, member, exists: result });
      return result;
    } catch (error) {
      logger.error('Cache sismember failed', error, { key, member });
      return false;
    }
  }

  /**
   * Set 操作：获取所有成员
   */
  async smembers(key: string): Promise<string[]> {
    try {
      const redis = getRedis();
      const members = await redis.sMembers(key);
      logger.debug('Cache smembers', { key, count: members.length });
      return members;
    } catch (error) {
      logger.error('Cache smembers failed', error, { key });
      return [];
    }
  }

  /**
   * List 操作：左推入
   */
  async lpush(key: string, value: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.lPush(key, value);
      logger.debug('Cache lpush', { key });
    } catch (error) {
      logger.error('Cache lpush failed', error, { key });
      throw error;
    }
  }

  /**
   * List 操作：获取范围
   */
  async lrange(key: string, start: number, stop: number): Promise<string[]> {
    try {
      const redis = getRedis();
      const values = await redis.lRange(key, start, stop);
      logger.debug('Cache lrange', { key, start, stop, count: values.length });
      return values;
    } catch (error) {
      logger.error('Cache lrange failed', error, { key, start, stop });
      return [];
    }
  }

  /**
   * List 操作：裁剪列表
   */
  async ltrim(key: string, start: number, stop: number): Promise<void> {
    try {
      const redis = getRedis();
      await redis.lTrim(key, start, stop);
      logger.debug('Cache ltrim', { key, start, stop });
    } catch (error) {
      logger.error('Cache ltrim failed', error, { key, start, stop });
      throw error;
    }
  }

  /**
   * 清空所有缓存（慎用！）
   */
  async flushall(): Promise<void> {
    try {
      const redis = getRedis();
      await redis.flushAll();
      logger.warn('Cache flushall executed - all cache cleared');
    } catch (error) {
      logger.error('Cache flushall failed', error);
      throw error;
    }
  }
}

// 导出单例
export const cacheService = new CacheService();
export default cacheService;
