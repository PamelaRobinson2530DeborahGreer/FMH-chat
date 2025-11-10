/**
 * 消息控制器
 * 处理消息相关的 HTTP 请求
 */

import { Response, NextFunction } from 'express';
import { param, query, body, validationResult } from 'express-validator';
import { IAuthRequest, AppError, ErrorCode } from '../../types';
import Message from '../../models/Message';
import Channel from '../../models/Channel';
import { unreadCacheService } from '../services/unread-cache.service';
import logger from '../../common/utils/logger';
import { Types } from 'mongoose';

type ExportedMessage = {
  timestamp: Date | string;
  content: string;
  type: string;
  userId?: { username?: string } | Types.ObjectId | string;
};

type MessagesByUserAgg = {
  userId: Types.ObjectId;
  username?: string;
  count: number;
};

type MessagesByDateAgg = {
  _id: string;
  count: number;
};

const isPopulatedUserRef = (value: ExportedMessage['userId']): value is { username?: string } =>
  typeof value === 'object' && value !== null && 'username' in value;

const getExportedUsername = (user: ExportedMessage['userId']): string =>
  isPopulatedUserRef(user) ? (user.username ?? 'Unknown') : 'Unknown';

/**
 * 搜索消息
 * GET /api/messages/search
 */
export const searchMessages = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const userId = req.user!.userId;
    const {
      channelId,
      keyword,
      limit = 20,
      before,
    } = req.query as {
      channelId?: string;
      keyword: string;
      limit?: string;
      before?: string;
    };

    const limitNum = Math.min(parseInt(limit.toString(), 10), 100); // 最多 100 条

    // 如果指定频道，验证用户是否是成员
    if (channelId) {
      const channel = await Channel.findById(channelId);
      if (!channel) {
        throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Channel not found', 404);
      }

      if (!channel.isMember(new Types.ObjectId(userId))) {
        throw new AppError(
          ErrorCode.INSUFFICIENT_PERMISSIONS,
          'You are not a member of this channel',
          403
        );
      }
    }

    // 构建搜索查询
    const searchQuery: Record<string, unknown> = {
      deleted: false,
      content: { $regex: keyword, $options: 'i' }, // 不区分大小写
    };

    // 如果指定频道，只搜索该频道
    if (channelId) {
      searchQuery.channelId = channelId;
    } else {
      // 否则搜索用户所有频道
      const userChannels = await Channel.find({ 'members.userId': userId }).select('_id').lean();
      const channelIds = userChannels.map((c) => c._id);
      searchQuery.channelId = { $in: channelIds };
    }

    // 如果有 before 参数，查询该消息之前的
    if (before) {
      const beforeMessage = await Message.findById(before);
      if (beforeMessage) {
        searchQuery.timestamp = { $lt: beforeMessage.timestamp };
      }
    }

    // 执行搜索
    const messages = await Message.find(searchQuery)
      .sort({ timestamp: -1 })
      .limit(limitNum)
      .populate('userId', 'username')
      .lean();

    logger.info('Messages searched', {
      userId,
      channelId,
      keyword,
      resultCount: messages.length,
    });

    res.status(200).json({
      success: true,
      data: {
        messages,
        hasMore: messages.length === limitNum,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 批量标记消息为已读
 * POST /api/messages/read/batch
 */
export const batchMarkAsRead = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const userId = req.user!.userId;
    const { channels } = req.body as { channels: Array<{ channelId: string; messageId: string }> };

    // 验证并批量更新
    const results = await Promise.all(
      channels.map(async ({ channelId, messageId }) => {
        try {
          // 验证频道成员权限
          const channel = await Channel.findById(channelId);
          if (!channel || !channel.isMember(new Types.ObjectId(userId))) {
            return {
              channelId,
              success: false,
              error: 'Not a member or channel not found',
            };
          }

          // 更新 lastReadMessageId
          await Channel.updateOne(
            { _id: channelId, 'members.userId': userId },
            { $set: { 'members.$.lastReadMessageId': new Types.ObjectId(messageId) } }
          );

          // 重置未读计数
          await unreadCacheService.resetUnreadCount(channelId, userId);

          return {
            channelId,
            success: true,
          };
        } catch (error) {
          logger.error('Failed to mark as read', error, { channelId, userId });
          return {
            channelId,
            success: false,
            error: 'Internal error',
          };
        }
      })
    );

    const successCount = results.filter((r) => r.success).length;

    logger.info('Batch mark as read completed', {
      userId,
      total: channels.length,
      success: successCount,
    });

    res.status(200).json({
      success: true,
      data: {
        results,
        summary: {
          total: channels.length,
          success: successCount,
          failed: channels.length - successCount,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 导出消息历史
 * GET /api/messages/export/:channelId
 */
export const exportMessages = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const userId = req.user!.userId;
    const { channelId } = req.params;
    const {
      format = 'json',
      startDate,
      endDate,
    } = req.query as {
      format?: 'json' | 'csv';
      startDate?: string;
      endDate?: string;
    };

    // 验证频道成员权限
    const channel = await Channel.findById(channelId);
    if (!channel) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Channel not found', 404);
    }

    if (!channel.isMember(new Types.ObjectId(userId))) {
      throw new AppError(
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'You are not a member of this channel',
        403
      );
    }

    // 构建查询条件
    const query: Record<string, unknown> = {
      channelId,
      deleted: false,
    };

    // 日期范围过滤
    const timestampQuery: Record<string, Date> = {};
    if (startDate) {
      timestampQuery.$gte = new Date(startDate);
    }
    if (endDate) {
      timestampQuery.$lte = new Date(endDate);
    }
    if (startDate || endDate) {
      query.timestamp = timestampQuery;
    }

    // 查询消息（最多 10000 条）
    const messages: ExportedMessage[] = await Message.find(query)
      .sort({ timestamp: 1 })
      .limit(10000)
      .populate('userId', 'username')
      .lean<ExportedMessage>();

    logger.info('Messages exported', {
      userId,
      channelId,
      format,
      count: messages.length,
    });

    if (format === 'csv') {
      // CSV 格式
      const csvHeader = 'Timestamp,Username,Content,Type\n';
      const csvRows = messages
        .map((m) => {
          const timestamp = new Date(m.timestamp).toISOString();
          const username = getExportedUsername(m.userId);
          const content = `"${m.content.replace(/"/g, '""')}"`;
          const type = m.type;
          return `${timestamp},${username},${content},${type}`;
        })
        .join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="messages_${channelId}_${Date.now()}.csv"`
      );
      res.status(200).send(csvHeader + csvRows);
    } else {
      // JSON 格式
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="messages_${channelId}_${Date.now()}.json"`
      );
      res.status(200).json({
        success: true,
        data: {
          channel: {
            id: channel._id,
            name: channel.name,
          },
          exportedAt: new Date().toISOString(),
          messageCount: messages.length,
          messages,
        },
      });
    }
  } catch (error) {
    next(error);
  }
};

/**
 * 获取频道消息统计
 * GET /api/messages/stats/:channelId
 */
export const getMessageStats = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const userId = req.user!.userId;
    const { channelId } = req.params;
    const { days = 7 } = req.query as { days?: string };

    // 验证频道成员权限
    const channel = await Channel.findById(channelId);
    if (!channel) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Channel not found', 404);
    }

    if (!channel.isMember(new Types.ObjectId(userId))) {
      throw new AppError(
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'You are not a member of this channel',
        403
      );
    }

    const daysNum = parseInt(days.toString(), 10);
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - daysNum);

    // 总消息数
    const totalMessages = await Message.countDocuments({
      channelId,
      deleted: false,
    });

    // 最近 N 天的消息数
    const recentMessages = await Message.countDocuments({
      channelId,
      deleted: false,
      timestamp: { $gte: startDate },
    });

    // 按用户统计
    const messagesByUser = await Message.aggregate<MessagesByUserAgg>([
      {
        $match: {
          channelId: new Types.ObjectId(channelId),
          deleted: false,
          timestamp: { $gte: startDate },
        },
      },
      {
        $group: {
          _id: '$userId',
          count: { $sum: 1 },
        },
      },
      {
        $sort: { count: -1 },
      },
      {
        $limit: 10,
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
        },
      },
      {
        $project: {
          userId: '$_id',
          username: { $arrayElemAt: ['$user.username', 0] },
          count: 1,
        },
      },
    ]);

    // 按日期统计
    const messagesByDate = await Message.aggregate<MessagesByDateAgg>([
      {
        $match: {
          channelId: new Types.ObjectId(channelId),
          deleted: false,
          timestamp: { $gte: startDate },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$timestamp' },
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { _id: 1 },
      },
    ]);

    logger.info('Message stats retrieved', {
      userId,
      channelId,
      days: daysNum,
    });

    res.status(200).json({
      success: true,
      data: {
        total: totalMessages,
        recent: recentMessages,
        period: {
          days: daysNum,
          startDate: startDate.toISOString(),
          endDate: new Date().toISOString(),
        },
        byUser: messagesByUser,
        byDate: messagesByDate.map((d) => ({
          date: d._id,
          count: d.count,
        })),
      },
    });
  } catch (error) {
    next(error);
  }
};

