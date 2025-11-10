/**
 * Socket.IO 服务
 * 配置 Socket.IO 服务器，包含 Redis Adapter 支持多实例部署
 */

import { Server as HTTPServer } from 'http';
import { Server as SocketIOServer, ServerOptions } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { redisConnection } from '@config/database';
import { config } from '@config/index';
import logger from '@common/utils/logger';
import {
  IClientToServerEvents,
  IServerToClientEvents,
  IInterServerEvents,
  ISocketData,
} from '../../types/socket.types';
import { socketHandlerService, TypedSocket } from './socket-handler.service';
import jwtService from '@auth/services/jwt.service';
import User from '@models/User';

const ensureString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const getFirstString = (value: unknown): string | undefined => {
  if (Array.isArray(value)) {
    return value.map(ensureString).find((item): item is string => Boolean(item));
  }
  return ensureString(value);
};

const getTransportName = (transport: unknown): string => {
  if (transport && typeof (transport as { name?: unknown }).name === 'string') {
    return (transport as { name: string }).name;
  }
  return 'unknown';
};

type EngineConnectionError = Error & {
  code?: string;
  context?: unknown;
};

/**
 * Socket.IO 配置选项
 */
const SOCKET_IO_OPTIONS: Partial<ServerOptions> = {
  cors: {
    origin: config.security.corsOrigin,
    credentials: true,
    methods: ['GET', 'POST'],
  },
  // 连接超时配置
  pingTimeout: 60000, // 60 秒
  pingInterval: 25000, // 25 秒
  // 最大 HTTP 缓冲区大小
  maxHttpBufferSize: 1e6, // 1 MB
  // 允许的升级协议
  transports: ['websocket', 'polling'],
  // 允许升级到 WebSocket
  allowUpgrades: true,
};

/**
 * Socket.IO 服务类
 */
class SocketService {
  private io: SocketIOServer<
    IClientToServerEvents,
    IServerToClientEvents,
    IInterServerEvents,
    ISocketData
  > | null = null;
  private initialized = false;

  /**
   * 初始化 Socket.IO 服务器
   * @param httpServer HTTP 服务器实例
   */
  async initialize(httpServer: HTTPServer): Promise<SocketIOServer> {
    if (this.initialized && this.io) {
      logger.warn('Socket.IO already initialized');
      return this.io;
    }

    try {
      // 创建 Socket.IO 服务器
      this.io = new SocketIOServer(httpServer, SOCKET_IO_OPTIONS);

      // 配置 Redis Adapter（支持多实例部署）
      await this.setupRedisAdapter();

      // 配置中间件
      this.setupMiddlewares();

      // 配置事件处理器
      this.setupEventHandlers();

      this.initialized = true;
      logger.info('Socket.IO initialized successfully', {
        redisAdapter: true,
        transports: SOCKET_IO_OPTIONS.transports,
      });

      return this.io;
    } catch (error) {
      logger.error('Failed to initialize Socket.IO', error);
      throw error;
    }
  }

  /**
   * 配置 Redis Adapter
   * 支持跨实例的事件广播和房间管理
   */
  private async setupRedisAdapter(): Promise<void> {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    try {
      // 获取 Redis 客户端
      const pubClient = redisConnection.getClient();

      // 创建订阅客户端（需要独立连接）
      const subClient = pubClient.duplicate();

      // 连接订阅客户端
      await subClient.connect();

      // 配置 Redis Adapter
      this.io.adapter(createAdapter(pubClient, subClient));

      logger.info('Socket.IO Redis Adapter configured', {
        redisUrl: config.database.redis.url,
      });
    } catch (error) {
      logger.error('Failed to setup Redis Adapter', error);
      throw error;
    }
  }

  /**
   * 配置中间件
   */
  private setupMiddlewares(): void {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    // 认证中间件
    this.io.use(async (socket: TypedSocket, next) => {
      try {
        const authPayload = socket.handshake.auth as Record<string, unknown> | undefined;
        const authToken = ensureString(authPayload?.token);
        const queryParams = socket.handshake.query as Record<string, unknown> | undefined;
        const queryToken = getFirstString(queryParams?.token);
        const token = authToken ?? queryToken;

        if (!token) {
          logger.warn('Socket connection attempt without token', {
            socketId: socket.id,
            address: socket.handshake.address,
          });
          // 开发环境暂时允许无 token 连接
          if (config.server.isDevelopment) {
            socket.data.userId = 'dev-user';
            socket.data.username = 'DevUser';
            socket.data.joinedChannels = new Set<string>();
            return next();
          }
          return next(new Error('Authentication token required'));
        }

        // 验证 JWT token
        const payload = jwtService.verifyAccessToken(token);

        // 从数据库获取用户信息
        const user = await User.findById(payload.userId)
          .select('username avatar')
          .lean<{ username: string; avatar?: string }>();
        if (!user) {
          return next(new Error('User not found'));
        }

        // 附加用户信息到 socket.data
        socket.data.userId = payload.userId;
        socket.data.username = user.username;
        socket.data.avatar = user.avatar;
        socket.data.joinedChannels = new Set<string>();

        logger.debug('Socket authenticated', {
          socketId: socket.id,
          userId: payload.userId,
          username: user.username,
          avatar: user.avatar,
        });

        next();
      } catch (error) {
        logger.error('Socket authentication failed', error, {
          socketId: socket.id,
        });
        next(new Error('Authentication failed'));
      }
    });

    // 连接日志中间件
    this.io.use((socket: TypedSocket, next) => {
      logger.debug('Socket connection attempt', {
        socketId: socket.id,
        transport: getTransportName(socket.conn.transport),
        address: socket.handshake.address,
      });
      next();
    });
  }

