# FMH Chat Backend

FMH Chat 后端服务 - 基于 Node.js + Express + Socket.IO 的实时聊天系统

## 快速开始

### 前置要求

- Node.js >= 18.0.0
- MongoDB >= 6.0
- Redis >= 7.0

### 安装

```bash
# 安装依赖
npm install

# 准备环境变量
cp .env.example .env
# 编辑 .env，配置 MongoDB (Atlas 等) 和 Redis (Redis Cloud 等) 连接字符串
```

> **提示**  
> 如果使用托管服务：  
> - MongoDB Atlas：复制 `mongodb+srv://` 连接 URI，确保包含用户名、密码、数据库名，并在 `.env` 的 `MONGODB_URI` 中更新。  
> - Redis Cloud / Upstash：复制 `redis://`/`rediss://` 连接字符串，写入 `REDIS_URL`。若提供 TLS 端口，使用 `rediss://`。  
> - 为 `JWT_ACCESS_SECRET`、`JWT_REFRESH_SECRET` 生成至少 64 字节的随机十六进制字符串。

### 开发

```bash
# 启动开发服务器（自动重载）
npm run dev

# 类型检查
npm run type-check

# 代码检查
npm run lint

# 自动修复代码风格
npm run lint:fix

# 运行测试
npm test

# 构建生产版本
npm run build

# 运行生产版本
npm start
```

## Docker 快速启动

如果本地没有 MongoDB 和 Redis，可以使用 Docker 快速启动：

```bash
# MongoDB
docker run -d \
  --name fmh-mongodb \
  -p 27017:27017 \
  -e MONGO_INITDB_ROOT_USERNAME=admin \
  -e MONGO_INITDB_ROOT_PASSWORD=password \
  mongo:6

# Redis
docker run -d \
  --name fmh-redis \
  -p 6379:6379 \
  redis:7-alpine

# 更新 .env 中的连接字符串
MONGODB_URI=mongodb://admin:password@localhost:27017/fmh_chat?authSource=admin
REDIS_URL=redis://localhost:6379
```

## API 测试

### 健康检查

```bash
curl http://localhost:3000/health
```

### 用户注册

```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "testuser",
    "email": "test@example.com",
    "password": "Test1234"
  }'
```

### 用户登录

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test1234"
  }'
```

响应示例：
```json
{
  "success": true,
  "data": {
    "user": {
      "_id": "...",
      "username": "testuser",
      "email": "test@example.com",
      "avatar": "https://cdn.fmh.chat/avatars/default.png",
      "status": "offline",
      "lastSeen": "2025-10-13T10:30:00.000Z"
    },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  }
}
```

### 获取当前用户

```bash
# 使用登录返回的 accessToken
curl http://localhost:3000/api/auth/me \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

### 刷新 Token

```bash
curl -X POST http://localhost:3000/api/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "YOUR_REFRESH_TOKEN"
  }'
```

### 登出

```bash
curl -X POST http://localhost:3000/api/auth/logout \
  -H "Authorization: Bearer YOUR_ACCESS_TOKEN"
```

## 项目结构

```
backend/
├── src/
│   ├── auth/                 # 认证模块
│   │   ├── controllers/      # 控制器
│   │   ├── services/         # 业务逻辑
│   │   ├── middlewares/      # 中间件
│   │   └── routes/           # 路由
│   ├── chat-core/            # 核心聊天（待实现）
│   ├── rooms/                # 频道管理（待实现）
│   ├── presence/             # 在线状态（待实现）
│   ├── common/               # 公共工具
│   │   ├── middleware/       # 公共中间件
│   │   └── utils/            # 工具函数
│   ├── models/               # 数据模型
│   ├── config/               # 配置管理
│   ├── types/                # 类型定义
│   └── server.ts             # 主入口
├── tests/                    # 测试文件
│   ├── unit/                 # 单元测试
│   └── integration/          # 集成测试
├── logs/                     # 日志目录（自动创建）
└── package.json
```

## 环境变量

详见 `.env.example` 文件，主要配置项：

```bash
# 服务器
NODE_ENV=development
PORT=3000

# 数据库
MONGODB_URI=mongodb://localhost:27017/fmh_chat
REDIS_URL=redis://localhost:6379

# JWT（生产环境务必更换）
JWT_ACCESS_SECRET=your-access-secret-min-32-chars
JWT_REFRESH_SECRET=your-refresh-secret-min-32-chars

# CORS
CORS_ORIGIN=http://localhost:3001

# Rate Limiting
RATE_LIMIT_LOGIN_MAX=5        # 登录：5次/分钟
RATE_LIMIT_API_MAX=100        # API：100次/分钟
RATE_LIMIT_MESSAGE_MAX=20     # 消息：20条/秒
```

## 安全建议

### 生产环境

1. **更换所有密钥**
   ```bash
   # 生成随机密钥
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

2. **启用 HTTPS**
   - 配置 SSL 证书
   - 使用 Let's Encrypt 或云服务商证书

3. **限制 CORS**
   ```bash
   CORS_ORIGIN=https://app.fmh.chat
   ```

4. **配置防火墙**
   - 只开放必要端口（80, 443）
   - MongoDB 和 Redis 不对外暴露

5. **启用日志监控**
   - 配置 Sentry 错误追踪
   - 设置告警规则

## 已实现的功能

### ✅ 认证模块
- 用户注册（邮箱/密码）
- 用户登录
- JWT 双 Token（Access + Refresh）
- Token 刷新
- 用户登出
- 密码加密（bcrypt 12轮）
- Token 黑名单

### ✅ 安全特性
- Rate Limiting（登录、API、消息）
- CORS 配置
- Helmet 安全头
- 请求验证
- 错误处理
- 日志记录

### ✅ 数据库
- MongoDB 连接管理
- Redis 连接管理
- User 数据模型
- 索引优化
- Web3 字段预留

## 待实现的功能

### 🔄 第 2 周
- [ ] Channel 数据模型
- [ ] Message 数据模型
- [ ] 频道 CRUD API
- [ ] 频道成员管理
- [ ] 权限控制
- [ ] 单元测试

### 🔄 第 3 周
- [ ] Socket.IO 实时通信
- [ ] 消息收发
- [ ] 在线状态
- [ ] 消息 ACK
- [ ] Redis Pub/Sub

## 故障排查

### MongoDB 连接失败
```bash
# 检查 MongoDB 是否运行
docker ps | grep mongodb

# 查看日志
docker logs fmh-mongodb

# 测试连接
mongosh mongodb://admin:password@localhost:27017
```

### Redis 连接失败
```bash
# 检查 Redis 是否运行
docker ps | grep redis

# 测试连接
redis-cli ping
```

### 端口被占用
```bash
# 查看端口占用
lsof -i :3000

# 杀死进程
kill -9 PID
```

## 贡献指南

1. Fork 项目
2. 创建功能分支 (`git checkout -b feature/AmazingFeature`)
3. 提交代码 (`git commit -m 'feat: Add some AmazingFeature'`)
4. 推送到分支 (`git push origin feature/AmazingFeature`)
5. 创建 Pull Request

## 许可证

MIT

## 联系方式

- 项目文档: [/docs](/docs)
- 问题反馈: GitHub Issues