// ==================== 验证规则 ====================

export const searchMessagesValidation = [
  query('keyword')
    .notEmpty()
    .withMessage('Keyword is required')
    .isLength({ min: 1, max: 100 })
    .withMessage('Keyword must be 1-100 characters'),
  query('channelId').optional().isMongoId().withMessage('Invalid channel ID'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit must be 1-100'),
  query('before').optional().isMongoId().withMessage('Invalid message ID'),
];

export const batchMarkAsReadValidation = [
  body('channels')
    .isArray({ min: 1, max: 50 })
    .withMessage('Channels must be an array (1-50 items)'),
  body('channels.*.channelId').isMongoId().withMessage('Invalid channel ID'),
  body('channels.*.messageId').isMongoId().withMessage('Invalid message ID'),
];

export const exportMessagesValidation = [
  param('channelId').isMongoId().withMessage('Invalid channel ID'),
  query('format').optional().isIn(['json', 'csv']).withMessage('Format must be json or csv'),
  query('startDate').optional().isISO8601().withMessage('Invalid start date'),
  query('endDate').optional().isISO8601().withMessage('Invalid end date'),
];

export const getMessageStatsValidation = [
  param('channelId').isMongoId().withMessage('Invalid channel ID'),
  query('days').optional().isInt({ min: 1, max: 365 }).withMessage('Days must be 1-365'),
];
