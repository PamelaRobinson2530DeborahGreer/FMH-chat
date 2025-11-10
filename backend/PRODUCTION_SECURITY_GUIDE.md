# 🔐 生产环境安全部署指南

**项目：** FMH Chat Backend
**更新日期：** 2025-01-15
**重要性：** 🔴 关键

---

## ⚠️ 关键警告

**请勿在以下任何位置提交真实密钥：**
- ❌ .env 文件
- ❌ docker-compose.yml
- ❌ 任何配置文件
- ❌ Git 仓库
- ❌ 文档或注释

**所有生产环境密钥必须通过以下方式管理：**
- ✅ Secret Manager（AWS Secrets Manager、Azure Key Vault、GCP Secret Manager）
- ✅ CI/CD 环境变量（GitHub Secrets、GitLab CI/CD Variables）
- ✅ Kubernetes Secrets
- ✅ Docker Swarm Secrets

---

## 🚀 快速部署清单

### 第一步：生成安全密钥

```bash
# 1. 生成 JWT 访问密钥（128 字节十六进制）
openssl rand -hex 64

# 2. 生成 JWT 刷新密钥（128 字节十六进制）
openssl rand -hex 64

# 3. 生成 Redis 密码（48 字节 base64）
openssl rand -base64 48

# 4. 保存到安全位置（密码管理器）
# ⚠️ 绝不要复制到仓库或发送到聊天工具
```

### 第二步：配置环境变量

**核心必需变量（必须配置）：**

```bash
# JWT 密钥（使用上面生成的值）
JWT_ACCESS_SECRET=<生成的64字节十六进制密钥>
JWT_REFRESH_SECRET=<生成的64字节十六进制密钥>

# 数据库连接
MONGODB_URI=mongodb://username:password@host:27017/fmh-chat?authSource=admin

# Redis 连接（带密码）
REDIS_URL=redis://:password@host:6379

# CORS 设置（你的真实域名）
CORS_ORIGIN=https://yourdomain.com,https://app.yourdomain.com

# 环境标识
NODE_ENV=production
```

### 第三步：验证配置

```bash
# 1. 检查环境变量是否正确加载
docker-compose config

# 2. 确认没有使用示例值
docker-compose config | grep -E "REPLACE_WITH|your-super-secret|change-this"
# 应该没有输出

# 3. 启动服务前进行空运行
docker-compose --dry-run up

# 4. 检查日志中没有密钥泄露
docker-compose logs | grep -E "JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|password"
# 应该没有输出（日志已过滤敏感信息）
```

---

## 🔧 不同部署方式的配置

### 方式 1：Docker Compose（推荐用于开发/小规模生产）

**步骤：**

```bash
# 1. 不要使用 .env 文件（不安全）
# 2. 通过环境变量传递
export JWT_ACCESS_SECRET="<你的密钥>"
export JWT_REFRESH_SECRET="<你的密钥>"
export REDIS_PASSWORD="<你的密码>"
export MONGODB_URI="mongodb://user:pass@host:27017/fmh-chat"
export CORS_ORIGIN="https://yourdomain.com"

# 3. 启动服务
docker-compose up -d

# 4. 验证
docker-compose exec backend printenv | grep JWT
# 应该显示你设置的值（非示例值）
```

**或者使用 env_file（相对安全）：**

```yaml
# docker-compose.override.yml（不提交到仓库）
services:
  backend:
    env_file:
      - .env.production  # 仅存在于生产服务器，不在仓库中
```

```bash
# .env.production（仅在服务器创建，不提交）
JWT_ACCESS_SECRET=<真实密钥>
JWT_REFRESH_SECRET=<真实密钥>
REDIS_PASSWORD=<真实密码>
# ...
```

### 方式 2：Kubernetes（推荐用于大规模生产）

**步骤：**

```bash
# 1. 创建 Kubernetes Secret
kubectl create secret generic fmh-chat-secrets \
  --from-literal=jwt-access-secret='<你的密钥>' \
  --from-literal=jwt-refresh-secret='<你的密钥>' \
  --from-literal=redis-password='<你的密码>' \
  --from-literal=mongodb-uri='mongodb://user:pass@host:27017/fmh-chat' \
  --namespace=fmh-chat

# 2. 在 Deployment 中引用
```

