#!/bin/bash

# FMH Chat - 环境变量验证脚本
# 用途：验证生产环境配置是否安全
# 使用：./scripts/validate-env.sh

set -e

echo "🔍 验证生产环境配置..."
echo ""

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 检查结果
errors=0
warnings=0

# ===== 检查必需变量 =====
echo "📋 检查必需的环境变量..."

required_vars=(
  "NODE_ENV"
  "JWT_ACCESS_SECRET"
  "JWT_REFRESH_SECRET"
  "MONGODB_URI"
  "REDIS_URL"
  "CORS_ORIGIN"
)

for var in "${required_vars[@]}"; do
  if [ -z "${!var}" ]; then
    echo -e "${RED}❌ 缺少环境变量: $var${NC}"
    errors=$((errors + 1))
  else
    echo -e "${GREEN}✓${NC} $var 已配置"
  fi
done

echo ""

# ===== 检查密钥强度 =====
echo "🔐 检查密钥强度..."

if [ -n "$JWT_ACCESS_SECRET" ]; then
  if [ ${#JWT_ACCESS_SECRET} -lt 64 ]; then
    echo -e "${RED}❌ JWT_ACCESS_SECRET 长度不足: ${#JWT_ACCESS_SECRET} 字符 (需要: 64+)${NC}"
    errors=$((errors + 1))
  elif [ ${#JWT_ACCESS_SECRET} -lt 128 ]; then
    echo -e "${YELLOW}⚠️  JWT_ACCESS_SECRET 长度建议增加: ${#JWT_ACCESS_SECRET} 字符 (推荐: 128)${NC}"
    warnings=$((warnings + 1))
  else
    echo -e "${GREEN}✓${NC} JWT_ACCESS_SECRET 长度充足: ${#JWT_ACCESS_SECRET} 字符"
  fi
fi

if [ -n "$JWT_REFRESH_SECRET" ]; then
  if [ ${#JWT_REFRESH_SECRET} -lt 64 ]; then
    echo -e "${RED}❌ JWT_REFRESH_SECRET 长度不足: ${#JWT_REFRESH_SECRET} 字符 (需要: 64+)${NC}"
    errors=$((errors + 1))
  elif [ ${#JWT_REFRESH_SECRET} -lt 128 ]; then
    echo -e "${YELLOW}⚠️  JWT_REFRESH_SECRET 长度建议增加: ${#JWT_REFRESH_SECRET} 字符 (推荐: 128)${NC}"
    warnings=$((warnings + 1))
  else
    echo -e "${GREEN}✓${NC} JWT_REFRESH_SECRET 长度充足: ${#JWT_REFRESH_SECRET} 字符"
  fi
fi

echo ""

# ===== 检查是否使用示例值 =====
echo "🚫 检查示例值..."

insecure_patterns=(
  "REPLACE_WITH"
  "your-super-secret"
  "change-this"
  "change-in-production"
  "USE_openssl"
  "test-jwt"
  "example"
)

found_insecure=false

for var in "JWT_ACCESS_SECRET" "JWT_REFRESH_SECRET" "REDIS_PASSWORD"; do
  if [ -n "${!var}" ]; then
    for pattern in "${insecure_patterns[@]}"; do
      if [[ "${!var}" == *"$pattern"* ]]; then
        echo -e "${RED}❌ $var 包含不安全的示例值: $pattern${NC}"
        errors=$((errors + 1))
        found_insecure=true
        break
      fi
    done

    if [ "$found_insecure" = false ]; then
      echo -e "${GREEN}✓${NC} $var 未使用示例值"
    fi
    found_insecure=false
  fi
done

echo ""

# ===== 检查 NODE_ENV =====
echo "🌍 检查环境标识..."

if [ "$NODE_ENV" != "production" ]; then
  echo -e "${YELLOW}⚠️  NODE_ENV 不是 production (当前: $NODE_ENV)${NC}"
  warnings=$((warnings + 1))
else
  echo -e "${GREEN}✓${NC} NODE_ENV=production"
fi

echo ""

# ===== 检查 CORS 配置 =====
echo "🔗 检查 CORS 配置..."

if [ -n "$CORS_ORIGIN" ]; then
  if [[ "$CORS_ORIGIN" == *"localhost"* ]]; then
    echo -e "${YELLOW}⚠️  CORS_ORIGIN 包含 localhost (生产环境不应该有)${NC}"
    warnings=$((warnings + 1))
  else
    echo -e "${GREEN}✓${NC} CORS_ORIGIN 已配置: $CORS_ORIGIN"
  fi

  if [[ "$CORS_ORIGIN" != "https://"* ]]; then
    echo -e "${YELLOW}⚠️  CORS_ORIGIN 应该使用 HTTPS${NC}"
    warnings=$((warnings + 1))
  fi
fi

echo ""

# ===== 检查数据库连接 =====
echo "🗄️  检查数据库配置..."

if [ -n "$MONGODB_URI" ]; then
  if [[ "$MONGODB_URI" == *"localhost"* ]]; then
    echo -e "${YELLOW}⚠️  MONGODB_URI 包含 localhost (可能不是生产配置)${NC}"
    warnings=$((warnings + 1))
  fi

  if [[ "$MONGODB_URI" == *"@"* ]]; then
    echo -e "${GREEN}✓${NC} MongoDB 连接包含认证信息"
  else
    echo -e "${RED}❌ MongoDB 连接缺少认证信息${NC}"
    errors=$((errors + 1))
  fi
fi

if [ -n "$REDIS_URL" ]; then
  if [[ "$REDIS_URL" == *"localhost"* ]]; then
    echo -e "${YELLOW}⚠️  REDIS_URL 包含 localhost (可能不是生产配置)${NC}"
    warnings=$((warnings + 1))
  fi

  if [[ "$REDIS_URL" == *":"*"@"* ]]; then
    echo -e "${GREEN}✓${NC} Redis 连接包含密码"
  else
    echo -e "${YELLOW}⚠️  Redis 连接可能缺少密码${NC}"
    warnings=$((warnings + 1))
  fi
fi

echo ""

# ===== 最终结果 =====
echo "========================================"
if [ $errors -eq 0 ] && [ $warnings -eq 0 ]; then
  echo -e "${GREEN}✅ 所有检查通过！配置安全。${NC}"
  exit 0
elif [ $errors -eq 0 ]; then
  echo -e "${YELLOW}⚠️  发现 $warnings 个警告${NC}"
  echo "建议修复后再部署到生产环境"
  exit 0
else
  echo -e "${RED}❌ 发现 $errors 个错误和 $warnings 个警告${NC}"
  echo "必须修复所有错误后才能部署！"
  exit 1
fi
