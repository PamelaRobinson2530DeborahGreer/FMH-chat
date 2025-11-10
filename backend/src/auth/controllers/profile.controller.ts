import path from 'path';
import fs from 'fs/promises';
import { Response } from 'express';
import { validationResult } from 'express-validator';

import User from '@models/User';
import authService from '@auth/services/auth.service';
import { AppError, ErrorCode, IAuthRequest, IUser, UserStatus } from '@types';

const AVATAR_DIR = path.join(process.cwd(), 'uploads', 'avatars');
const AVATAR_BASE_URL = '/uploads/avatars';

const ensureAvatarDir = async () => {
  await fs.mkdir(AVATAR_DIR, { recursive: true });
};

const saveAvatarFile = async (userId: string, base64: string): Promise<string> => {
  await ensureAvatarDir();
  const matches = base64.match(/^data:(image\/\w+);base64,(.+)$/);
  const mime = matches ? matches[1] : 'image/png';
  const data = matches ? matches[2] : base64;
  const buffer = Buffer.from(data, 'base64');
  const extension = mime.split('/')[1] ?? 'png';
  const filename = `${userId}-${Date.now()}.${extension}`;
  const filePath = path.join(AVATAR_DIR, filename);
  await fs.writeFile(filePath, buffer);
  return `${AVATAR_BASE_URL}/${filename}`;
};

type PublicUserFields = Pick<
  IUser,
  '_id' | 'username' | 'email' | 'avatar' | 'status' | 'lastSeen' | 'createdAt' | 'updatedAt'
>;

const pickUserPayload = (user: PublicUserFields) => ({
  _id: user._id,
  username: user.username,
  email: user.email,
  avatar: user.avatar,
  status: user.status,
  lastSeen: user.lastSeen,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const getProfile = async (req: IAuthRequest, res: Response) => {
  const user = await User.findById(req.user!.userId).select('-passwordHash').lean();
  if (!user) {
    throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
  }

  res.status(200).json({
    success: true,
    data: { user: pickUserPayload(user) },
  });
};

export const updateProfile = async (req: IAuthRequest, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
  }

  const userId = req.user!.userId;
  const { username, avatar, status, avatarFile } = req.body as {
    username?: string;
    avatar?: string;
    status?: UserStatus;
    avatarFile?: string;
  };

  const updateData: Record<string, unknown> = {};

  if (username) {
    const existingUser = await User.findOne({ username, _id: { $ne: userId } });
    if (existingUser) {
      throw new AppError(ErrorCode.USERNAME_ALREADY_EXISTS, 'Username already exists', 409);
    }
    updateData.username = username;
  }

  if (status) {
    updateData.status = status;
  }

  if (avatarFile) {
    updateData.avatar = await saveAvatarFile(userId, avatarFile);
  } else if (avatar) {
    updateData.avatar = avatar;
  }

  const user = await User.findByIdAndUpdate(userId, { $set: updateData }, { new: true })
    .select('-passwordHash')
    .lean();

  if (!user) {
    throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
  }

  res.status(200).json({
    success: true,
    data: { user: pickUserPayload(user) },
  });
};

export const changePassword = async (req: IAuthRequest, res: Response) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, errors.array());
  }

  const userId = req.user!.userId;
  const { currentPassword, newPassword } = req.body as {
    currentPassword: string;
    newPassword: string;
  };

  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
  }

  const isValid = await user.comparePassword(currentPassword);
  if (!isValid) {
    throw new AppError(ErrorCode.INVALID_CREDENTIALS, 'Current password is incorrect', 400);
  }

  user.passwordHash = newPassword;
  await user.save();

  res.status(200).json({
    success: true,
    data: { message: 'Password updated' },
  });
};

export const listSessions = async (req: IAuthRequest, res: Response) => {
  const sessions = await Promise.resolve([
    {
      id: 'current',
      userAgent: req.headers['user-agent'] ?? 'unknown',
      ip: req.ip,
      current: true,
      lastActive: new Date().toISOString(),
    },
  ]);

  res.status(200).json({
    success: true,
    data: { sessions },
  });
};

export const deleteSession = async (req: IAuthRequest, res: Response) => {
  const { sessionId } = req.params;
  if (sessionId !== 'current') {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, 'Session not found', 404);
  }

  const authHeader = req.headers.authorization;
  const token = authHeader?.split(' ')[1];
  await authService.logout(req.user!.userId, token);

  res.status(200).json({
    success: true,
    data: { message: 'Session revoked' },
  });
};

export default {
  getProfile,
  updateProfile,
  changePassword,
  listSessions,
  deleteSession,
};
