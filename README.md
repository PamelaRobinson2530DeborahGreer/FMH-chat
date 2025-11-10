# FMH Chat - 面向游戏用户的实时聊天系统

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue)](https://www.typescriptlang.org/)

## 项目概述

FMH Chat 是一个为游戏用户设计的实时聊天系统，支持文本消息、频道管理、在线状态等核心功能，并为未来的 Web3 集成预留了接口。

### 核心特性

- ✅ 实时消息收发（WebSocket）
- ✅ 频道管理（公开/私有频道）
- ✅ 用户认证（JWT）
- ✅ 在线状态追踪
- ✅ 消息历史记录
- 🔄 Web3 登录（预留接口）
- 🔄 AI 助手（预留接口）

## 技术栈

### 后端
- **运行时**: Node.js 18+ / TypeScript 5.0
- **框架**: Express.js 4.x
- **实时通信**: Socket.IO 4.x
- **数据库**: MongoDB 6.x (Mongoose ODM)
- **缓存**: Redis 7.x
- **认证**: JWT (jsonwebtoken)
- **密码加密**: bcryptjs

### 前端
- **框架**: Next.js 14 (App Router)
- **UI 库**: React 18
- **样式**: Tailwind CSS 3.x
- **状态管理**: Zustand
- **WebSocket 客户端**: Socket.IO Client

### 开发工具
- **代码质量**: ESLint + Prettier
- **测试**: Jest + Supertest
- **部署**: Docker + Docker Compose
- **CI/CD**: GitHub Actions

## 项目结构

```
fmh-chat/
├── backend/                 # 后端服务
│   ├── src/
│   │   ├── auth/           # 认证模块
│   │   ├── chat-core/      # 核心聊天功能
│   │   ├── rooms/          # 频道管理
│   │   ├── presence/       # 在线状态
│   │   ├── common/         # 公共工具
│   │   ├── models/         # 数据模型
│   │   ├── config/         # 配置文件
│   │   └── server.ts       # 主入口
│   ├── tests/              # 测试文件
│   └── package.json
├── frontend/               # 前端应用
│   ├── app/                # Next.js 页面
│   ├── components/         # React 组件
│   ├── lib/                # 工具库
│   ├── hooks/              # 自定义 Hooks
│   └── package.json
├── docs/                   # 项目文档
├── .github/workflows/      # CI/CD 配置
├── docker-compose.yml      # Docker 编排
└── README.md
```

## 快速开始

### 前置要求

- Node.js >= 18.0.0
- MongoDB >= 6.0
- Redis >= 7.0
- Docker & Docker Compose (可选)

### 安装步骤

#### 方式一：Docker Compose（推荐）

```bash
# 1. 克隆仓库
git clone https://github.com/your-org/fmh-chat.git
cd fmh-chat

# 2. 配置环境变量
cp .env.example .env
# 编辑 .env 文件，设置必要的配置

# 3. 启动所有服务
docker-compose up -d

# 4. 查看日志
docker-compose logs -f
```

访问：
- 前端: http://localhost:3001
- 后端 API: http://localhost:3000
- API 文档: http://localhost:3000/api-docs

#### 方式二：本地开发

**后端**

```bash
cd backend

# 安装依赖
npm install

# 配置环境变量
cp .env.example .env

# 启动 MongoDB 和 Redis（需要提前安装）
# 或使用 Docker：
docker run -d -p 27017:27017 --name mongodb mongo:6
docker run -d -p 6379:6379 --name redis redis:7-alpine

# 运行数据库迁移（如果有）
npm run migrate

# 启动开发服务器
npm run dev
```

**前端**

```bash
cd frontend

# 安装依赖
npm install

# 配置环境变量
cp .env.local.example .env.local

# 启动开发服务器
npm run dev
```

## 开发指南

### 环境变量配置

详见 `.env.example` 文件，必需配置项：

```bash
# 数据库
MONGODB_URI=mongodb://localhost:27017/fmh_chat
REDIS_URL=redis://localhost:6379

# JWT 密钥（生产环境必须更换）
JWT_ACCESS_SECRET=your-secret-key
JWT_REFRESH_SECRET=your-refresh-secret

# 服务端口
PORT=3000

# CORS 允许来源
CORS_ORIGIN=http://localhost:3001
```

### 代码规范

项目使用 ESLint 和 Prettier 进行代码质量控制：

```bash
# 代码检查
npm run lint

# 自动修复
npm run lint:fix

# 格式化代码
npm run format
```

### 测试

```bash
# 运行所有测试
npm test

# 运行单元测试
npm run test:unit

# 运行集成测试
npm run test:integration

# 测试覆盖率
npm run test:coverage
```

### Git 工作流

```bash
# 创建功能分支
git checkout -b feature/your-feature-name

# 提交代码（需通过 lint 检查）
git add .
git commit -m "feat: your feature description"

# 推送到远程
git push origin feature/your-feature-name

# 创建 Pull Request
```

提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范：

- `feat:` 新功能
- `fix:` 修复 Bug
- `docs:` 文档更新
- `style:` 代码格式调整
- `refactor:` 代码重构
- `test:` 测试相关
- `chore:` 构建/工具配置

## API 文档

### REST API

详细 API 文档请访问：[API.md](./docs/API.md)

**主要接口：**

```
POST   /api/auth/register        # 用户注册
POST   /api/auth/login           # 用户登录
POST   /api/auth/refresh         # 刷新 Token
GET    /api/auth/me              # 获取当前用户

GET    /api/channels             # 获取频道列表
POST   /api/channels             # 创建频道
GET    /api/channels/:id         # 获取频道详情
GET    /api/channels/:id/messages # 获取历史消息
```

### WebSocket 事件

详细事件文档请访问：[WEBSOCKET.md](./docs/WEBSOCKET.md)

**客户端 → 服务器：**
- `message:new` - 发送新消息
- `typing:start` - 开始输入
- `typing:stop` - 停止输入
- `channel:join` - 加入频道

**服务器 → 客户端：**
- `message:new` - 新消息广播
- `message:ack` - 消息确认
- `presence:update` - 在线状态更新

## 部署

### Docker 部署

```bash
# 构建镜像
docker-compose build

# 启动服务
docker-compose up -d

# 查看服务状态
docker-compose ps

# 停止服务
docker-compose down
```

### 生产环境注意事项

1. **安全性**
   - 更换所有默认密钥和密码
   - 启用 HTTPS/WSS
   - 配置防火墙和安全组
   - 定期更新依赖包

2. **性能**
   - 配置 Redis 持久化
   - MongoDB 索引优化
   - 启用 Nginx 缓存
   - 配置 CDN

3. **监控**
   - 配置日志收集（ELK/Loki）
   - 启用性能监控（Prometheus/Grafana）
   - 配置错误追踪（Sentry）
   - 设置告警规则

## 贡献指南

欢迎贡献代码！请阅读 [CONTRIBUTING.md](./docs/CONTRIBUTING.md) 了解详情。

### 开发流程

1. Fork 本仓库
2. 创建功能分支
3. 提交代码并通过 CI 检查
4. 创建 Pull Request
5. 等待代码审查

## 常见问题

### Q: 如何重置数据库？

```bash
# 停止服务
docker-compose down -v

# 重新启动（会创建新的数据库）
docker-compose up -d
```

### Q: WebSocket 连接失败？

检查：
1. CORS 配置是否正确
2. 防火墙是否开放端口
3. 负载均衡器是否支持 WebSocket
4. JWT Token 是否有效

### Q: 消息延迟高？

检查：
1. Redis 连接是否正常
2. MongoDB 索引是否优化
3. 服务器资源使用情况
4. 网络延迟

## 许可证

本项目采用 [MIT License](./LICENSE) 开源协议。

## 联系方式

- 项目主页: https://github.com/your-org/fmh-chat
- 问题反馈: https://github.com/your-org/fmh-chat/issues
- 文档: https://docs.fmh.chat

## 致谢

本项目设计参考了以下优秀开源项目：

- [Discord](https://discord.com) - 实时通信架构
- [Slack](https://slack.com) - 微服务设计
- [Rocket.Chat](https://rocket.chat) - 开源聊天方案
- [Socket.IO](https://socket.io) - WebSocket 库

---

Made with ❤️ by FMH Chat Team
