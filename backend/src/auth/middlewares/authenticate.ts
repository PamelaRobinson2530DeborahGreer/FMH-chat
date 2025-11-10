/**
 * 认证中间件
 * 验证 JWT Token 并注入用户信息到请求对象
 */

import { Request, Response, NextFunction } from 'express';
import authService from '@auth/services/auth.service';
import { IAuthRequest, AppError, ErrorCode } from '@types';
import logger from '@common/utils/logger';

/**
 * 认证中间件
 * 从 Authorization header 中提取 JWT Token 并验证
 */
export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // 1. 从 Authorization header 中提取 Token
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Authorization header is missing', 401);
    }

    // 2. 验证 Bearer Token 格式
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      throw new AppError(ErrorCode.UNAUTHORIZED, 'Invalid authorization header format', 401);
    }

    const token = parts[1];

    // 3. 验证 Token
    const payload = await authService.verifyAccessToken(token);

    // 4. 将用户信息注入到请求对象
    (req as IAuthRequest).user = payload;

    logger.debug('Request authenticated', {
      userId: payload.userId,
      method: req.method,
      url: req.url,
    });

    next();
  } catch (error) {
    if (error instanceof AppError) {
      next(error);
    } else {
      logger.error('Authentication middleware error', error);
      next(new AppError(ErrorCode.UNAUTHORIZED, 'Authentication failed', 401));
    }
  }
}

/**
 * 可选认证中间件
 * 如果有 Token 则验证，没有则跳过
 */
export async function optionalAuthenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;

    // 没有 Authorization header，直接跳过
    if (!authHeader) {
      return next();
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return next();
    }

    const token = parts[1];

    try {
      const payload = await authService.verifyAccessToken(token);
      (req as IAuthRequest).user = payload;

      logger.debug('Optional authentication succeeded', {
        userId: payload.userId,
      });
    } catch (error) {
      // 验证失败，但不阻止请求
      logger.debug('Optional authentication failed, continuing without auth');
    }

    next();
  } catch (error) {
    // 出错时继续，不阻止请求
    next();
  }
}
