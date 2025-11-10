/**
 * 日志工具
 * 基于 Winston 实现结构化日志
 */

import winston from 'winston';
import path from 'path';
import { config } from '@config/index';

// 定义日志格式
const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

// 控制台输出格式（开发环境）
const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf((info) => {
    const { timestamp, level, message, service, ...meta } = info as {
      timestamp: string;
      level: string;
      message: string;
      service?: string;
      [key: string]: unknown;
    };

    let msg = `${timestamp} [${level}]`;
    if (service) {
      msg += ` [${service}]`;
    }
    msg += `: ${message}`;

    // 附加额外信息
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    return metaStr ? `${msg}\n${metaStr}` : msg;
  })
);

// 创建 Winston logger 实例
const logger = winston.createLogger({
  level: config.logging.level,
  format: logFormat,
  defaultMeta: {
    service: 'fmh-chat-backend',
    environment: config.server.env,
  },
  transports: [],
});

// 开发环境：输出到控制台
if (config.server.isDevelopment || config.server.isTest) {
  logger.add(
    new winston.transports.Console({
      format: consoleFormat,
    })
  );
}

// 生产环境：输出到文件
if (config.server.isProduction) {
  // 错误日志文件
  logger.add(
    new winston.transports.File({
      filename: path.join(config.logging.dir, 'error.log'),
      level: 'error',
      maxsize: 20 * 1024 * 1024, // 20MB
      maxFiles: 14,
      tailable: true,
    })
  );

  // 综合日志文件
  logger.add(
    new winston.transports.File({
      filename: path.join(config.logging.dir, 'combined.log'),
      maxsize: 20 * 1024 * 1024, // 20MB
      maxFiles: 14,
      tailable: true,
    })
  );

  // 也输出到控制台（简化格式）
  logger.add(
    new winston.transports.Console({
      format: winston.format.simple(),
    })
  );
}

/**
 * 日志辅助类
 * 提供结构化日志方法
 */
type LogMeta = Record<string, unknown>;

class Logger {
  /**
   * 记录信息日志
   */
  info(message: string, meta?: LogMeta): void {
    logger.info(message, meta);
  }

  /**
   * 记录调试日志
   */
  debug(message: string, meta?: LogMeta): void {
    logger.debug(message, meta);
  }

  /**
   * 记录警告日志
   */
  warn(message: string, meta?: LogMeta): void {
    logger.warn(message, meta);
  }

  /**
   * 记录错误日志
   */
  error(message: string, error?: unknown, meta?: Record<string, unknown>): void {
    logger.error(message, {
      ...meta,
      error:
        error instanceof Error
          ? {
              name: error.name,
              message: error.message,
              stack: error.stack,
            }
          : error,
    });
  }

  /**
   * 记录 HTTP 请求日志
   */
  http(method: string, url: string, statusCode: number, duration: number, meta?: LogMeta): void {
    logger.info('HTTP Request', {
      method,
      url,
      statusCode,
      duration: `${duration}ms`,
      ...meta,
    });
  }

  /**
   * 记录数据库操作日志
   */
  database(operation: string, collection: string, duration?: number, meta?: LogMeta): void {
    logger.debug('Database Operation', {
      operation,
      collection,
      duration: duration ? `${duration}ms` : undefined,
      ...meta,
    });
  }

  /**
   * 记录 Socket.IO 事件日志
   */
  socket(event: string, userId?: string, meta?: LogMeta): void {
    logger.debug('Socket Event', {
      event,
      userId,
      ...meta,
    });
  }

  /**
   * 记录 Redis 操作日志
   */
  redis(operation: string, key: string, meta?: LogMeta): void {
    logger.debug('Redis Operation', {
      operation,
      key,
      ...meta,
    });
  }

  /**
   * 记录安全事件日志
   */
  security(event: string, userId?: string, ip?: string, meta?: LogMeta): void {
    logger.warn('Security Event', {
      event,
      userId,
      ip,
      ...meta,
    });
  }
}

export default new Logger();
