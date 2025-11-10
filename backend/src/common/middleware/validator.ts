/**
 * 请求验证中间件
 * 使用 express-validator 验证请求参数
 */

import { Request, Response, NextFunction } from 'express';
import {
  validationResult,
  type ValidationChain,
  type ValidationError,
  type FieldValidationError,
} from 'express-validator';
import { AppError, ErrorCode } from '@types';

const formatErrorMessage = (message: unknown): string => {
  if (typeof message === 'string') {
    return message;
  }
  if (typeof message === 'number' || typeof message === 'boolean') {
    return String(message);
  }
  if (message && typeof message === 'object') {
    try {
      return JSON.stringify(message);
    } catch {
      return 'Validation failed';
    }
  }
  return 'Validation failed';
};

const isFieldError = (error: ValidationError): error is FieldValidationError =>
  error.type === 'field';

/**
 * 验证结果处理中间件
 */
export function validate(validations: ValidationChain[]) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    // 运行所有验证规则
    await Promise.all(validations.map((validation) => validation.run(req)));

    // 检查验证结果
    const errors = validationResult(req);
    if (errors.isEmpty()) {
      return next();
    }

    // 构造错误详情
    const errorDetails = errors.array().map((error) => {
      const message = formatErrorMessage(error.msg);

      if (isFieldError(error)) {
        const value: unknown = error.value;
        return {
          field: error.path,
          message,
          value,
        };
      }

      return {
        field: undefined,
        message,
        value: undefined,
      };
    });

    next(new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errorDetails));
  };
}
