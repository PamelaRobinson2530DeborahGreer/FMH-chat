# 🔍 人工审核清单

**项目：** FMH Chat Backend
**日期：** 2025-01-15
**状态：** 需要审核

---

## 🚨 关键安全审核（必须）

### 1. 环境变量和密钥配置

**优先级：P0（阻塞性）**

#### 需要审核的文件：
- ✅ [.env.example](/Applications/FMH chat/fmh-chat/backend/.env.example)
- ✅ [.env.docker.example](/Applications/FMH chat/fmh-chat/backend/.env.docker.example)
- ⚠️ `.env` 文件（生产环境）

#### 检查项：

**JWT 密钥：**
```bash
# 位置：.env
JWT_SECRET=你的超级安全密钥-必须更改
JWT_REFRESH_SECRET=你的超级安全刷新密钥-必须更改
```

❌ **问题：** 示例中使用的是明文提示，生产环境必须使用强随机密钥

✅ **建议操作：**
```bash
# 生成强随机密钥（至少 32 字节）
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 在生产环境 .env 中设置：
JWT_SECRET=<生成的密钥1>
JWT_REFRESH_SECRET=<生成的密钥2>
```

**Redis 密码：**
```bash
# 位置：.env
REDIS_PASSWORD=
```

❌ **问题：** 生产环境 Redis 应该设置密码

✅ **建议操作：**
```bash
# 生成 Redis 密码
REDIS_PASSWORD=$(openssl rand -base64 32)
```

**数据库连接字符串：**
```bash
# 位置：.env
MONGO_URI=mongodb://localhost:27017/fmh-chat
```

❌ **问题：** 生产环境应使用认证的 MongoDB 连接

✅ **建议操作：**
```bash
# 使用认证连接
MONGO_URI=mongodb://username:password@host:27017/fmh-chat?authSource=admin
```

---

### 2. CORS 配置

**优先级：P0（阻塞性）**

