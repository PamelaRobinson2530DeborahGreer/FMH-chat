/**
 * User 数据模型
 * MongoDB Schema 定义
 */

import mongoose, { Schema, Document, Model, Types, CallbackError } from 'mongoose';
import bcrypt from 'bcryptjs';
import { IUser, UserStatus } from '@types';
import { config } from '@config/index';

/**
 * User Document 接口（包含 Mongoose 方法）
 */
export interface IUserDocument extends Omit<IUser, '_id'>, Document {
  _id: Types.ObjectId;
  comparePassword(candidatePassword: string): Promise<boolean>;
}

/**
 * User Model 接口（静态方法）
 */
export interface IUserModel extends Model<IUserDocument> {
  findByEmail(email: string): Promise<IUserDocument | null>;
  findByUsername(username: string): Promise<IUserDocument | null>;
  findByWalletAddress(address: string): Promise<IUserDocument | null>;
}

type HookCallback = (err?: CallbackError) => void;

/**
 * User Schema
 */
const userSchema = new Schema<IUserDocument, IUserModel>(
  {
    username: {
      type: String,
      required: [true, 'Username is required'],
      unique: true,
      trim: true,
      minlength: [3, 'Username must be at least 3 characters'],
      maxlength: [20, 'Username must not exceed 20 characters'],
      match: [/^[a-zA-Z0-9_]+$/, 'Username can only contain letters, numbers, and underscores'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // 默认查询不返回密码
    },
    avatar: {
      type: String,
      default: 'https://cdn.fmh.chat/avatars/default.png',
    },
    status: {
      type: String,
      enum: Object.values(UserStatus),
      default: UserStatus.OFFLINE,
    },
    lastSeen: {
      type: Date,
      default: Date.now,
    },
    // Web3 预留字段
    walletAddress: {
      type: String,
      sparse: true, // 允许多个 null 值，但唯一值必须唯一
      unique: true,
      lowercase: true,
    },
    ensName: {
      type: String,
    },
    nftAvatar: {
      type: String,
    },
  },
  {
    timestamps: true, // 自动添加 createdAt 和 updatedAt
    toJSON: {
      transform: (_doc, ret) => {
        // 转换为 JSON 时移除敏感字段
        const { passwordHash: _passwordHash, __v: _v, ...safeRet } = ret;
        return safeRet;
      },
    },
  }
);

/**
 * 索引
 */
userSchema.index({ email: 1 });
userSchema.index({ username: 1 });
userSchema.index({ walletAddress: 1 }, { sparse: true });
userSchema.index({ status: 1, lastSeen: -1 });

/**
 * Pre-save 中间件：加密密码
 */
userSchema.pre('save', async function (next: HookCallback) {
  const user = this as IUserDocument;

  // 只在密码被修改时才重新加密
  if (!user.isModified('passwordHash')) {
    next();
    return;
  }

  try {
    const salt = await bcrypt.genSalt(config.security.bcryptRounds);
    user.passwordHash = await bcrypt.hash(user.passwordHash, salt);
    next();
  } catch (error) {
    next(error as CallbackError);
  }
});

/**
 * 实例方法：比较密码
 */
userSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
  const user = this as IUserDocument;
  try {
    return await bcrypt.compare(candidatePassword, user.passwordHash);
  } catch (error) {
    return false;
  }
};

/**
 * 静态方法：通过邮箱查找用户
 */
userSchema.statics.findByEmail = function (email: string) {
  return this.findOne({ email: email.toLowerCase() });
};

/**
 * 静态方法：通过用户名查找用户
 */
userSchema.statics.findByUsername = function (username: string) {
  return this.findOne({ username });
};

/**
 * 静态方法：通过钱包地址查找用户
 */
userSchema.statics.findByWalletAddress = function (address: string) {
  return this.findOne({ walletAddress: address.toLowerCase() });
};

/**
 * 导出 User Model
 */
const User = mongoose.model<IUserDocument, IUserModel>('User', userSchema);

export default User;
