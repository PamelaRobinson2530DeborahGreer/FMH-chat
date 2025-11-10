/**
 * 频道访问控制中间件
 * 检查用户是否有权限访问频道
 */

import { Response, NextFunction } from 'express';
import channelService from '@rooms/services/channel.service';
import { IAuthRequest, AppError, ErrorCode, ChannelRole } from '@types';
import logger from '@common/utils/logger';

/**
 * 检查用户是否是频道成员
 */
export async function requireChannelMember(
  req: IAuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const channelId = req.params.channelId || req.params.id;

    if (!channelId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Channel ID is required', 400);
    }

    const isMember = await channelService.isMember(channelId, userId);

    if (!isMember) {
      logger.security('Unauthorized channel access attempt', userId, req.ip, { channelId });
      throw new AppError(ErrorCode.NOT_CHANNEL_MEMBER, 'You are not a member of this channel', 403);
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * 检查用户是否是频道管理员（admin 或 owner）
 */
export async function requireChannelAdmin(
  req: IAuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const channelId = req.params.channelId || req.params.id;

    if (!channelId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Channel ID is required', 400);
    }

    const role = await channelService.getMemberRole(channelId, userId);

    if (role !== ChannelRole.OWNER && role !== ChannelRole.ADMIN) {
      logger.security('Unauthorized channel admin action', userId, req.ip, { channelId });
      throw new AppError(
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Insufficient permissions. Admin or owner role required',
        403
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * 检查用户是否是频道版主（moderator, admin 或 owner）
 */
export async function requireChannelModerator(
  req: IAuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const channelId = req.params.channelId || req.params.id;

    if (!channelId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Channel ID is required', 400);
    }

    const role = await channelService.getMemberRole(channelId, userId);

    if (
      role !== ChannelRole.OWNER &&
      role !== ChannelRole.ADMIN &&
      role !== ChannelRole.MODERATOR
    ) {
      logger.security('Unauthorized channel moderator action', userId, req.ip, { channelId });
      throw new AppError(
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Insufficient permissions. Moderator, admin or owner role required',
        403
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * 检查用户是否是频道所有者
 */
export async function requireChannelOwner(
  req: IAuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const channelId = req.params.channelId || req.params.id;

    if (!channelId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, 'Channel ID is required', 400);
    }

    const role = await channelService.getMemberRole(channelId, userId);

    if (role !== ChannelRole.OWNER) {
      logger.security('Unauthorized channel owner action', userId, req.ip, { channelId });
      throw new AppError(
        ErrorCode.INSUFFICIENT_PERMISSIONS,
        'Insufficient permissions. Owner role required',
        403
      );
    }

    next();
  } catch (error) {
    next(error);
  }
}
