/**
 * Channel 数据模型
 * 频道/群组 MongoDB Schema 定义
 */

import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { IChannel, ChannelType, ChannelRole, IChannelMember } from '@types';

/**
 * Channel Document 接口
 */
export interface IChannelDocument extends Omit<IChannel, '_id'>, Document {
  _id: Types.ObjectId;
  addMember(userId: Types.ObjectId, role?: ChannelRole): Promise<void>;
  removeMember(userId: Types.ObjectId): Promise<void>;
  isMember(userId: Types.ObjectId): boolean;
  getMemberRole(userId: Types.ObjectId): ChannelRole | null;
  updateMemberRole(userId: Types.ObjectId, role: ChannelRole): Promise<void>;
}

/**
 * Channel Model 接口（静态方法）
 */
export interface IChannelModel extends Model<IChannelDocument> {
  findByCreator(userId: Types.ObjectId): Promise<IChannelDocument[]>;
  findUserChannels(userId: Types.ObjectId): Promise<IChannelDocument[]>;
  findPublicChannels(limit?: number, query?: string, tag?: string): Promise<IChannelDocument[]>;
}

/**
 * Channel Member Schema
 */
const channelMemberSchema = new Schema<IChannelMember>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    role: {
      type: String,
      enum: Object.values(ChannelRole),
      default: ChannelRole.MEMBER,
    },
    joinedAt: {
      type: Date,
      default: Date.now,
    },
    lastReadMessageId: {
      type: Schema.Types.ObjectId,
      ref: 'Message',
    },
    unreadCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

/**
 * Channel Schema
 */
const channelSchema = new Schema<IChannelDocument, IChannelModel>(
  {
    name: {
      type: String,
      required: [true, 'Channel name is required'],
      trim: true,
      minlength: [2, 'Channel name must be at least 2 characters'],
      maxlength: [50, 'Channel name must not exceed 50 characters'],
    },
    description: {
      type: String,
      maxlength: [200, 'Description must not exceed 200 characters'],
      trim: true,
    },
    visibility: {
      type: String,
      enum: [ChannelType.PUBLIC, ChannelType.PRIVATE],
      default: ChannelType.PUBLIC,
    },
    tags: {
      type: [String],
      default: [],
    },
    members: {
      type: [channelMemberSchema],
      default: [],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    messageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    memberCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        const { __v, ...safeRet } = ret;
        return safeRet;
      },
    },
  }
);

/**
 * 索引
 */
channelSchema.index({ visibility: 1, createdAt: -1 });
channelSchema.index({ 'members.userId': 1 });
channelSchema.index({ name: 'text' });
channelSchema.index({ tags: 1 });
channelSchema.index({ createdBy: 1 });

/**
 * Pre-save 中间件：更新成员计数
 */
channelSchema.pre('save', function (next) {
  const channel = this as IChannelDocument;
  channel.memberCount = channel.members.length;
  next();
});

/**
 * 辅助函数：标准化 ID 比较
 * 处理 populate 后 userId 可能是 ObjectId 或完整 User 对象的情况
 */
function normalizeId(val: Types.ObjectId | { _id: Types.ObjectId }): Types.ObjectId {
  return val instanceof Types.ObjectId ? val : val._id;
}

/**
 * 实例方法：添加成员
 */
channelSchema.methods.addMember = async function (
  userId: Types.ObjectId,
  role: ChannelRole = ChannelRole.MEMBER
): Promise<void> {
  const channel = this as IChannelDocument;

  // 检查是否已是成员
  const existingMember = channel.members.find((m) => normalizeId(m.userId).equals(userId));

  if (existingMember) {
    return;
  }

  // 添加成员
  channel.members.push({
    userId,
    role,
    joinedAt: new Date(),
    unreadCount: 0,
  });

  channel.memberCount = channel.members.length;
  await channel.save();
};

/**
 * 实例方法：移除成员
 */
channelSchema.methods.removeMember = async function (userId: Types.ObjectId): Promise<void> {
  const channel = this as IChannelDocument;

  // 不能移除创建者
  if (normalizeId(channel.createdBy).equals(userId)) {
    throw new Error('Cannot remove channel owner');
  }

  const initialLength = channel.members.length;
  channel.members = channel.members.filter((m) => !normalizeId(m.userId).equals(userId));

  if (channel.members.length === initialLength) {
    throw new Error('User is not a member of this channel');
  }

  channel.memberCount = channel.members.length;
  await channel.save();
};

/**
 * 实例方法：检查是否是成员
 */
channelSchema.methods.isMember = function (userId: Types.ObjectId): boolean {
  const channel = this as IChannelDocument;
  return channel.members.some((m) => normalizeId(m.userId).equals(userId));
};

/**
 * 实例方法：获取成员角色
 */
channelSchema.methods.getMemberRole = function (userId: Types.ObjectId): ChannelRole | null {
  const channel = this as IChannelDocument;
  const member = channel.members.find((m) => normalizeId(m.userId).equals(userId));
  return member ? member.role : null;
};

/**
 * 实例方法：更新成员角色
 */
channelSchema.methods.updateMemberRole = async function (
  userId: Types.ObjectId,
  role: ChannelRole
): Promise<void> {
  const channel = this as IChannelDocument;

  const member = channel.members.find((m) => normalizeId(m.userId).equals(userId));
  if (!member) {
    throw new Error('User is not a member of this channel');
  }

  // 不能修改创建者的角色
  if (normalizeId(channel.createdBy).equals(userId)) {
    throw new Error('Cannot change owner role');
  }

  member.role = role;
  await channel.save();
};

/**
 * 静态方法：查找用户创建的频道
 */
channelSchema.statics.findByCreator = function (userId: Types.ObjectId) {
  return this.find({ createdBy: userId }).sort({ createdAt: -1 });
};

/**
 * 静态方法：查找用户加入的所有频道
 */
channelSchema.statics.findUserChannels = function (userId: Types.ObjectId) {
  return this.find({ 'members.userId': userId }).sort({ updatedAt: -1 });
};

/**
 * 静态方法：查找公开频道
 */
channelSchema.statics.findPublicChannels = function (
  limit: number = 50,
  query: string = '',
  tag?: string
) {
  const filter: Record<string, unknown> = { visibility: ChannelType.PUBLIC };
  if (tag) {
    filter.tags = tag;
  }
  let search = this.find(filter);
  if (query) {
    search = search.find({ $text: { $search: query } });
  }
  return search.sort({ memberCount: -1 }).limit(limit);
};

/**
 * 导出 Channel Model
 */
const Channel = mongoose.model<IChannelDocument, IChannelModel>('Channel', channelSchema);

export default Channel;