```yaml
# deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fmh-chat-backend
spec:
  template:
    spec:
      containers:
      - name: backend
        image: fmh-chat-backend:latest
        env:
        - name: JWT_ACCESS_SECRET
          valueFrom:
            secretKeyRef:
              name: fmh-chat-secrets
              key: jwt-access-secret
        - name: JWT_REFRESH_SECRET
          valueFrom:
            secretKeyRef:
              name: fmh-chat-secrets
              key: jwt-refresh-secret
        - name: REDIS_PASSWORD
          valueFrom:
            secretKeyRef:
              name: fmh-chat-secrets
              key: redis-password
        - name: MONGODB_URI
          valueFrom:
            secretKeyRef:
              name: fmh-chat-secrets
              key: mongodb-uri
        - name: CORS_ORIGIN
          value: "https://yourdomain.com,https://app.yourdomain.com"
        - name: NODE_ENV
          value: "production"
```

### 方式 3：AWS（使用 Secrets Manager + ECS）

**步骤：**

```bash
# 1. 创建 Secrets Manager 密钥
aws secretsmanager create-secret \
  --name fmh-chat/jwt-access-secret \
  --secret-string '<你的密钥>'

aws secretsmanager create-secret \
  --name fmh-chat/jwt-refresh-secret \
  --secret-string '<你的密钥>'

# 2. 在 ECS Task Definition 中引用
```

```json
{
  "containerDefinitions": [
    {
      "name": "fmh-chat-backend",
      "secrets": [
        {
          "name": "JWT_ACCESS_SECRET",
          "valueFrom": "arn:aws:secretsmanager:region:account:secret:fmh-chat/jwt-access-secret"
        },
        {
          "name": "JWT_REFRESH_SECRET",
          "valueFrom": "arn:aws:secretsmanager:region:account:secret:fmh-chat/jwt-refresh-secret"
        }
      ]
    }
  ]
}
```

### 方式 4：GitHub Actions（CI/CD 自动部署）

**步骤：**

```bash
# 1. 在 GitHub Repository Settings > Secrets 添加：
# - JWT_ACCESS_SECRET
# - JWT_REFRESH_SECRET
# - REDIS_PASSWORD
# - MONGODB_URI
# - DOCKER_USERNAME
# - DOCKER_PASSWORD
```

```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Deploy to production
        env:
          JWT_ACCESS_SECRET: ${{ secrets.JWT_ACCESS_SECRET }}
          JWT_REFRESH_SECRET: ${{ secrets.JWT_REFRESH_SECRET }}
          REDIS_PASSWORD: ${{ secrets.REDIS_PASSWORD }}
          MONGODB_URI: ${{ secrets.MONGODB_URI }}
        run: |
          # 使用 secrets 部署
          docker-compose -f docker-compose.prod.yml up -d
```

---

## 🛡️ 环境变量验证

### 启动时自动验证

当前代码已实现自动验证：

```typescript
// src/config/index.ts:174-195
// 生产环境启动时会检查：
// 1. 必需的环境变量是否存在
// 2. JWT 密钥长度是否至少 32 字符
// 3. 如果验证失败，应用会立即退出
```

**验证逻辑：**
```typescript
if (process.env.NODE_ENV === 'production') {
  const requiredVars = ['MONGODB_URI', 'REDIS_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

  for (const varName of requiredVars) {
    if (!process.env[varName]) {
      throw new Error(`Missing required environment variable: ${varName}`);
    }
  }

  if (process.env.JWT_ACCESS_SECRET.length < 32) {
    throw new Error('JWT_ACCESS_SECRET must be at least 32 characters in production');
  }

  if (process.env.JWT_REFRESH_SECRET.length < 32) {
    throw new Error('JWT_REFRESH_SECRET must be at least 32 characters in production');
  }
}
```

### 手动验证脚本

创建验证脚本检查配置：

