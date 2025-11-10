/**
 * 用户控制器
 * 处理用户相关的 HTTP 请求
 */

import { Response, NextFunction } from 'express';
import { param, body, validationResult } from 'express-validator';
import { IAuthRequest, AppError, ErrorCode, UserStatus } from '../../types';
import User from '../../models/User';
import Channel from '../../models/Channel';
import logger from '../../common/utils/logger';
import { Types } from 'mongoose';

/**
 * 获取当前用户信息
 * GET /api/users/me
 */
export const getCurrentUser = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user!.userId;

    const user = await User.findById(userId).select('-passwordHash').lean();

    if (!user) {
      throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    }

    logger.info('User profile retrieved', { userId });

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 更新当前用户信息
 * PATCH /api/users/me
 */
export const updateCurrentUser = async (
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
    const { username, avatar, status } = req.body as {
      username?: string;
      avatar?: string;
      status?: UserStatus;
    };

    // 如果更新用户名，检查是否已存在
    if (username) {
      const existingUser = await User.findOne({ username, _id: { $ne: userId } });
      if (existingUser) {
        throw new AppError(ErrorCode.USERNAME_ALREADY_EXISTS, 'Username already exists', 409);
      }
    }

    // 构建更新对象
    const updateData: Record<string, unknown> = {};
    if (username) updateData.username = username;
    if (avatar) updateData.avatar = avatar;
    if (status) updateData.status = status;

    // 更新用户
    const user = await User.findByIdAndUpdate(userId, { $set: updateData }, { new: true })
      .select('-passwordHash')
      .lean();

    if (!user) {
      throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    }

    logger.info('User profile updated', { userId, updates: Object.keys(updateData) });

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 获取指定用户信息
 * GET /api/users/:userId
 */
export const getUserById = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const { userId } = req.params;

    const user = await User.findById(userId).select('-passwordHash').lean();

    if (!user) {
      throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    }

    logger.info('User profile viewed', { viewedUserId: userId, viewerId: req.user!.userId });

    res.status(200).json({
      success: true,
      data: { user },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 获取用户的频道列表
 * GET /api/users/me/channels
 */
export const getUserChannels = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user!.userId;

    // 查询用户所在的所有频道
    const channels = await Channel.find({ 'members.userId': userId })
      .populate('createdBy', 'username avatar')
      .sort({ updatedAt: -1 })
      .lean();

    // 为每个频道添加用户特定的信息（角色、未读数等）
    const channelsWithUserInfo = channels.map((channel) => {
      const member = channel.members.find((m) => m.userId.toString() === userId);
      return {
        ...channel,
        userRole: member?.role,
        unreadCount: member?.unreadCount || 0,
        lastReadMessageId: member?.lastReadMessageId,
      };
    });

    logger.info('User channels retrieved', { userId, count: channels.length });

    res.status(200).json({
      success: true,
      data: {
        channels: channelsWithUserInfo,
        total: channels.length,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 获取用户活动统计
 * GET /api/users/:userId/stats
 */
export const getUserStats = async (
  req: IAuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
    }

    const { userId } = req.params;

    // 验证用户存在
    const user = await User.findById(userId);
    if (!user) {
      throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    }

    // 获取用户所在频道数
    const channelCount = await Channel.countDocuments({ 'members.userId': userId });

    // 获取用户发送的消息总数
    const Message = (await import('../../models/Message')).default;
    const messageCount = await Message.countDocuments({
      userId: new Types.ObjectId(userId),
      deleted: false,
    });

    // 获取最近 7 天的消息数
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const recentMessageCount = await Message.countDocuments({
      userId: new Types.ObjectId(userId),
      deleted: false,
      timestamp: { $gte: sevenDaysAgo },
    });

    // 获取用户最活跃的频道
    const topChannels = await Message.aggregate([
      {
        $match: {
          userId: new Types.ObjectId(userId),
          deleted: false,
        },
      },
      {
        $group: {
          _id: '$channelId',
          count: { $sum: 1 },
        },
      },
      {
        $sort: { count: -1 },
      },
      {
        $limit: 5,
      },
      {
        $lookup: {
          from: 'channels',
          localField: '_id',
          foreignField: '_id',
          as: 'channel',
        },
      },
      {
        $project: {
          channelId: '$_id',
          channelName: { $arrayElemAt: ['$channel.name', 0] },
          messageCount: '$count',
        },
      },
    ]);

    logger.info('User stats retrieved', { userId });

    res.status(200).json({
      success: true,
      data: {
        userId,
        username: user.username,
        stats: {
          totalChannels: channelCount,
          totalMessages: messageCount,
          recentMessages: recentMessageCount,
          topChannels,
          accountAge: Math.floor((Date.now() - user.createdAt.getTime()) / (1000 * 60 * 60 * 24)),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

// ==================== 验证规则 ====================

export const updateCurrentUserValidation = [
  body('username')
    .optional()
    .isLength({ min: 3, max: 30 })
    .withMessage('Username must be 3-30 characters')
    .matches(/^[a-zA-Z0-9_-]+$/)
    .withMessage('Username can only contain letters, numbers, underscores, and hyphens'),
  body('avatar').optional().isURL().withMessage('Avatar must be a valid URL'),
  body('status')
    .optional()
    .isIn(['online', 'offline', 'away'])
    .withMessage('Status must be online, offline, or away'),
];

export const getUserByIdValidation = [param('userId').isMongoId().withMessage('Invalid user ID')];

export const getUserStatsValidation = [param('userId').isMongoId().withMessage('Invalid user ID')];
