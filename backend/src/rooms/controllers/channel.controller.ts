/**
 * 频道控制器
 * 处理频道相关的 HTTP 请求
 */

import { Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { Types } from 'mongoose';
import channelService from '@rooms/services/channel.service';
import messageService from '@rooms/services/message.service';
import { IAuthRequest, IApiResponse, ChannelType, ChannelRole, UserStatus } from '@types';
import logger from '@common/utils/logger';
import { asyncHandler } from '@common/middleware/error-handler';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const getStringField = (
  record: Record<string, unknown> | undefined,
  key: string
): string | undefined => {
  if (!record) {
    return undefined;
  }
  const value = record[key];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

const isUserStatusValue = (value: unknown): value is UserStatus =>
  typeof value === 'string' && Object.values(UserStatus).includes(value as UserStatus);

const isChannelRoleValue = (value: unknown): value is ChannelRole =>
  typeof value === 'string' && Object.values(ChannelRole).includes(value as ChannelRole);

const resolveMemberId = (value: unknown): string => {
  if (!value) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Types.ObjectId) {
    return value.toString();
  }
  if (isRecord(value)) {
    if (value._id) {
      return resolveMemberId(value._id);
    }
    if (value.id) {
      return resolveMemberId(value.id);
    }
  }
  return '';
};

interface ApiMember {
  id: string;
  username: string;
  avatar: string;
  role: ChannelRole;
  joinedAt?: Date;
  status?: UserStatus;
}

const formatMember = (memberData: unknown): ApiMember => {
  if (!isRecord(memberData)) {
    return {
      id: '',
      username: '',
      avatar: '',
      role: ChannelRole.MEMBER,
    };
  }

  const populatedUser = isRecord(memberData.userId) ? memberData.userId : undefined;
  const fallbackUser = populatedUser || (isRecord(memberData.user) ? memberData.user : undefined);

  const username =
    getStringField(fallbackUser, 'username') ?? getStringField(memberData, 'username') ?? '';
  const avatar =
    getStringField(fallbackUser, 'avatar') ?? getStringField(memberData, 'avatar') ?? '';

  const statusCandidate = (fallbackUser && fallbackUser.status) ?? memberData.status;
  const status = isUserStatusValue(statusCandidate) ? statusCandidate : undefined;

  const joinedAtRaw = memberData.joinedAt;
  const joinedAt =
    joinedAtRaw instanceof Date
      ? joinedAtRaw
      : typeof joinedAtRaw === 'string'
        ? new Date(joinedAtRaw)
        : undefined;

  const role = isChannelRoleValue(memberData.role) ? memberData.role : ChannelRole.MEMBER;

  return {
    id: resolveMemberId(memberData.userId),
    username,
    avatar,
    role,
    joinedAt,
    status,
  };
};

interface ApiMessage {
  id: string;
  channelId: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  text: string;
  createdAt: string;
}

interface CreateChannelRequestBody {
  name: string;
  description?: string;
  type?: ChannelType;
}

interface UpdateChannelRequestBody {
  name?: string;
  description?: string;
}

interface AddMemberRequestBody {
  userId: string;
  role?: ChannelRole;
}

interface UpdateMemberRoleRequestBody {
  role: ChannelRole;
}

const formatMessage = (messageData: unknown): ApiMessage => {
  if (!isRecord(messageData)) {
    return {
      id: '',
      channelId: '',
      authorId: '',
      authorName: '',
      authorAvatar: '',
      text: '',
      createdAt: new Date().toISOString(),
    };
  }

  const userRef = isRecord(messageData.userId) ? messageData.userId : undefined;
  const authorId = resolveMemberId(messageData.userId ?? messageData.authorId ?? userRef);

  const authorName =
    getStringField(userRef, 'username') ?? getStringField(messageData, 'authorName') ?? '';
  const authorAvatar =
    getStringField(userRef, 'avatar') ?? getStringField(messageData, 'authorAvatar') ?? '';
  const text = getStringField(messageData, 'content') ?? getStringField(messageData, 'text') ?? '';

  const timestamp = messageData.timestamp;
  const createdAt =
    timestamp instanceof Date
      ? timestamp.toISOString()
      : typeof timestamp === 'string'
        ? timestamp
        : new Date().toISOString();

  return {
    id: resolveMemberId(messageData.id ?? messageData._id),
    channelId: resolveMemberId(messageData.channelId),
    authorId,
    authorName,
    authorAvatar,
    text,
    createdAt,
  };
};

/**
 * 创建频道验证规则
 */
export const createChannelValidation = [
  body('name')
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Channel name must be between 2 and 50 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Description must not exceed 200 characters'),
  body('type').optional().isIn(Object.values(ChannelType)).withMessage('Invalid channel type'),
];

/**
 * 更新频道验证规则
 */
export const updateChannelValidation = [
  param('id').isMongoId().withMessage('Invalid channel ID'),
  body('name')
    .optional()
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Channel name must be between 2 and 50 characters'),
  body('description')
    .optional()
    .trim()
    .isLength({ max: 200 })
    .withMessage('Description must not exceed 200 characters'),
];

/**
 * 添加成员验证规则
 */
export const addMemberValidation = [
  param('id').isMongoId().withMessage('Invalid channel ID'),
  body('userId').isMongoId().withMessage('Invalid user ID'),
  body('role')
    .optional()
    .isIn([ChannelRole.ADMIN, ChannelRole.MODERATOR, ChannelRole.MEMBER])
    .withMessage('Invalid role'),
];

/**
 * 获取消息验证规则
 */
export const getMessagesValidation = [
  param('id').isMongoId().withMessage('Invalid channel ID'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
  query('before').optional().isISO8601().withMessage('Before must be a valid ISO 8601 date'),
];

class ChannelController {
  /**
   * 创建频道
   * POST /api/channels
   */
  createChannel = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const { name, description, type } = req.body as CreateChannelRequestBody;

    const channel = await channelService.createChannel({
      name,
      description,
      type,
      createdBy: userId,
    });

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          name: channel.name,
          description: channel.description,
          type: channel.type,
          visibility: channel.visibility,
          tags: channel.tags,
          memberCount: channel.memberCount,
          createdAt: channel.createdAt,
          createdBy: channel.createdBy,
        },
      },
    };

    logger.info('Channel created via API', {
      userId,
      channelId: channel._id.toString(),
    });

    res.status(201).json(response);
  });

  /**
   * 获取用户的所有频道
   * GET /api/channels
   */
  getUserChannels = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const visibility = req.query.visibility as string | undefined;
    const queryString = (req.query.query as string) ?? '';
    const tag = (req.query.tag as string) ?? '';

    if (visibility === 'public') {
      const channels = await channelService.getPublicChannels(
        parseInt((req.query.limit as string) ?? '50') || 50,
        queryString,
        tag
      );
      const response: IApiResponse = {
        success: true,
        data: {
          channels: channels.map((ch) => ({
            _id: ch._id,
            name: ch.name,
            description: ch.description,
            visibility: ch.visibility,
            tags: ch.tags,
            memberCount: ch.memberCount,
            createdAt: ch.createdAt,
            joined: ch.members.some((member) => member.userId.toString() === userId),
          })),
        },
        meta: {
          total: channels.length,
          visibility,
          query: queryString,
          tag,
        },
      };
      res.status(200).json(response);
      return;
    }

    const channels = await channelService.getUserChannels(userId);

    const viewerId = new Types.ObjectId(userId);
    const response: IApiResponse = {
      success: true,
      data: {
        channels: channels.map((ch) => ({
          _id: ch._id,
          name: ch.name,
          description: ch.description,
          type: ch.type,
          visibility: ch.visibility,
          tags: ch.tags,
          memberCount: ch.memberCount,
          messageCount: ch.messageCount,
          updatedAt: ch.updatedAt,
          role: ch.getMemberRole(viewerId),
        })),
      },
      meta: {
        total: channels.length,
      },
    };

    res.status(200).json(response);
  });

  /**
   * 获取公开频道列表
   * GET /api/channels/public
   */
  getPublicChannels = asyncHandler(async (req: Request, res: Response) => {
    const limit = parseInt((req.query.limit as string) ?? '50') || 50;
    const queryString = (req.query.query as string) ?? '';
    const tag = (req.query.tag as string) ?? '';

    const channels = await channelService.getPublicChannels(limit, queryString, tag);

    const response: IApiResponse = {
      success: true,
      data: {
        channels: channels.map((ch) => ({
          _id: ch._id,
          name: ch.name,
          description: ch.description,
          visibility: ch.visibility,
          tags: ch.tags,
          memberCount: ch.memberCount,
          createdAt: ch.createdAt,
        })),
      },
      meta: {
        total: channels.length,
        limit,
        query: queryString,
        tag,
      },
    };

    res.status(200).json(response);
  });

  /**
   * 获取频道详情
   * GET /api/channels/:id
   */
  getChannelById = asyncHandler(async (req: Request, res: Response) => {
    const channelId = req.params.id;
    const authReq = req as IAuthRequest;
    const viewerId = new Types.ObjectId(authReq.user!.userId);

    const channel = await channelService.getChannelById(channelId);
    const role = channel.getMemberRole(viewerId);

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          name: channel.name,
          description: channel.description,
          type: channel.type,
          visibility: channel.visibility,
          tags: channel.tags,
          members: channel.members.map(formatMember),
          role,
          memberCount: channel.memberCount,
          messageCount: channel.messageCount,
          createdBy: channel.createdBy,
          createdAt: channel.createdAt,
          updatedAt: channel.updatedAt,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 更新频道信息
   * PATCH /api/channels/:id
   */
  updateChannel = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const channelId = req.params.id;
    const { name, description } = req.body as UpdateChannelRequestBody;

    const channel = await channelService.updateChannel(channelId, userId, {
      name,
      description,
    });

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          name: channel.name,
          description: channel.description,
          visibility: channel.visibility,
          tags: channel.tags,
          updatedAt: channel.updatedAt,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 删除频道
   * DELETE /api/channels/:id
   */
  deleteChannel = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const channelId = req.params.id;

    await channelService.deleteChannel(channelId, userId);

    const response: IApiResponse = {
      success: true,
      data: {
        message: 'Channel deleted successfully',
      },
    };

    res.status(200).json(response);
  });

  /**
   * 添加成员
   * POST /api/channels/:id/members
   */
  addMember = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const requestUserId = authReq.user!.userId;
    const channelId = req.params.id;
    const { userId: targetUserId, role } = req.body as AddMemberRequestBody;

    const channel = await channelService.addMember(channelId, targetUserId, requestUserId, role);

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          memberCount: channel.memberCount,
          members: channel.members.map(formatMember),
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 移除成员
   * DELETE /api/channels/:id/members/:userId
   */
  removeMember = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const requestUserId = authReq.user!.userId;
    const channelId = req.params.id;
    const targetUserId = req.params.userId;

    const channel = await channelService.removeMember(channelId, targetUserId, requestUserId);

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          memberCount: channel.memberCount,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 更新成员角色
   * PATCH /api/channels/:id/members/:userId
   */
  updateMemberRole = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const requestUserId = authReq.user!.userId;
    const channelId = req.params.id;
    const targetUserId = req.params.userId;
    const { role } = req.body as UpdateMemberRoleRequestBody;

    const channel = await channelService.updateMemberRole(
      channelId,
      targetUserId,
      requestUserId,
      role
    );

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          members: channel.members,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 加入公开频道
   * POST /api/channels/:id/join
   */
  joinChannel = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const channelId = req.params.id;

    const channel = await channelService.joinChannel(channelId, userId);

    const response: IApiResponse = {
      success: true,
      data: {
        channel: {
          _id: channel._id,
          name: channel.name,
          memberCount: channel.memberCount,
          description: channel.description,
          visibility: channel.visibility,
          tags: channel.tags,
          role: ChannelRole.MEMBER,
        },
      },
    };

    res.status(200).json(response);
  });

  /**
   * 离开频道
   * POST /api/channels/:id/leave
   */
  leaveChannel = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const channelId = req.params.id;

    await channelService.leaveChannel(channelId, userId);

    const response: IApiResponse = {
      success: true,
      data: {
        message: 'Left channel successfully',
      },
    };

    res.status(200).json(response);
  });

  /**
   * 获取频道历史消息
   * GET /api/channels/:id/messages
   */
  getChannelMessages = asyncHandler(async (req: Request, res: Response) => {
    const authReq = req as IAuthRequest;
    const userId = authReq.user!.userId;
    const channelId = req.params.id;
    const limit = req.query.limit ? parseInt(req.query.limit as string) : undefined;
    const before = req.query.before as string | undefined;

    const messages = await messageService.getChannelMessages(
      {
        channelId,
        limit,
        before,
      },
      userId
    );

    const response: IApiResponse = {
      success: true,
      data: {
        messages: messages.map(formatMessage),
      },
      meta: {
        total: messages.length,
        channelId,
      },
    };

    res.status(200).json(response);
  });
}

export default new ChannelController();
