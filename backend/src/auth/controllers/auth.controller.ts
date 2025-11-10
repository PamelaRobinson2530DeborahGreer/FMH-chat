/**
 * 认证控制器
 * 处理认证相关的 HTTP 请求
 */

import { Request, Response } from 'express';
import { body } from 'express-validator';
import authService from '@auth/services/auth.service';
import { IAuthRequest, IApiResponse } from '@types';
import logger from '@common/utils/logger';
import { asyncHandler } from '@common/middleware/error-handler';

/**
 * 注册验证规则
 */
export const registerValidation = [
  body('username')
    .trim()
    .isLength({ min: 3, max: 20 })
    .withMessage('Username must be between 3 and 20 characters')
    .matches(/^[a-zA-Z0-9_]+$/)
    .withMessage('Username can only contain letters, numbers, and underscores'),
  body('email')
    .trim()
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage(
      'Password must contain at least one uppercase letter, one lowercase letter, and one number'
    ),
];

/**
 * 登录验证规则
 */
export const loginValidation = [
  body('email')
    .trim()
    .isEmail()
    .normalizeEmail()
    .withMessage('Please provide a valid email address'),
  body('password').notEmpty().withMessage('Password is required'),
];

/**
 * 刷新 Token 验证规则
 */
export const refreshValidation = [
  body('refreshToken').notEmpty().withMessage('Refresh token is required'),
];

interface RegisterRequestBody {
  username: string;
  email: string;
  password: string;
}

interface LoginRequestBody {
  email: string;
  password: string;
}

interface RefreshRequestBody {
  refreshToken: string;
}

interface Web3LoginRequestBody {
  address: string;
  signature: string;
  message: string;
}

class AuthController {
  /**
   * 用户注册
   * POST /api/auth/register
   */
  register = asyncHandler(async (req: Request, res: Response) => {
    const { username, email, password } = req.body as RegisterRequestBody;

    const { user, tokens } = await authService.register({
      username,
      email,
      password,
    });

    const response: IApiResponse = {
      success: true,
      data: {
        user: {
          _id: user._id,
          username: user.username,
          email: user.email,
          avatar: user.avatar,
          status: user.status,
          createdAt: user.createdAt,
        },
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
    };

    logger.info('User registration successful', {
      userId: user._id.toString(),
      username: user.username,
    });

    res.status(201).json(response);
  });

  /**
   * 用户登录
   * POST /api/auth/login
   */
  login = asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body as LoginRequestBody;

    const { user, tokens } = await authService.login({
      email,
      password,
    });

    const response: IApiResponse = {
      success: true,
      data: {
        user: {
          _id: user._id,
          username: user.username,
          email: user.email,
          avatar: user.avatar,
          status: user.status,
          lastSeen: user.lastSeen,
        },
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
    };

    logger.info('User login successful', {
      userId: user._id.toString(),
      username: user.username,
    });

    res.status(200).json(response);
  });

  /**
   * 刷新 Token
   * POST /api/auth/refresh
   */
  refreshToken = asyncHandler(async (req: Request, res: Response) => {
    const { refreshToken } = req.body as RefreshRequestBody;

    const tokens = await authService.refreshToken(refreshToken);

    const response: IApiResponse = {
      success: true,
      data: {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
    };

    res.status(200).json(response);
  });

  /**
   * 用户登出
   * POST /api/auth/logout
   */
  logout = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;

    // 从 Authorization header 获取 Access Token
    const authHeader = req.headers.authorization;
    const accessToken = authHeader?.split(' ')[1];

    await authService.logout(userId, accessToken);

    const response: IApiResponse = {
      success: true,
      data: {
        message: 'Logged out successfully',
      },
    };

    logger.info('User logout successful', { userId });

    res.status(200).json(response);
  });

  /**
   * 获取当前用户信息
   * GET /api/auth/me
   */
  getCurrentUser = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;

    const user = await authService.getCurrentUser(userId);

    const response: IApiResponse = {
      success: true,
      data: {
        user: {
          _id: user._id,
          username: user.username,
          email: user.email,
          avatar: user.avatar,
          status: user.status,
          lastSeen: user.lastSeen,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          // Web3 字段
          walletAddress: user.walletAddress,
          ensName: user.ensName,
          nftAvatar: user.nftAvatar,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * Web3 登录（预留接口）
   * POST /api/auth/web3/login
   */
  loginWithWeb3 = asyncHandler(async (req: Request, res: Response) => {
    const { address, signature, message } = req.body as Web3LoginRequestBody;

    const { user, tokens } = await authService.loginWithWeb3(address, signature, message);

    const response: IApiResponse = {
      success: true,
      data: {
        user: {
          _id: user._id,
          username: user.username,
          walletAddress: user.walletAddress,
          ensName: user.ensName,
        },
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
      },
    };

    res.status(200).json(response);
  });
}

export default new AuthController();
