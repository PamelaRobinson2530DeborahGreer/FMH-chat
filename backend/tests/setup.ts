/**
 * Jest 测试环境配置
 * 在所有测试运行前执行
 */

import { config } from 'dotenv';

// 加载测试环境变量
config({ path: '.env.test' });

// 设置测试超时
jest.setTimeout(10000);

// 模拟环境变量（如果未设置）
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/fmh_chat_test';
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379/1';

// 全局测试辅助函数
global.console = {
  ...console,
  // 测试时静默 log 输出
  log: jest.fn(),
  debug: jest.fn(),
  info: jest.fn(),
  // 保留 warn 和 error
  warn: console.warn,
  error: console.error,
};

// 测试完成后清理
afterAll(async () => {
  // 等待所有异步操作完成
  await new Promise((resolve) => setTimeout(resolve, 500));
});
