import { randomUUID } from 'crypto';
import { Types } from 'mongoose';

import Invitation from '@models/Invitation';
import Channel from '@models/Channel';
import { AppError, ChannelRole, ErrorCode } from '@types';

const DEFAULT_EXPIRES_HOURS = 24;

class InviteService {
  async createInvite(
    channelId: string,
    inviterId: string,
    inviteeUserId?: string,
    expiresInHours: number = DEFAULT_EXPIRES_HOURS
  ) {
    const channel = await Channel.findById(channelId);
    if (!channel) {
      throw new AppError(ErrorCode.CHANNEL_NOT_FOUND, 'Channel not found', 404);
    }

    const role = channel.getMemberRole(new Types.ObjectId(inviterId));
    if (role !== ChannelRole.OWNER && role !== ChannelRole.ADMIN) {
      throw new AppError(ErrorCode.INSUFFICIENT_PERMISSIONS, 'Only admin can invite', 403);
    }

    const expiresAt = new Date(Date.now() + expiresInHours * 60 * 60 * 1000);
    const invitation = await Invitation.create({
      channelId: channel._id,
      inviterId: new Types.ObjectId(inviterId),
      inviteeUserId: inviteeUserId ? new Types.ObjectId(inviteeUserId) : undefined,
      token: randomUUID(),
      expiresAt,
    });

    return invitation;
  }

  async acceptInvite(token: string, userId: string) {
    const invitation = await Invitation.findByToken(token);
    if (!invitation) {
      throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Invitation not found', 404);
    }
    if (invitation.usedAt) {
      throw new AppError(ErrorCode.INVALID_TOKEN, 'Invitation already used', 400);
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new AppError(ErrorCode.INVALID_TOKEN, 'Invitation expired', 400);
    }
    if (invitation.inviteeUserId && invitation.inviteeUserId.toString() !== userId) {
      throw new AppError(ErrorCode.INVALID_TOKEN, 'Invitation not for this user', 403);
    }

    const channel = await Channel.findById(invitation.channelId);
    if (!channel) {
      throw new AppError(ErrorCode.CHANNEL_NOT_FOUND, 'Channel not found', 404);
    }

    await channel.addMember(new Types.ObjectId(userId), ChannelRole.MEMBER);
    invitation.usedAt = new Date();
    await invitation.save();

    return channel;
  }
}

export const inviteService = new InviteService();
