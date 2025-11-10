/**
 * 错误处理中间件
 * 统一处理应用错误并返回标准格式
 */

import { Request, Response, NextFunction } from 'express';
import { AppError, ErrorCode, IApiResponse } from '@types';
import logger from '@common/utils/logger';
import { config } from '@config/index';

type NamedError = Error & { name: string };
type MongoDuplicateError = Error & { code?: number; keyValue?: Record<string, unknown> };

const isNamedError = (error: unknown, name: string): error is NamedError =>
  error instanceof Error && error.name === name;

const isMongoDuplicateKeyError = (error: unknown): error is MongoDuplicateError =>
  typeof (error as MongoDuplicateError)?.code === 'number' &&
  (error as MongoDuplicateError).code === 11000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * 全局错误处理中间件
 */
export function errorHandler(
  error: Error | AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // 默认错误
  let statusCode = 500;
  let errorCode = ErrorCode.INTERNAL_ERROR;
  let message = 'Internal server error';
  let details: unknown;

  // 处理自定义 AppError
  if (error instanceof AppError) {
    statusCode = error.statusCode;
    errorCode = error.code;
    message = error.message;
    details = error.details;
  }
  // 处理 Mongoose 验证错误
  else if (isNamedError(error, 'ValidationError')) {
    statusCode = 400;
    errorCode = ErrorCode.VALIDATION_ERROR;
    message = 'Validation failed';
    details = error.message;
  }
  // 处理 Mongoose CastError（无效的 ObjectId）
  else if (isNamedError(error, 'CastError')) {
    statusCode = 400;
    errorCode = ErrorCode.INVALID_INPUT;
    message = 'Invalid ID format';
  }
  // 处理 MongoDB 重复键错误
  else if (isMongoDuplicateKeyError(error)) {
    statusCode = 400;
    errorCode = ErrorCode.VALIDATION_ERROR;
    message = 'Duplicate field value';
    details = error.keyValue;
  }
  // 处理 JWT 错误
  else if (isNamedError(error, 'JsonWebTokenError')) {
    statusCode = 401;
    errorCode = ErrorCode.INVALID_TOKEN;
    message = 'Invalid token';
  } else if (isNamedError(error, 'TokenExpiredError')) {
    statusCode = 401;
    errorCode = ErrorCode.TOKEN_EXPIRED;
    message = 'Token expired';
  }

  // 记录错误日志
  logger.error('Error handled', error, {
    statusCode,
    errorCode,
    method: req.method,
    url: req.url,
    ip: req.ip,
  });

  // 构造响应
  const errorPayload: NonNullable<IApiResponse['error']> = {
    code: errorCode,
    message,
  };

  if (details !== undefined) {
    errorPayload.details = details;
  }

  const response: IApiResponse = {
    success: false,
    error: errorPayload,
  };

  // 开发环境返回错误堆栈
  if (config.server.isDevelopment && error.stack && response.error) {
    const existingDetails = isRecord(response.error.details) ? response.error.details : {};
    response.error = {
      ...response.error,
      details: {
        ...existingDetails,
        stack: error.stack,
      },
    };
  }

  res.status(statusCode).json(response);
}

/**
 * 404 处理中间件
 */
export function notFoundHandler(req: Request, res: Response): void {
  const response: IApiResponse = {
    success: false,
    error: {
      code: ErrorCode.RESOURCE_NOT_FOUND,
      message: `Route ${req.method} ${req.url} not found`,
    },
  };

  logger.warn('Route not found', {
    method: req.method,
    url: req.url,
    ip: req.ip,
  });

  res.status(404).json(response);
}

/**
 * 异步路由处理器包装器
 * 自动捕获异步函数中的错误
 */
type MaybePromiseHandler = (
  req: Request,
  res: Response,
  next: NextFunction
) => void | Promise<void>;

export function asyncHandler(fn: MaybePromiseHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
