#!/bin/bash

# FMH Chat - 安全密钥生成脚本
# 用途：为生产环境生成高强度随机密钥
# 使用：./scripts/generate-secrets.sh > .env.production

set -e

echo "# ====================================================================="
echo "# FMH Chat Backend - 生产环境配置"
echo "# 生成时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "# ====================================================================="
echo ""
echo "# ⚠️  警告：这些是真实的密钥！"
echo "# - 请勿提交到 Git 仓库"
echo "# - 请勿通过聊天工具分享"
echo "# - 请使用 Secret Manager 存储"
echo "# - 定期轮换（建议 90 天）"
echo ""

echo "# ===== 应用配置 ====="
echo "NODE_ENV=production"
echo "PORT=3000"
echo "HOST=0.0.0.0"
echo ""

echo "# ===== JWT 密钥（128 字节十六进制）====="
echo "# 生成命令：openssl rand -hex 64"
JWT_ACCESS_SECRET=$(openssl rand -hex 64)
JWT_REFRESH_SECRET=$(openssl rand -hex 64)
echo "JWT_ACCESS_SECRET=$JWT_ACCESS_SECRET"
echo "JWT_REFRESH_SECRET=$JWT_REFRESH_SECRET"
echo "JWT_ACCESS_EXPIRY=15m"
echo "JWT_REFRESH_EXPIRY=7d"
echo ""

echo "# ===== Redis 密码（48 字节 base64）====="
echo "# 生成命令：openssl rand -base64 48"
REDIS_PASSWORD=$(openssl rand -base64 48)
echo "REDIS_PASSWORD=$REDIS_PASSWORD"
echo ""

echo "# ===== 数据库连接 ====="
echo "# ⚠️  请手动填写真实的数据库连接信息"
echo "MONGODB_URI=mongodb://username:password@host:27017/fmh-chat?authSource=admin"
echo "REDIS_URL=redis://:${REDIS_PASSWORD}@host:6379"
echo ""

echo "# ===== CORS 配置 ====="
echo "# ⚠️  请手动填写真实的前端域名（逗号分隔）"
echo "CORS_ORIGIN=https://yourdomain.com,https://app.yourdomain.com"
echo ""

echo "# ===== 日志配置 ====="
echo "LOG_LEVEL=info"
echo ""

echo "# ====================================================================="
echo "# 密钥信息（用于记录）"
echo "# ====================================================================="
echo "# JWT Access Secret 长度: ${#JWT_ACCESS_SECRET} 字符"
echo "# JWT Refresh Secret 长度: ${#JWT_REFRESH_SECRET} 字符"
echo "# Redis Password 长度: ${#REDIS_PASSWORD} 字符"
echo ""
echo "# ====================================================================="
echo "# 下一步操作："
echo "# 1. 将输出保存到安全位置（不要保存到仓库）"
echo "#    示例：./scripts/generate-secrets.sh > /secure/location/.env.production"
echo "# 2. 手动填写 MONGODB_URI、REDIS_URL、CORS_ORIGIN"
echo "# 3. 将密钥上传到 Secret Manager"
echo "#    AWS: aws secretsmanager create-secret --name ..."
echo "#    K8s: kubectl create secret generic ..."
echo "# 4. 配置应用使用这些密钥"
echo "# 5. 验证：./scripts/validate-env.sh"
echo "# ====================================================================="
