/**
 * 认证路由
 * 定义认证相关的 API 端点
 */

import { Router } from 'express';
import authController, {
  registerValidation,
  loginValidation,
  refreshValidation,
} from '@auth/controllers/auth.controller';
import { authenticate } from '@auth/middlewares/authenticate';
import { validate } from '@common/middleware/validator';
import { loginRateLimiter } from '@common/middleware/rate-limiter';

const router = Router();

/**
 * @route   POST /api/auth/register
 * @desc    用户注册
 * @access  Public
 */
router.post('/register', validate(registerValidation), authController.register);

/**
 * @route   POST /api/auth/login
 * @desc    用户登录
 * @access  Public
 */
router.post('/login', loginRateLimiter, validate(loginValidation), authController.login);

/**
 * @route   POST /api/auth/refresh
 * @desc    刷新 Access Token
 * @access  Public
 */
router.post('/refresh', validate(refreshValidation), authController.refreshToken);

/**
 * @route   POST /api/auth/logout
 * @desc    用户登出
 * @access  Private
 */
router.post('/logout', authenticate, authController.logout);

/**
 * @route   GET /api/auth/me
 * @desc    获取当前用户信息
 * @access  Private
 */
router.get('/me', authenticate, authController.getCurrentUser);

/**
 * @route   POST /api/auth/web3/login
 * @desc    Web3 钱包登录（预留）
 * @access  Public
 */
router.post('/web3/login', authController.loginWithWeb3);

export default router;
