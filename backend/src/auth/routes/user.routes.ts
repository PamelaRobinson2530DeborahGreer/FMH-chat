/**
 * 用户路由
 */

import { Router } from 'express';
import { authenticate } from '../middlewares/authenticate';
import {
  getCurrentUser,
  updateCurrentUser,
  getUserById,
  getUserChannels,
  getUserStats,
  updateCurrentUserValidation,
  getUserByIdValidation,
  getUserStatsValidation,
} from '../controllers/user.controller';

const router = Router();

// 所有路由都需要认证
router.use(authenticate);

/**
 * @route   GET /api/users/me
 * @desc    获取当前用户信息
 * @access  Private
 */
router.get('/me', getCurrentUser);

/**
 * @route   PATCH /api/users/me
 * @desc    更新当前用户信息
 * @access  Private
 */
router.patch('/me', updateCurrentUserValidation, updateCurrentUser);

/**
 * @route   GET /api/users/me/channels
 * @desc    获取用户的频道列表
 * @access  Private
 */
router.get('/me/channels', getUserChannels);

/**
 * @route   GET /api/users/:userId
 * @desc    获取指定用户信息
 * @access  Private
 */
router.get('/:userId', getUserByIdValidation, getUserById);

/**
 * @route   GET /api/users/:userId/stats
 * @desc    获取用户活动统计
 * @access  Private
 */
router.get('/:userId/stats', getUserStatsValidation, getUserStats);

export default router;
