/**
 * 消息路由
 */

import { Router } from 'express';
import { authenticate } from '../../auth/middlewares/authenticate';
import {
  searchMessages,
  batchMarkAsRead,
  exportMessages,
  getMessageStats,
  searchMessagesValidation,
  batchMarkAsReadValidation,
  exportMessagesValidation,
  getMessageStatsValidation,
} from '../controllers/message.controller';

const router = Router();

// 所有路由都需要认证
router.use(authenticate);

/**
 * @route   GET /api/messages/search
 * @desc    搜索消息
 * @access  Private
 */
router.get('/search', searchMessagesValidation, searchMessages);

/**
 * @route   POST /api/messages/read/batch
 * @desc    批量标记消息为已读
 * @access  Private
 */
router.post('/read/batch', batchMarkAsReadValidation, batchMarkAsRead);

/**
 * @route   GET /api/messages/export/:channelId
 * @desc    导出消息历史
 * @access  Private
 */
router.get('/export/:channelId', exportMessagesValidation, exportMessages);

/**
 * @route   GET /api/messages/stats/:channelId
 * @desc    获取频道消息统计
 * @access  Private
 */
router.get('/stats/:channelId', getMessageStatsValidation, getMessageStats);

export default router;
