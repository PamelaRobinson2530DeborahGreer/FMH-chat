/**
 * 应用配置管理
 * 集中管理所有环境变量和配置项
 */

import { config as dotenvConfig } from 'dotenv';

// 加载环境变量
dotenvConfig();

/**
 * 获取环境变量，如果不存在则返回默认值或抛出错误
 */
function getEnv(key: string, defaultValue?: string): string {
  const value = process.env[key];
  if (value === undefined) {
    if (defaultValue !== undefined) {
      return defaultValue;
    }
    throw new Error(`Environment variable ${key} is required but not set`);
  }
  return value;
}

/**
 * 获取数字类型的环境变量
 */
function getEnvNumber(key: string, defaultValue: number): number {
  const value = process.env[key];
  if (value === undefined) {
    return defaultValue;
  }
  const parsed = parseInt(value, 10);
  if (isNaN(parsed)) {
    throw new Error(`Environment variable ${key} must be a valid number`);
  }
  return parsed;
}

/**
 * 获取布尔类型的环境变量
 */
function getEnvBoolean(key: string, defaultValue: boolean): boolean {
  const value = process.env[key];
  if (value === undefined) {
    return defaultValue;
  }
  return value === 'true' || value === '1';
}

function getEnvWithFallback(keys: string[], defaultValue?: string): string {
  for (const key of keys) {
    const value = process.env[key];
    if (value !== undefined && value !== '') {
      return value;
    }
  }
  if (defaultValue !== undefined) {
    return defaultValue;
  }
  throw new Error(`Environment variable ${keys[0]} is required but not set`);
}

const durationMap: Record<string, number> = {
  ms: 1 / 1000,
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
  w: 604800,
};

function durationToSeconds(value: string | number): number {
  if (typeof value === 'number') {
    return value;
  }
  const match = value
    .trim()
    .toLowerCase()
    .match(/^(\d+)(ms|s|m|h|d|w)$/);
  if (!match) {
    throw new Error(`Invalid duration format: ${value}`);
  }
  const amount = parseInt(match[1], 10);
  const unit = match[2];
  return Math.max(1, Math.floor(amount * durationMap[unit]));
}

const accessTtl = getEnvWithFallback(['JWT_ACCESS_TTL', 'JWT_ACCESS_EXPIRY'], '15m');
const refreshTtl = getEnvWithFallback(['JWT_REFRESH_TTL', 'JWT_REFRESH_EXPIRY'], '7d');

/**
 * 应用配置对象
 */
export const config = {
  // 服务器配置
  server: {
    env: getEnv('NODE_ENV', 'development'),
    port: getEnvNumber('PORT', 3000),
    host: getEnv('HOST', '0.0.0.0'),
    isDevelopment: getEnv('NODE_ENV', 'development') === 'development',
    isProduction: getEnv('NODE_ENV', 'development') === 'production',
    isTest: getEnv('NODE_ENV', 'development') === 'test',
  },

  // 数据库配置
  database: {
    mongodb: {
      uri: getEnv('MONGODB_URI'),
      options: {
        maxPoolSize: getEnvNumber('MONGODB_POOL_SIZE', 10),
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
      },
    },
    redis: {
      url: getEnv('REDIS_URL'),
      options: {
        maxRetriesPerRequest: 3,
        enableReadyCheck: true,
        lazyConnect: false,
      },
    },
  },

  // JWT 配置
  jwt: {
    accessSecret: getEnv('JWT_ACCESS_SECRET'),
    refreshSecret: getEnv('JWT_REFRESH_SECRET'),
    accessTtl,
    refreshTtl,
    issuer: getEnv('JWT_ISSUER', 'fmh-chat'),
    audience: getEnv('JWT_AUDIENCE', 'fmh-chat-users'),
    accessTtlSeconds: durationToSeconds(accessTtl),
    refreshTtlSeconds: durationToSeconds(refreshTtl),
  },

  // 安全配置
  security: {
    bcryptRounds: getEnvNumber('BCRYPT_ROUNDS', 12),
    corsOrigin: getEnv('CORS_ORIGIN', 'http://localhost:3001').split(','),
  },

  // Rate Limiting 配置
  rateLimit: {
    login: {
      windowMs: getEnvNumber('RATE_LIMIT_LOGIN_WINDOW', 60000),
      max: getEnvNumber('RATE_LIMIT_LOGIN_MAX', 5),
    },
    api: {
      windowMs: getEnvNumber('RATE_LIMIT_API_WINDOW', 60000),
      max: getEnvNumber('RATE_LIMIT_API_MAX', 100),
    },
    message: {
      windowMs: getEnvNumber('RATE_LIMIT_MESSAGE_WINDOW', 1000),
      max: getEnvNumber('RATE_LIMIT_MESSAGE_MAX', 20),
    },
  },

  // 日志配置
  logging: {
    level: getEnv('LOG_LEVEL', 'info'),
    dir: getEnv('LOG_DIR', 'logs'),
    maxFiles: '14d',
    maxSize: '20m',
  },

  // Socket.IO 配置
  socket: {
    pingTimeout: getEnvNumber('SOCKET_PING_TIMEOUT', 60000),
    pingInterval: getEnvNumber('SOCKET_PING_INTERVAL', 25000),
    cors: {
      origin: getEnv('CORS_ORIGIN', 'http://localhost:3001').split(','),
      credentials: true,
    },
  },

  // 消息配置
  message: {
    maxLength: getEnvNumber('MESSAGE_MAX_LENGTH', 2000),
    defaultLimit: getEnvNumber('MESSAGE_DEFAULT_LIMIT', 50),
    ttl: getEnvNumber('MESSAGE_TTL', 7776000), // 90天
  },

  // 文件上传配置（预留）
  upload: {
    maxSize: getEnvNumber('UPLOAD_MAX_SIZE', 10485760), // 10MB
    dir: getEnv('UPLOAD_DIR', 'uploads'),
    cdnUrl: getEnv('CDN_URL', ''),
  },

  // Web3 配置（预留）
  web3: {
    providerUrl: getEnv('WEB3_PROVIDER_URL', ''),
    ensContractAddress: getEnv('ENS_CONTRACT_ADDRESS', ''),
  },

  // 第三方服务配置
  services: {
    sentry: {
      dsn: getEnv('SENTRY_DSN', ''),
      environment: getEnv('SENTRY_ENVIRONMENT', 'development'),
      enabled: getEnvBoolean('SENTRY_ENABLED', false),
    },
  },

  // 开发工具配置
  dev: {
    enableApiDocs: getEnvBoolean('ENABLE_API_DOCS', true),
    debug: getEnvBoolean('DEBUG', false),
  },
} as const;

/**
 * 验证配置
 * 在应用启动时检查必需的配置项
 */
export function validateConfig(): void {
  const requiredVars = ['MONGODB_URI', 'REDIS_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

  const missing = requiredVars.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}\n` +
        'Please check your .env file or environment configuration.'
    );
  }

  // 生产环境额外检查
  if (config.server.isProduction) {
    // 检查密钥强度
    if (config.jwt.accessSecret.length < 32) {
      throw new Error('JWT_ACCESS_SECRET must be at least 32 characters in production');
    }
    if (config.jwt.refreshSecret.length < 32) {
      throw new Error('JWT_REFRESH_SECRET must be at least 32 characters in production');
    }

    // 检查 CORS 配置
    if (config.security.corsOrigin.includes('http://localhost')) {
      process.stderr.write(
        '⚠️  Warning: CORS_ORIGIN includes localhost in production environment\n'
      );
    }
  }

  process.stdout.write('✅ Configuration validated successfully\n');
}

export default config;