```bash
#!/bin/bash
# scripts/validate-env.sh

echo "🔍 验证生产环境配置..."

# 检查必需变量
required_vars=(
  "JWT_ACCESS_SECRET"
  "JWT_REFRESH_SECRET"
  "MONGODB_URI"
  "REDIS_URL"
  "CORS_ORIGIN"
)

missing_vars=()
weak_secrets=()

for var in "${required_vars[@]}"; do
  if [ -z "${!var}" ]; then
    missing_vars+=("$var")
  fi
done

# 检查密钥强度
if [ ${#JWT_ACCESS_SECRET} -lt 64 ]; then
  weak_secrets+=("JWT_ACCESS_SECRET (当前: ${#JWT_ACCESS_SECRET} 字符, 需要: 64+)")
fi

if [ ${#JWT_REFRESH_SECRET} -lt 64 ]; then
  weak_secrets+=("JWT_REFRESH_SECRET (当前: ${#JWT_REFRESH_SECRET} 字符, 需要: 64+)")
fi

# 检查是否使用示例值
if [[ $JWT_ACCESS_SECRET == *"REPLACE"* ]] || [[ $JWT_ACCESS_SECRET == *"your-super-secret"* ]]; then
  echo "❌ JWT_ACCESS_SECRET 使用了示例值！"
  exit 1
fi

if [[ $JWT_REFRESH_SECRET == *"REPLACE"* ]] || [[ $JWT_REFRESH_SECRET == *"your-super-secret"* ]]; then
  echo "❌ JWT_REFRESH_SECRET 使用了示例值！"
  exit 1
fi

# 输出结果
if [ ${#missing_vars[@]} -gt 0 ]; then
  echo "❌ 缺少环境变量："
  printf '  - %s\n' "${missing_vars[@]}"
  exit 1
fi

if [ ${#weak_secrets[@]} -gt 0 ]; then
  echo "⚠️  密钥强度不足："
  printf '  - %s\n' "${weak_secrets[@]}"
  exit 1
fi

echo "✅ 所有环境变量配置正确！"
```

**使用方式：**
```bash
chmod +x scripts/validate-env.sh
./scripts/validate-env.sh
```

---

## 🔒 安全最佳实践

### 1. 密钥轮换策略

**推荐频率：**
- JWT 密钥：每 90 天轮换一次
- Redis 密码：每 90 天轮换一次
- 数据库密码：每 180 天轮换一次

**轮换步骤：**
```bash
# 1. 生成新密钥
NEW_JWT_SECRET=$(openssl rand -hex 64)

# 2. 使用 Secret Manager 更新
aws secretsmanager update-secret \
  --secret-id fmh-chat/jwt-access-secret \
  --secret-string "$NEW_JWT_SECRET"

# 3. 重启服务（零停机）
kubectl rollout restart deployment/fmh-chat-backend

# 4. 验证新密钥生效
kubectl logs deployment/fmh-chat-backend | grep "Server started"
```

### 2. 访问控制

**限制谁能访问密钥：**
- ✅ 只有必需的服务账户
- ✅ 只有授权的运维人员
- ✅ 使用 IAM 角色，不使用长期凭证
- ❌ 不要将密钥发送到 Slack/Email
- ❌ 不要在屏幕共享时显示密钥

### 3. 审计和监控

**启用审计日志：**
```bash
# AWS CloudTrail
aws cloudtrail create-trail \
  --name fmh-chat-secrets-audit \
  --s3-bucket-name my-audit-bucket

# Kubernetes Audit Policy
apiVersion: audit.k8s.io/v1
kind: Policy
rules:
- level: RequestResponse
  resources:
  - group: ""
    resources: ["secrets"]
```

**监控密钥访问：**
- 设置告警：密钥被访问超过正常频率
- 设置告警：密钥被新的 IP 地址访问
- 定期审查访问日志

### 4. 备份和恢复

**备份密钥：**
```bash
# 导出到加密文件（仅用于灾难恢复）
aws secretsmanager get-secret-value \
  --secret-id fmh-chat/jwt-access-secret \
  --query SecretString \
  --output text > secret-backup.txt

# 使用 GPG 加密
gpg --symmetric --cipher-algo AES256 secret-backup.txt

# 删除明文文件
shred -u secret-backup.txt

# 将加密文件存储到安全位置（保险箱、离线存储）
```