  /**
   * 配置事件处理器
   */
  private setupEventHandlers(): void {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    // 连接事件
    this.io.on('connection', (socket: TypedSocket) => {
      logger.info('Client connected', {
        socketId: socket.id,
        transport: getTransportName(socket.conn.transport),
        userId: socket.data.userId,
        username: socket.data.username,
      });

      // 监听传输升级
      socket.conn.on('upgrade', (transport: unknown) => {
        logger.debug('Transport upgraded', {
          socketId: socket.id,
          transport: getTransportName(transport),
        });
      });

      // 错误处理
      socket.on('error', (error: Error) => {
        logger.error('Socket error', error, {
          socketId: socket.id,
          userId: socket.data.userId,
        });
      });

      // 连接错误
      socket.conn.on('error', (error: Error) => {
        logger.error('Socket connection error', error, {
          socketId: socket.id,
        });
      });

      // 注册所有业务事件处理器
      socketHandlerService.registerHandlers(socket);
    });

    // 连接错误（在 handshake 阶段）
    this.io.engine.on('connection_error', (err: EngineConnectionError) => {
      logger.error('Connection error', err, {
        code: err.code,
        message: err.message,
        context: err.context,
      });
    });
  }

  /**
   * 获取 Socket.IO 实例
   */
  getIO(): SocketIOServer {
    if (!this.io || !this.initialized) {
      throw new Error('Socket.IO not initialized. Call initialize() first.');
    }
    return this.io;
  }

  /**
   * 检查是否已初始化
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * 向指定用户发送事件
   * @param userId 用户 ID
   * @param event 事件名称
   * @param data 事件数据
   */
  emitToUser<K extends keyof IServerToClientEvents>(
    userId: string,
    event: K,
    ...payload: Parameters<IServerToClientEvents[K]>
  ): void {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    // 向用户的所有连接发送（房间名使用 user:userId 格式）
    this.io.to(`user:${userId}`).emit(event, ...payload);
    logger.debug('Event emitted to user', { userId, event });
  }

  /**
   * 向指定频道发送事件
   * @param channelId 频道 ID
   * @param event 事件名称
   * @param data 事件数据
   */
  emitToChannel<K extends keyof IServerToClientEvents>(
    channelId: string,
    event: K,
    ...payload: Parameters<IServerToClientEvents[K]>
  ): void {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    // 向频道的所有成员发送（房间名使用 channel:channelId 格式）
    this.io.to(`channel:${channelId}`).emit(event, ...payload);
    logger.debug('Event emitted to channel', { channelId, event });
  }

  /**
   * 向所有连接的客户端广播事件
   * @param event 事件名称
   * @param data 事件数据
   */
  broadcast<K extends keyof IServerToClientEvents>(
    event: K,
    ...payload: Parameters<IServerToClientEvents[K]>
  ): void {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    this.io.emit(event, ...payload);
    logger.debug('Event broadcasted', { event });
  }

  /**
   * 获取在线用户数量
   */
  async getOnlineUserCount(): Promise<number> {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    const sockets = await this.io.fetchSockets();
    return sockets.length;
  }

  /**
   * 获取频道的在线成员数量
   * @param channelId 频道 ID
   */
  getChannelMemberCount(channelId: string): Promise<number> {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    const room = this.io.sockets.adapter.rooms.get(`channel:${channelId}`);
    return Promise.resolve(room ? room.size : 0);
  }

  /**
   * 强制断开用户的所有连接
   * @param userId 用户 ID
   */
  async disconnectUser(userId: string): Promise<void> {
    if (!this.io) {
      throw new Error('Socket.IO not initialized');
    }

    const sockets = await this.io.in(`user:${userId}`).fetchSockets();
    for (const socket of sockets) {
      socket.disconnect(true);
    }

    logger.info('User disconnected', { userId, socketCount: sockets.length });
  }

  /**
   * 关闭 Socket.IO 服务器
   */
  async close(): Promise<void> {
    if (!this.io) {
      return;
    }

    return new Promise((resolve) => {
      void this.io!.close(() => {
        logger.info('Socket.IO server closed');
        this.io = null;
        this.initialized = false;
        resolve();
      });
    });
  }
}

// 导出单例
export const socketService = new SocketService();
export default socketService;
