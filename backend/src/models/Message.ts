/**
 * Message 数据模型
 * 消息 MongoDB Schema 定义
 */

import mongoose, { Schema, Document, Model, Types } from 'mongoose';
import { randomUUID } from 'crypto';
import { IMessage, MessageType, MessageAckStatus } from '@types';
import { config } from '@config/index';

/**
 * Message Document 接口
 */
export interface IMessageDocument extends Omit<IMessage, '_id'>, Document {
  _id: Types.ObjectId;
  markAsDeleted(): Promise<void>;
  updateContent(newContent: string): Promise<void>;
}

/**
 * Message Model 接口（静态方法）
 */
export interface IMessageModel extends Model<IMessageDocument> {
  findByChannel(
    channelId: Types.ObjectId,
    options?: { limit?: number; before?: Date }
  ): Promise<IMessageDocument[]>;
  findByUser(userId: Types.ObjectId, limit?: number): Promise<IMessageDocument[]>;
  countByChannel(channelId: Types.ObjectId): Promise<number>;
}

/**
 * Message Metadata Schema
 */
const messageMetadataSchema = new Schema(
  {
    clientId: {
      type: String,
      required: true,
      index: true,
    },
    platform: {
      type: String,
      enum: ['web', 'mobile', 'desktop'],
      default: 'web',
    },
    ackStatus: {
      type: String,
      enum: Object.values(MessageAckStatus),
      default: MessageAckStatus.PENDING,
    },
  },
  { _id: false }
);

/**
 * Message Schema
 */
const messageSchema = new Schema<IMessageDocument, IMessageModel>(
  {
    channelId: {
      type: Schema.Types.ObjectId,
      ref: 'Channel',
      required: [true, 'Channel ID is required'],
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    content: {
      type: String,
      required: [true, 'Message content is required'],
      maxlength: [
        config.message.maxLength,
        `Message must not exceed ${config.message.maxLength} characters`,
      ],
    },
    type: {
      type: String,
      enum: Object.values(MessageType),
      default: MessageType.TEXT,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
    editedAt: {
      type: Date,
    },
    deleted: {
      type: Boolean,
      default: false,
    },
    pinned: {
      type: Boolean,
      default: false,
      index: true, // 方便查询置顶消息
    },
    pinnedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    pinnedAt: {
      type: Date,
    },
    metadata: {
      type: messageMetadataSchema,
      required: true,
      default: () => ({
        clientId: randomUUID(),
        platform: 'web',
        ackStatus: MessageAckStatus.PENDING,
      }),
    },
  },
  {
    timestamps: false, // 使用自定义 timestamp 字段
    toJSON: {
      transform: (_doc, ret) => {
        const { __v, ...safeRet } = ret;
        // 如果消息已删除，隐藏内容
        if (safeRet.deleted) {
          safeRet.content = '[This message was deleted]';
        }
        return safeRet;
      },
    },
  }
);

/**
 * 索引 - 关键性能优化
 */
// 复合索引：按频道和时间查询
messageSchema.index({ channelId: 1, timestamp: -1 });
// 按用户和时间查询
messageSchema.index({ userId: 1, timestamp: -1 });
// 复合索引：查询某用户在某频道的消息（用于审查、举报、统计等）
messageSchema.index({ channelId: 1, userId: 1, timestamp: -1 });
// 按 clientId 查询（用于 ACK）
messageSchema.index({ 'metadata.clientId': 1 });
// TTL 索引：90天后自动删除（可选）
// 注意：MongoDB TTL 索引不支持条件过滤，pinned 消息也会被删除
// 解决方案：使用定时任务在 TTL 删除前将 pinned 消息复制到归档集合
// TODO: 实现 pinned 消息归档逻辑
if (config.message.ttl > 0) {
  messageSchema.index({ timestamp: 1 }, { expireAfterSeconds: config.message.ttl });
}

/**
 * 实例方法：标记为已删除（软删除）
 */
messageSchema.methods.markAsDeleted = async function (): Promise<void> {
  const message = this as IMessageDocument;
  message.deleted = true;
  await message.save();
};

/**
 * 实例方法：更新消息内容
 */
messageSchema.methods.updateContent = async function (newContent: string): Promise<void> {
  const message = this as IMessageDocument;

  if (message.deleted) {
    throw new Error('Cannot edit deleted message');
  }

  if (newContent.length > config.message.maxLength) {
    throw new Error(`Message must not exceed ${config.message.maxLength} characters`);
  }

  message.content = newContent;
  message.editedAt = new Date();
  await message.save();
};

/**
 * 静态方法：按频道查询消息
 */
messageSchema.statics.findByChannel = function (
  channelId: Types.ObjectId,
  options: { limit?: number; before?: Date } = {}
) {
  const { limit = config.message.defaultLimit, before } = options;

  let query = this.find({ channelId, deleted: false });

  if (before) {
    // Mongoose lt() 接受 Date 类型，但 TypeScript 定义不完整，使用类型断言
    query = query.where('timestamp').lt(before as unknown as number);
  }

  return query.sort({ timestamp: -1 }).limit(limit).populate('userId', 'username avatar');
};

/**
 * 静态方法：按用户查询消息
 */
messageSchema.statics.findByUser = function (userId: Types.ObjectId, limit: number = 100) {
  return this.find({ userId, deleted: false })
    .sort({ timestamp: -1 })
    .limit(limit)
    .populate('channelId', 'name type');
};

/**
 * 静态方法：统计频道消息数
 */
messageSchema.statics.countByChannel = function (channelId: Types.ObjectId) {
  return this.countDocuments({ channelId, deleted: false });
};

/**
 * 导出 Message Model
 */
const Message = mongoose.model<IMessageDocument, IMessageModel>('Message', messageSchema);

export default Message;