**恢复密钥：**
```bash
# 解密
gpg secret-backup.txt.gpg

# 导入到 Secret Manager
aws secretsmanager create-secret \
  --name fmh-chat/jwt-access-secret-restored \
  --secret-string file://secret-backup.txt

# 删除解密文件
shred -u secret-backup.txt
```

---

## 📋 部署前检查清单

部署到生产环境前，请确认所有项目：

### 环境变量
- [ ] 所有必需变量已配置
- [ ] JWT 密钥长度 ≥ 64 字符（128 字节十六进制）
- [ ] 没有使用示例值（REPLACE_WITH、your-super-secret）
- [ ] CORS_ORIGIN 设置为真实域名
- [ ] NODE_ENV=production

### 数据库
- [ ] MongoDB 启用认证
- [ ] MongoDB 连接字符串包含用户名密码
- [ ] Redis 设置密码
- [ ] 数据库允许的 IP 地址白名单已配置

### Docker/Kubernetes
- [ ] 不在镜像中包含 .env 文件
- [ ] Secret 通过环境变量注入
- [ ] 容器以非 root 用户运行
- [ ] 资源限制已配置
- [ ] 健康检查已配置

### 安全
- [ ] TLS/HTTPS 已启用
- [ ] 防火墙规则已配置
- [ ] 速率限制已启用
- [ ] 日志不包含敏感信息
- [ ] 错误消息不泄露内部信息

### 监控
- [ ] 应用健康检查端点可访问
- [ ] 日志聚合已配置
- [ ] 指标收集已配置
- [ ] 告警规则已设置

---

## 🆘 应急响应

### 如果密钥泄露

**立即执行（5 分钟内）：**
```bash
# 1. 轮换所有密钥
NEW_JWT_ACCESS=$(openssl rand -hex 64)
NEW_JWT_REFRESH=$(openssl rand -hex 64)

# 2. 更新 Secret Manager
aws secretsmanager update-secret --secret-id ... --secret-string "$NEW_JWT_ACCESS"
aws secretsmanager update-secret --secret-id ... --secret-string "$NEW_JWT_REFRESH"

# 3. 重启所有服务（强制所有用户重新登录）
kubectl rollout restart deployment/fmh-chat-backend

# 4. 清除 Redis 缓存（删除所有旧 token）
kubectl exec -it redis-pod -- redis-cli FLUSHDB
```

**后续行动（1 小时内）：**
- 审查访问日志，确定泄露范围
- 通知受影响用户重置密码
- 撤销可疑的 token 和 session
- 向管理层报告事件

**事后分析（24 小时内）：**
- 记录事件时间线
- 分析根本原因
- 更新安全策略
- 培训团队成员

---

## 📚 相关文档

- [Docker Compose 配置](docker-compose.yml)
- [环境变量示例](.env.example)
- [Docker 环境变量示例](.env.docker.example)
- [人工审核清单](MANUAL_REVIEW_CHECKLIST.md)
- [GitHub Actions CI/CD](.github/workflows/ci.yml)

---

## 💡 常见问题

**Q: 我可以在开发环境使用简单的密钥吗？**
A: 可以，但建议使用 `NODE_ENV=development` 明确标识。生产环境会强制验证密钥强度。

**Q: 密钥需要多长？**
A: JWT 密钥建议至少 128 字节（64 字节十六进制），Redis 密码至少 32 字节。

**Q: 如何在团队中共享密钥？**
A: 使用企业级密码管理器（1Password、LastPass、Bitwarden），不要通过邮件或聊天工具发送。

**Q: CI/CD 如何访问密钥？**
A: 使用平台的 Secrets 功能（GitHub Secrets、GitLab CI/CD Variables），不要在代码仓库中存储。

**Q: 如何测试密钥是否正确？**
A: 启动应用后，尝试登录并检查日志中是否有 JWT 相关错误。

---

**最后更新：** 2025-01-15
**审核周期：** 每 90 天
**下次审核：** 2025-04-15
