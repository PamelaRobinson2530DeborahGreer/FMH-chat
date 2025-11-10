import 'module-alias/register';

/**
 * FMH Chat 后端服务器主入口
 * Express + Socket.IO 应用
 */

import express, { Application, Request, Response } from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import { createServer, Server as HTTPServer } from 'http';
import { config, validateConfig } from '@config/index';
import { initializeDatabases, getDatabaseStatus } from '@config/database';
import { errorHandler, notFoundHandler } from '@common/middleware/error-handler';
import { apiRateLimiter } from '@common/middleware/rate-limiter';
import authRoutes from '@auth/routes/auth.routes';
import userRoutes from '@auth/routes/user.routes';
import profileRoutes from '@auth/routes/profile.routes';
import channelRoutes from '@rooms/routes/channel.routes';
import messageRoutes from '@rooms/routes/message.routes';
import inviteRoutes from '@rooms/routes/invite.routes';
import logger from '@common/utils/logger';
import { IApiResponse } from '@types';
import { socketService } from '@common/services/socket.service';

/**
 * 应用类
 */
class App {
  public app: Application;
  public server: HTTPServer;
  private port: number;

  constructor() {
    this.app = express();
    this.server = createServer(this.app);
    this.port = config.server.port;

    this.initializeMiddlewares();
    this.initializeRoutes();
    this.initializeErrorHandling();
  }

  /**
   * 初始化中间件
   */
  private initializeMiddlewares(): void {
    // 安全中间件
    this.app.use(helmet());

    // CORS 配置
    this.app.use(
      cors({
        origin: config.security.corsOrigin,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization'],
      })
    );

    // 请求体解析
    this.app.use(express.json({ limit: '10mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // 静态资源（头像等）
    this.app.use('/uploads', express.static(path.join(process.cwd(), 'uploads')));

    // 请求日志（开发环境）
    if (config.server.isDevelopment) {
      this.app.use((req: Request, res: Response, next) => {
        const startTime = Date.now();

        // 监听响应完成事件，此时才能获取真实的状态码
        res.on('finish', () => {
          const duration = Date.now() - startTime;
          logger.http(req.method, req.url, res.statusCode, duration);
        });

        next();
      });
    }

    // 信任代理（部署在负载均衡器后）
    this.app.set('trust proxy', 1);
  }

  /**
   * 初始化路由
   */
  private initializeRoutes(): void {
    // 健康检查
    this.app.get('/health', (_req: Request, res: Response) => {
      const dbStatus = getDatabaseStatus();

      const response: IApiResponse = {
        success: true,
        data: {
          status: 'ok',
          timestamp: new Date().toISOString(),
          uptime: process.uptime(),
          environment: config.server.env,
          database: dbStatus,
        },
      };

      res.status(200).json(response);
    });

    // API 根路径
    this.app.get('/api', (_req: Request, res: Response) => {
      const response: IApiResponse = {
        success: true,
        data: {
          message: 'FMH Chat API',
          version: '1.0.0',
          documentation: '/api-docs',
        },
      };

      res.status(200).json(response);
    });

    // API 路由（应用 rate limiting）
    this.app.use('/api/auth', apiRateLimiter, authRoutes);
    this.app.use('/api/users', apiRateLimiter, userRoutes);
    this.app.use('/api/me', apiRateLimiter, profileRoutes);
    this.app.use('/api/channels', apiRateLimiter, channelRoutes);
    this.app.use('/api/invites', apiRateLimiter, inviteRoutes);
    this.app.use('/api/messages', apiRateLimiter, messageRoutes);
  }

  /**
   * 初始化错误处理
   */
  private initializeErrorHandling(): void {
    // 404 处理
    this.app.use(notFoundHandler);

    // 全局错误处理
    this.app.use(errorHandler);
  }

  /**
   * 启动服务器
   */
  public async start(): Promise<void> {
    try {
      // 1. 验证配置
      logger.info('Validating configuration...');
      validateConfig();

      // 2. 连接数据库
      logger.info('Connecting to databases...');
      await initializeDatabases();

      // 3. 初始化 Socket.IO
      logger.info('Initializing Socket.IO...');
      await socketService.initialize(this.server);

      // 4. 启动 HTTP 服务器
      this.server.listen(this.port, config.server.host, () => {
        logger.info(`🚀 Server started successfully`, {
          environment: config.server.env,
          port: this.port,
          host: config.server.host,
          url: `http://${config.server.host}:${this.port}`,
          socketIO: socketService.isInitialized(),
        });

        logger.info('📋 Available routes:', {
          health: 'GET /health',
          api: 'GET /api',
          auth: 'POST /api/auth/register, /api/auth/login',
          channels: 'GET /api/channels, POST /api/channels',
          socketIO: 'WebSocket connection available',
        });
      });

      // 5. 优雅关闭处理
      this.setupGracefulShutdown();
    } catch (error) {
      logger.error('Failed to start server', error);
      process.exit(1);
    }
  }

  /**
   * 设置优雅关闭
   */
  private setupGracefulShutdown(): void {
    const shutdown = (signal: string) => {
      logger.info(`${signal} received, starting graceful shutdown...`);

      // 停止接收新请求
      this.server.close(async () => {
        logger.info('HTTP server closed');

        try {
          // 关闭 Socket.IO
          if (socketService.isInitialized()) {
            await socketService.close();
          }

          // 关闭数据库连接
          const { closeDatabases } = await import('@config/database');
          await closeDatabases();

          logger.info('Graceful shutdown completed');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown', error);
          process.exit(1);
        }
      });

      // 如果 30 秒后还没关闭，强制退出
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 30000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // 捕获未处理的异常
    process.on('uncaughtException', (error: Error) => {
      logger.error('Uncaught Exception', error);
      void shutdown('UNCAUGHT_EXCEPTION');
    });

    process.on('unhandledRejection', (reason: unknown) => {
      logger.error('Unhandled Rejection', reason);
      void shutdown('UNHANDLED_REJECTION');
    });
  }

  /**
   * 停止服务器（用于测试）
   */
  public async stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        logger.info('Server stopped');
        resolve();
      });
    });
  }
}

// 创建并启动应用
const app = new App();

// 仅在直接运行此文件时启动服务器
if (require.main === module) {
  app.start().catch((error) => {
    logger.error('Fatal error during startup', error);
    process.exit(1);
  });
}

export default app;
