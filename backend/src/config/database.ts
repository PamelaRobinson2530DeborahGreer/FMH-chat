/**
 * 数据库连接管理
 * 处理 MongoDB 和 Redis 连接
 */

import mongoose from 'mongoose';
import { createClient } from 'redis';
import type { RedisClientType } from 'redis';
import { config } from './index';
import logger from '@common/utils/logger';

/**
 * MongoDB 连接管理
 */
class MongoDBConnection {
  private static instance: MongoDBConnection;
  private isConnected = false;

  private constructor() {}

  static getInstance(): MongoDBConnection {
    if (!MongoDBConnection.instance) {
      MongoDBConnection.instance = new MongoDBConnection();
    }
    return MongoDBConnection.instance;
  }

  /**
   * 连接到 MongoDB
   */
  async connect(): Promise<void> {
    if (this.isConnected) {
      logger.info('MongoDB already connected');
      return;
    }

    try {
      const startTime = Date.now();

      await mongoose.connect(config.database.mongodb.uri, config.database.mongodb.options);

      const duration = Date.now() - startTime;
      this.isConnected = true;

      logger.info('MongoDB connected successfully', {
        host: mongoose.connection.host,
        database: mongoose.connection.name,
        duration: `${duration}ms`,
      });

      // 监听连接事件
      this.setupEventListeners();
    } catch (error) {
      logger.error('MongoDB connection failed', error);
      throw error;
    }
  }

  /**
   * 断开 MongoDB 连接
   */
  async disconnect(): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      await mongoose.disconnect();
      this.isConnected = false;
      logger.info('MongoDB disconnected');
    } catch (error) {
      logger.error('MongoDB disconnect failed', error);
      throw error;
    }
  }

  /**
   * 设置事件监听器
   */
  private setupEventListeners(): void {
    mongoose.connection.on('error', (error) => {
      logger.error('MongoDB connection error', error);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB disconnected');
      this.isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      logger.info('MongoDB reconnected');
      this.isConnected = true;
    });

    // 优雅关闭
    process.on('SIGINT', async () => {
      await this.disconnect();
      process.exit(0);
    });
  }

  /**
   * 获取连接状态
   */
  getStatus(): boolean {
    // readyState: 0 = disconnected, 1 = connected, 2 = connecting, 3 = disconnecting
    return (
      this.isConnected && mongoose.connection.readyState === mongoose.ConnectionStates.connected
    );
  }
}

/**
 * Redis 连接管理
 */
class RedisConnection {
  private static instance: RedisConnection;
  private client: RedisClientType | null = null;
  private pubClient: RedisClientType | null = null;
  private subClient: RedisClientType | null = null;
  private isConnected = false;

  private constructor() {}

  static getInstance(): RedisConnection {
    if (!RedisConnection.instance) {
      RedisConnection.instance = new RedisConnection();
    }
    return RedisConnection.instance;
  }

  /**
   * 连接到 Redis
   */
  async connect(): Promise<void> {
    if (this.isConnected && this.client) {
      logger.info('Redis already connected');
      return;
    }

    try {
      const startTime = Date.now();

      // 创建主客户端
      this.client = createClient({
        url: config.database.redis.url,
        ...config.database.redis.options,
      });

      // 创建 Pub/Sub 客户端（用于 Socket.IO Adapter）
      this.pubClient = this.client.duplicate();
      this.subClient = this.client.duplicate();

      // 设置错误处理
      this.client.on('error', (error) => {
        logger.error('Redis client error', error);
      });

      this.pubClient.on('error', (error) => {
        logger.error('Redis pub client error', error);
      });

      this.subClient.on('error', (error) => {
        logger.error('Redis sub client error', error);
      });

      // 连接所有客户端
      await Promise.all([
        this.client.connect(),
        this.pubClient.connect(),
        this.subClient.connect(),
      ]);

      const duration = Date.now() - startTime;
      this.isConnected = true;

      logger.info('Redis connected successfully', {
        url: config.database.redis.url.replace(/:[^:]*@/, ':****@'), // 隐藏密码
        duration: `${duration}ms`,
      });

      // 监听连接事件
      this.setupEventListeners();
    } catch (error) {
      logger.error('Redis connection failed', error);
      throw error;
    }
  }

  /**
   * 断开 Redis 连接
   */
  async disconnect(): Promise<void> {
    if (!this.isConnected) {
      return;
    }

    try {
      await Promise.all([this.client?.quit(), this.pubClient?.quit(), this.subClient?.quit()]);

      this.client = null;
      this.pubClient = null;
      this.subClient = null;
      this.isConnected = false;

      logger.info('Redis disconnected');
    } catch (error) {
      logger.error('Redis disconnect failed', error);
      throw error;
    }
  }

  /**
   * 设置事件监听器
   */
  private setupEventListeners(): void {
    if (!this.client) return;

    this.client.on('reconnecting', () => {
      logger.info('Redis reconnecting...');
    });

    this.client.on('ready', () => {
      logger.info('Redis ready');
      this.isConnected = true;
    });

    // 优雅关闭
    process.on('SIGINT', async () => {
      await this.disconnect();
      process.exit(0);
    });
  }

  /**
   * 获取主客户端
   */
  getClient(): RedisClientType {
    if (!this.client) {
      throw new Error('Redis client not initialized');
    }
    return this.client;
  }

  /**
   * 获取 Pub 客户端
   */
  getPubClient(): RedisClientType {
    if (!this.pubClient) {
      throw new Error('Redis pub client not initialized');
    }
    return this.pubClient;
  }

  /**
   * 获取 Sub 客户端
   */
  getSubClient(): RedisClientType {
    if (!this.subClient) {
      throw new Error('Redis sub client not initialized');
    }
    return this.subClient;
  }

  /**
   * 获取连接状态
   */
  getStatus(): boolean {
    return this.isConnected && this.client?.isOpen === true;
  }
}

// 导出单例实例
export const mongoConnection = MongoDBConnection.getInstance();
export const redisConnection = RedisConnection.getInstance();

/**
 * 初始化所有数据库连接
 */
export async function initializeDatabases(): Promise<void> {
  logger.info('Initializing database connections...');

  try {
    await Promise.all([mongoConnection.connect(), redisConnection.connect()]);

    logger.info('All database connections initialized successfully');
  } catch (error) {
    logger.error('Database initialization failed', error);
    throw error;
  }
}

/**
 * 关闭所有数据库连接
 */
export async function closeDatabases(): Promise<void> {
  logger.info('Closing database connections...');

  try {
    await Promise.all([mongoConnection.disconnect(), redisConnection.disconnect()]);

    logger.info('All database connections closed');
  } catch (error) {
    logger.error('Database closure failed', error);
    throw error;
  }
}

/**
 * 获取数据库健康状态
 */
export function getDatabaseStatus(): {
  mongodb: boolean;
  redis: boolean;
} {
  return {
    mongodb: mongoConnection.getStatus(),
    redis: redisConnection.getStatus(),
  };
}
