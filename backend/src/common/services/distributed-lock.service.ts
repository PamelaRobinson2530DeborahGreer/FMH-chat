/**
 * Redis 分布式锁服务
 * 使用 SET NX EX 实现简化版分布式锁，适用于单 Redis 实例场景
 *
 * 注意：生产环境如需高可用，建议使用 Redlock 算法配合 Redis 集群
 */

import { randomBytes } from 'crypto';
import { redisConnection } from '@config/database';
import logger from '@common/utils/logger';

// 获取 Redis 客户端
const getRedis = () => redisConnection.getClient();

/**
 * 锁配置选项
 */
export interface ILockOptions {
  /**
   * 锁的超时时间（毫秒），防止死锁
   * 默认 10 秒
   */
  ttl?: number;

  /**
   * 获取锁的重试次数
   * 默认 3 次
   */
  retries?: number;

  /**
   * 重试间隔（毫秒）
   * 默认 100ms
   */
  retryDelay?: number;
}

/**
 * 默认锁配置
 */
const DEFAULT_LOCK_OPTIONS: Required<ILockOptions> = {
  ttl: 10000, // 10 秒
  retries: 3,
  retryDelay: 100, // 100ms
};

/**
 * 分布式锁类
 */
class DistributedLock {
  private readonly key: string;
  private readonly value: string; // 用于验证锁的所有权
  private readonly options: Required<ILockOptions>;
  private locked: boolean = false;

  constructor(key: string, options?: ILockOptions) {
    this.key = `lock:${key}`;
    this.value = randomBytes(16).toString('hex'); // 生成唯一标识
    this.options = { ...DEFAULT_LOCK_OPTIONS, ...options };
  }

  /**
   * 获取锁
   * @returns 是否成功获取锁
   */
  async acquire(): Promise<boolean> {
    const redis = getRedis();

    for (let attempt = 0; attempt <= this.options.retries; attempt++) {
      try {
        // 使用 SET NX EX 原子操作获取锁
        const result = await redis.set(this.key, this.value, {
          NX: true, // 仅在键不存在时设置
          PX: this.options.ttl, // 设置过期时间（毫秒）
        });

        if (result === 'OK') {
          this.locked = true;
          logger.debug('Distributed lock acquired', { key: this.key, attempt });
          return true;
        }

        // 获取锁失败，等待后重试
        if (attempt < this.options.retries) {
          await this.sleep(this.options.retryDelay);
        }
      } catch (error) {
        logger.error('Failed to acquire distributed lock', error, { key: this.key, attempt });
        if (attempt === this.options.retries) {
          return false;
        }
      }
    }

    logger.warn('Failed to acquire distributed lock after retries', {
      key: this.key,
      retries: this.options.retries,
    });
    return false;
  }

  /**
   * 释放锁
   * 使用 Lua 脚本确保只释放自己持有的锁
   */
  async release(): Promise<void> {
    if (!this.locked) {
      return;
    }

    const redis = getRedis();

    try {
      // Lua 脚本：检查锁的值是否匹配，匹配则删除
      const script = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;

      const result = await redis.eval(script, {
        keys: [this.key],
        arguments: [this.value],
      });

      if (result === 1) {
        this.locked = false;
        logger.debug('Distributed lock released', { key: this.key });
      } else {
        logger.warn('Failed to release lock: lock not owned or expired', { key: this.key });
      }
    } catch (error) {
      logger.error('Failed to release distributed lock', error, { key: this.key });
      throw error;
    }
  }

  /**
   * 延长锁的过期时间
   * @param extension 延长时间（毫秒）
   * @returns 是否成功延长
   */
  async extend(extension: number): Promise<boolean> {
    if (!this.locked) {
      logger.warn('Cannot extend lock: not locked', { key: this.key });
      return false;
    }

    const redis = getRedis();

    try {
      // Lua 脚本：检查锁的值是否匹配，匹配则延长过期时间
      const script = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("pexpire", KEYS[1], ARGV[2])
        else
          return 0
        end
      `;

      const result = await redis.eval(script, {
        keys: [this.key],
        arguments: [this.value, extension.toString()],
      });

      if (result === 1) {
        logger.debug('Distributed lock extended', { key: this.key, extension });
        return true;
      } else {
        logger.warn('Failed to extend lock: lock not owned or expired', { key: this.key });
        return false;
      }
    } catch (error) {
      logger.error('Failed to extend distributed lock', error, { key: this.key });
      return false;
    }
  }

  /**
   * 检查锁是否仍然有效
   */
  async isLocked(): Promise<boolean> {
    if (!this.locked) {
      return false;
    }

    const redis = getRedis();

    try {
      const value = await redis.get(this.key);
      return value === this.value;
    } catch (error) {
      logger.error('Failed to check lock status', error, { key: this.key });
      return false;
    }
  }

  /**
   * 工具方法：延迟执行
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

/**
 * 分布式锁服务类
 */
class DistributedLockService {
  /**
   * 创建一个分布式锁
   * @param key 锁的键名
   * @param options 锁选项
   * @returns 锁实例
   */
  createLock(key: string, options?: ILockOptions): DistributedLock {
    return new DistributedLock(key, options);
  }

  /**
   * 使用分布式锁执行操作
   * @param key 锁的键名
   * @param fn 要执行的函数
   * @param options 锁选项
   * @returns 函数执行结果
   */
  async withLock<T>(key: string, fn: () => Promise<T>, options?: ILockOptions): Promise<T> {
    const lock = this.createLock(key, options);

    const acquired = await lock.acquire();
    if (!acquired) {
      throw new Error(`Failed to acquire lock for key: ${key}`);
    }

    try {
      const result = await fn();
      return result;
    } finally {
      await lock.release();
    }
  }

  /**
   * 尝试使用分布式锁执行操作，失败时不抛出错误
   * @param key 锁的键名
   * @param fn 要执行的函数
   * @param options 锁选项
   * @returns 函数执行结果或 null（如果获取锁失败）
   */
  async tryWithLock<T>(
    key: string,
    fn: () => Promise<T>,
    options?: ILockOptions
  ): Promise<T | null> {
    const lock = this.createLock(key, options);

    const acquired = await lock.acquire();
    if (!acquired) {
      logger.warn('Failed to acquire lock, skipping operation', { key });
      return null;
    }

    try {
      const result = await fn();
      return result;
    } finally {
      await lock.release();
    }
  }

  /**
   * 检查锁是否存在
   * @param key 锁的键名
   * @returns 是否存在
   */
  async exists(key: string): Promise<boolean> {
    const redis = getRedis();
    try {
      const exists = await redis.exists(`lock:${key}`);
      return exists === 1;
    } catch (error) {
      logger.error('Failed to check lock existence', error, { key });
      return false;
    }
  }

  /**
   * 强制释放锁（危险操作，仅用于异常恢复）
   * @param key 锁的键名
   */
  async forceRelease(key: string): Promise<void> {
    const redis = getRedis();
    try {
      await redis.del(`lock:${key}`);
      logger.warn('Lock force released', { key });
    } catch (error) {
      logger.error('Failed to force release lock', error, { key });
      throw error;
    }
  }
}

// 导出单例
export const distributedLockService = new DistributedLockService();
export default distributedLockService;

// 导出锁类用于高级用法
export { DistributedLock };