#### 需要审核的文件：
- [src/config/index.ts:178-187](/Applications/FMH chat/fmh-chat/backend/src/config/index.ts#L178-L187)

#### 当前配置：
```typescript
// 文件位置：src/config/index.ts
cors: {
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
}
```

❌ **问题：**
1. 默认值只允许单个源
2. 生产环境可能需要多个源（Web、移动端）
3. 没有通配符保护

✅ **建议操作：**
```typescript
// 选项 1：多个允许的源
cors: {
  origin: (origin, callback) => {
    const allowedOrigins = process.env.CORS_ORIGIN?.split(',') || [
      'http://localhost:5173',
      'http://localhost:3000',
    ];

    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}

// 选项 2：生产环境严格限制
cors: {
  origin: process.env.NODE_ENV === 'production'
    ? ['https://yourdomain.com', 'https://app.yourdomain.com']
    : true,
  credentials: true,
}
```

**需要在 .env 中配置：**
```bash
# 开发环境
CORS_ORIGIN=http://localhost:5173,http://localhost:3000

# 生产环境
CORS_ORIGIN=https://yourdomain.com,https://app.yourdomain.com
```

---

### 3. 速率限制配置

**优先级：P1（重要）**

#### 需要审核的文件：
- [src/common/middleware/rate-limiter.ts](/Applications/FMH chat/fmh-chat/backend/src/common/middleware/rate-limiter.ts)

#### 当前配置：
```typescript
// 认证端点：每 15 分钟 5 次
export const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  // ...
});

// 消息端点：每分钟 60 次
export const messageLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 60,
  // ...
});
```

⚠️ **需要审核：**
1. 速率限制是否适合你的使用场景？
2. 是否需要针对不同用户等级设置不同限制？
3. 是否需要添加 IP 黑名单？

✅ **建议调整：**

**认证端点可能过于严格：**
- 当前：15分钟 5 次（用户可能频繁登录/登出测试）
- 建议：15分钟 10-15 次

**消息端点可能需要更细粒度：**
```typescript
// 选项：根据用户角色区分
export const createDynamicMessageLimiter = () => {
  return async (req, res, next) => {
    const user = (req as IAuthRequest).user;
    const userRole = user?.role || 'guest';

    const limits = {
      admin: 1000,    // 管理员每分钟 1000 条
      premium: 120,   // VIP 用户每分钟 120 条
      normal: 60,     // 普通用户每分钟 60 条
      guest: 10,      // 访客每分钟 10 条
    };

    const max = limits[userRole] || limits.guest;
    // 应用动态限制...
  };
};
```

---

### 4. Socket.IO 安全配置

**优先级：P1（重要）**

#### 需要审核的文件：
- [src/common/services/socket.service.ts:61-78](/Applications/FMH chat/fmh-chat/backend/src/common/services/socket.service.ts#L61-L78)

#### 当前配置：
```typescript
const io = new Server(server, {
  cors: config.cors,
  path: '/socket.io',
  transports: ['websocket', 'polling'],
  pingTimeout: 60000,
  pingInterval: 25000,
  maxHttpBufferSize: 1e6, // 1MB
});
```

⚠️ **需要审核：**

**最大缓冲区大小：**
- 当前：1MB
- 如果允许文件上传，需要增加
- 如果只是文本消息，可以减小到 100KB

**连接超时配置：**
- `pingTimeout: 60000` (60秒) - 是否适合？
- `pingInterval: 25000` (25秒) - 是否适合？

**传输方式：**
- `['websocket', 'polling']` - 是否允许降级到 polling？
- 生产环境建议只使用 `['websocket']` 提高性能

✅ **建议配置：**
```typescript
const io = new Server(server, {
  cors: config.cors,
  path: '/socket.io',
  transports: process.env.NODE_ENV === 'production'
    ? ['websocket']  // 生产环境只用 WebSocket
    : ['websocket', 'polling'],  // 开发环境允许降级
  pingTimeout: 30000,  // 减少到 30 秒
  pingInterval: 15000, // 减少到 15 秒
  maxHttpBufferSize: process.env.MAX_MESSAGE_SIZE
    ? parseInt(process.env.MAX_MESSAGE_SIZE)
    : 100 * 1024,  // 100KB（纯文本）
  connectTimeout: 45000,  // 连接超时
  // 添加连接数限制
  maxConnections: process.env.MAX_CONNECTIONS
    ? parseInt(process.env.MAX_CONNECTIONS)
    : undefined,
});
```

---

## 🗄️ 数据库审核

### 5. MongoDB 索引优化

**优先级：P1（重要）**

#### 需要审核的文件：
- [src/models/User.ts](/Applications/FMH chat/fmh-chat/backend/src/models/User.ts)
- [src/models/Channel.ts](/Applications/FMH chat/fmh-chat/backend/src/models/Channel.ts)
- [src/models/Message.ts](/Applications/FMH chat/fmh-chat/backend/src/models/Message.ts)

#### 已创建的索引：

**User 模型：**
```typescript
// 文件：src/models/User.ts
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ username: 1 }, { unique: true });
userSchema.index({ walletAddress: 1 }, { unique: true, sparse: true });
```

⚠️ **警告：** 测试时看到重复索引警告
```
Warning: Duplicate schema index on {"email":1}
Warning: Duplicate schema index on {"username":1}
```

✅ **需要检查：**
1. 是否同时使用了字段级 `index: true` 和 `schema.index()`？
2. 移除重复的索引定义

**Message 模型：**
```typescript
// 文件：src/models/Message.ts
messageSchema.index({ channelId: 1, timestamp: -1 });
messageSchema.index({ channelId: 1, userId: 1, timestamp: -1 });
messageSchema.index({ content: 'text' });
```

✅ **建议添加索引：**
```typescript
// 用于搜索优化
messageSchema.index({ channelId: 1, content: 'text', timestamp: -1 });

// 用于未读消息查询
messageSchema.index({ channelId: 1, timestamp: 1, readBy: 1 });

// TTL 索引（自动删除旧消息）
messageSchema.index(
  { timestamp: 1 },
  {
    expireAfterSeconds: 90 * 24 * 60 * 60,  // 90 天
    partialFilterExpression: { pinned: { $ne: true } }  // 不删除置顶消息
  }
);
```

**Channel 模型：**
```typescript
// 文件：src/models/Channel.ts
channelSchema.index({ type: 1, createdAt: -1 });
channelSchema.index({ 'members.userId': 1 });
```

✅ **建议添加索引：**
```typescript
// 用于公共频道列表查询
channelSchema.index({ type: 1, memberCount: -1 });

// 用于用户频道查询
channelSchema.index({ 'members.userId': 1, 'members.lastReadAt': -1 });
```

---

### 6. 数据库连接池配置

**优先级：P1（重要）**

#### 需要审核的文件：
- [src/config/database.ts:32-53](/Applications/FMH chat/fmh-chat/backend/src/config/database.ts#L32-L53)

#### 当前配置：
```typescript
await mongoose.connect(mongoUri, {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
});
```

⚠️ **缺少连接池配置**

✅ **建议添加：**
```typescript
await mongoose.connect(mongoUri, {
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  // 添加连接池配置
  maxPoolSize: parseInt(process.env.MONGO_POOL_SIZE || '10'),
  minPoolSize: parseInt(process.env.MONGO_MIN_POOL_SIZE || '2'),
  // 添加重试配置
  retryWrites: true,
  retryReads: true,
  // 读写偏好
  readPreference: 'secondaryPreferred',  // 读取优先从副本
  // 添加压缩
  compressors: ['zlib'],
});
```

**添加到 .env：**
```bash
MONGO_POOL_SIZE=10
MONGO_MIN_POOL_SIZE=2
```

---

## 🔒 权限和验证审核

### 7. API 权限检查

**优先级：P0（阻塞性）**

#### 需要逐一审核的端点：

**认证端点（公开）：**
- ✅ POST /api/auth/register - 公开
- ✅ POST /api/auth/login - 公开
- ✅ POST /api/auth/refresh - 公开
- ✅ POST /api/auth/logout - 需要认证 ✓
- ✅ GET /api/auth/me - 需要认证 ✓

**频道端点：**
- ✅ GET /api/channels - 需要认证 ✓
- ✅ GET /api/channels/public - 需要认证 ✓
- ✅ POST /api/channels - 需要认证 ✓
- ✅ GET /api/channels/:id - 需要成员权限 ✓
- ⚠️ PATCH /api/channels/:id - 需要 Admin 权限 ✓
- ⚠️ DELETE /api/channels/:id - 需要 Owner 权限 ✓
- ⚠️ POST /api/channels/:id/members - 需要 Admin 权限 ✓
- ⚠️ DELETE /api/channels/:id/members/:userId - 需要权限检查

**需要手动测试：**
```bash
# 测试非 Admin 用户能否删除其他成员
# 1. 创建两个用户 A 和 B
# 2. A 创建频道，添加 B 为 Member
# 3. B 尝试删除 A（应该失败）
# 4. B 尝试删除自己（应该成功）
```

**消息端点：**
- ✅ GET /api/channels/:id/messages - 需要成员权限 ✓
- ⚠️ POST /api/messages (Socket.IO) - 需要成员权限
- ⚠️ PATCH /api/messages/:id (Socket.IO) - 需要消息所有者权限
- ⚠️ DELETE /api/messages/:id (Socket.IO) - 需要所有者或 Moderator 权限

---

### 8. 输入验证审核

**优先级：P0（阻塞性）**

#### 需要审核的文件：
- [src/auth/controllers/auth.controller.ts](/Applications/FMH chat/fmh-chat/backend/src/auth/controllers/auth.controller.ts)
- [src/rooms/controllers/channel.controller.ts](/Applications/FMH chat/fmh-chat/backend/src/rooms/controllers/channel.controller.ts)
- [src/rooms/controllers/message.controller.ts](/Applications/FMH chat/fmh-chat/backend/src/rooms/controllers/message.controller.ts)

#### 检查项：

**字符串长度限制：**
```typescript
// 需要检查的地方：
- 用户名：最小 3，最大 ？
- 密码：最小 6，最大 ？
- 频道名称：最小 1，最大 ？
- 频道描述：最大 ？
- 消息内容：最大 ？
```

⚠️ **当前问题：**
```typescript
// src/auth/controllers/auth.controller.ts
export const registerValidation = [
  body('username').isLength({ min: 3 }).trim().escape(),
  body('password').isLength({ min: 6 }),
  body('email').isEmail().normalizeEmail(),
];
```

❌ **缺少最大长度限制！**

✅ **建议修复：**
```typescript
export const registerValidation = [
  body('username')
    .isLength({ min: 3, max: 30 })  // 添加最大长度
    .trim()
    .escape()
    .matches(/^[a-zA-Z0-9_-]+$/)  // 只允许字母数字下划线
    .withMessage('Username can only contain letters, numbers, underscores and hyphens'),

  body('password')
    .isLength({ min: 6, max: 128 })  // 添加最大长度
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)  // 强密码策略（可选）
    .withMessage('Password must contain uppercase, lowercase and number'),

  body('email')
    .isEmail()
    .isLength({ max: 255 })  // 添加最大长度
    .normalizeEmail(),
];
```

**消息内容验证：**
```typescript
// Socket.IO 事件中缺少验证
// 文件：src/common/services/socket-handler.service.ts

private async handleMessageSend(
  socket: AuthSocket,
  data: MessageSendPayload,
  callback?: (response: AckResponse<MessageNewPayload>) => void
): Promise<void> {
  // ❌ 缺少内容长度验证
  const { channelId, content, type = MessageType.TEXT } = data;

  // ✅ 建议添加：
  if (!content || content.trim().length === 0) {
    callback?.({
      success: false,
      error: { message: 'Message content cannot be empty', code: 'MSG_4001' },
    });
    return;
  }

  if (content.length > 4000) {  // 4000 字符限制
    callback?.({
      success: false,
      error: { message: 'Message too long (max 4000 characters)', code: 'MSG_4002' },
    });
    return;
  }

  // 继续处理...
}
```

---

## 🐳 Docker 生产配置审核

### 9. Docker 安全配置

**优先级：P1（重要）**

#### 需要审核的文件：
- [Dockerfile](/Applications/FMH chat/fmh-chat/backend/Dockerfile)
- [docker-compose.yml](/Applications/FMH chat/fmh-chat/backend/docker-compose.yml)

#### Dockerfile 检查：

✅ **已实现的安全措施：**
- ✅ 使用 alpine 基础镜像（体积小）
- ✅ 多阶段构建（减小镜像大小）
- ✅ 非 root 用户运行（nodejs:nodejs）
- ✅ dumb-init 处理信号

⚠️ **建议添加：**
```dockerfile
# 在 Production 阶段添加：

# 1. 固定基础镜像版本（避免自动更新）
FROM node:18.19.0-alpine  # 指定具体版本

# 2. 添加安全扫描
RUN apk add --no-cache dumb-init \
    && apk update \
    && apk upgrade  # 更新系统包

# 3. 移除不必要的包
RUN rm -rf /var/cache/apk/*

# 4. 设置只读文件系统（可选）
VOLUME ["/app/logs"]  # 只有日志目录可写
```

#### docker-compose.yml 检查：

⚠️ **需要添加的配置：**

```yaml
services:
  backend:
    # 添加资源限制
    deploy:
      resources:
        limits:
          cpus: '1.0'
          memory: 512M
        reservations:
          cpus: '0.5'
          memory: 256M

    # 添加安全选项
    security_opt:
      - no-new-privileges:true

    # 添加只读根文件系统（可选）
    read_only: true
    tmpfs:
      - /tmp
      - /app/logs

    # 添加日志限制
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"

  mongo:
    # 添加认证
    environment:
      MONGO_INITDB_ROOT_USERNAME: ${MONGO_USERNAME}
      MONGO_INITDB_ROOT_PASSWORD: ${MONGO_PASSWORD}

    # 添加资源限制
    deploy:
      resources:
        limits:
          cpus: '1.0'
          memory: 1G

  redis:
    # 添加配置文件挂载
    volumes:
      - ./redis.conf:/usr/local/etc/redis/redis.conf:ro
      - redis-data:/data
    command: redis-server /usr/local/etc/redis/redis.conf
```

---

## ⚡ 性能审核

### 10. 缓存策略审核

**优先级：P2（一般）**

#### 需要审核的 TTL 配置：

```typescript
// src/common/services/online-status.service.ts
const TTL = 60; // 60 秒

// src/rooms/services/unread-cache.service.ts
private readonly ttl = 300; // 5 分钟

// src/rooms/services/channel-cache.service.ts
private readonly channelTTL = 900; // 15 分钟
private readonly membersTTL = 300; // 5 分钟
```

⚠️ **需要根据实际使用调整：**

1. **在线状态 TTL (60秒)**
   - 适合：实时性要求高的场景
   - 可能需要减少：导致频繁的 Redis 查询
   - 建议：监控后调整到 30-120 秒

2. **未读计数 TTL (5分钟)**
   - 适合：大多数场景
   - 风险：用户可能看到过时的未读数
   - 建议：保持或增加到 10 分钟

3. **频道信息 TTL (15分钟)**
   - 适合：频道信息不常变更
   - 风险：成员变化可能不及时更新
   - 建议：使用主动失效策略（已实现）

---

### 11. 数据库查询性能

**优先级：P2（一般）**

#### 需要审核的查询：

**可能的 N+1 查询：**
```typescript
// src/rooms/services/channel.service.ts
async getUserChannels(userId: string): Promise<IChannelDocument[]> {
  const channels = await Channel.find({
    'members.userId': new Types.ObjectId(userId),
  })
    .populate('createdBy', 'username avatar')  // ⚠️ Populate 可能很慢
    .sort({ updatedAt: -1 })
    .lean();

  return channels;
}
```

✅ **建议优化：**
```typescript
// 选项 1：使用聚合管道
async getUserChannels(userId: string) {
  return Channel.aggregate([
    { $match: { 'members.userId': new Types.ObjectId(userId) } },
    { $lookup: {
        from: 'users',
        localField: 'createdBy',
        foreignField: '_id',
        as: 'creator',
      }
    },
    { $unwind: '$creator' },
    { $project: {
        name: 1,
        type: 1,
        memberCount: 1,
        'creator.username': 1,
        'creator.avatar': 1,
      }
    },
    { $sort: { updatedAt: -1 } },
  ]);
}

// 选项 2：缓存用户信息
// 避免每次都 populate，使用缓存的用户数据
```

---

## 📝 日志和监控审核

### 12. 日志记录审核

**优先级：P2（一般）**

#### 需要审核的文件：
- [src/common/utils/logger.ts](/Applications/FMH chat/fmh-chat/backend/src/common/utils/logger.ts)

#### 检查项：

**敏感信息过滤：**
```typescript
// ⚠️ 需要确保不记录敏感信息
logger.info('User login', {
  userId: user._id,
  // ❌ 不要记录：
  // password: user.password,
  // token: accessToken,
  // email: user.email,  // 可能涉及隐私
});
```

✅ **建议添加敏感信息过滤器：**
```typescript
// src/common/utils/logger.ts

const sensitiveFields = ['password', 'token', 'accessToken', 'refreshToken', 'secret'];

const sanitizeMeta = (meta: any): any => {
  if (!meta || typeof meta !== 'object') return meta;

  const sanitized = { ...meta };
  for (const key of sensitiveFields) {
    if (key in sanitized) {
      sanitized[key] = '[REDACTED]';
    }
  }

  // 递归处理嵌套对象
  for (const key in sanitized) {
    if (typeof sanitized[key] === 'object') {
      sanitized[key] = sanitizeMeta(sanitized[key]);
    }
  }

  return sanitized;
};

// 在 logger.info/error 中使用
logger.info('User action', sanitizeMeta(metadata));
```

**日志级别配置：**
```typescript
// ⚠️ 生产环境应该使用 'info' 或 'warn'
const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',  // ✓ 可配置
  // ...
});
```

✅ **在 .env 中配置：**
```bash
# 开发环境
LOG_LEVEL=debug

# 生产环境
LOG_LEVEL=info
```

---

## 🧪 测试审核

### 13. 测试覆盖率

**优先级：P2（一般）**

当前覆盖率较低（~20-30%），需要添加更多测试：

**缺少测试的模块：**
- ⚠️ Socket.IO 事件处理器
- ⚠️ 中间件（authenticate, rate-limiter）
- ⚠️ 服务层业务逻辑
- ⚠️ 错误处理流程

**建议优先测试：**
1. 认证中间件（authenticate.ts）
2. 权限中间件（channel-access.ts）
3. Socket.IO 消息发送流程
4. 缓存失效逻辑

---

## 📋 总结清单

### 必须立即处理（P0）

- [ ] **更改所有默认密钥和密码**
  - JWT_SECRET
  - JWT_REFRESH_SECRET
  - REDIS_PASSWORD
  - MONGO 认证

- [ ] **审核 CORS 配置**
  - 设置生产环境允许的源
  - 移除通配符

- [ ] **审核 API 权限**
  - 手动测试所有受保护端点
  - 确认权限检查正确

- [ ] **添加输入验证最大长度**
  - 用户名、密码、邮箱
  - 频道名称、描述
  - 消息内容

### 重要但不紧急（P1）

- [ ] **优化速率限制**
  - 根据实际使用调整限制
  - 考虑用户等级

- [ ] **优化数据库索引**
  - 移除重复索引
  - 添加建议的索引
  - 添加 TTL 索引

- [ ] **Socket.IO 生产配置**
  - 调整超时参数
  - 限制缓冲区大小
  - 考虑只使用 WebSocket

- [ ] **Docker 安全加固**
  - 添加资源限制
  - 添加安全选项
  - 配置日志限制

### 可选优化（P2）

- [ ] **调整缓存 TTL**
  - 监控后调整
  - 平衡实时性和性能

- [ ] **优化数据库查询**
  - 识别 N+1 查询
  - 使用聚合管道

- [ ] **添加日志过滤**
  - 过滤敏感信息
  - 调整日志级别

- [ ] **提高测试覆盖率**
  - 添加 Socket.IO 测试
  - 添加中间件测试

---

## 🔧 快速操作指南

### 生成安全密钥
```bash
# 生成 JWT 密钥
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('JWT_REFRESH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"

# 生成 Redis 密码
openssl rand -base64 32
```

### 测试 API 权限
```bash
# 测试未认证访问
curl -X GET http://localhost:3000/api/channels

# 测试认证访问
TOKEN="your-jwt-token"
curl -X GET http://localhost:3000/api/channels \
  -H "Authorization: Bearer $TOKEN"

# 测试权限不足
curl -X DELETE http://localhost:3000/api/channels/xxx \
  -H "Authorization: Bearer $TOKEN"
```

### 检查 MongoDB 索引
```bash
# 连接到 MongoDB
mongosh mongodb://localhost:27017/fmh-chat

# 查看所有索引
db.users.getIndexes()
db.channels.getIndexes()
db.messages.getIndexes()
```

---

**审核完成后，请更新此清单并记录处理结果！**
