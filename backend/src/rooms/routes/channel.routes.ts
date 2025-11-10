/**
 * 频道路由
 * 定义频道相关的 API 端点
 */

import { Router } from 'express';
import channelController, {
  createChannelValidation,
  updateChannelValidation,
  addMemberValidation,
  getMessagesValidation,
} from '@rooms/controllers/channel.controller';
import inviteController from '@rooms/controllers/invite.controller';
import { authenticate } from '@auth/middlewares/authenticate';
import { validate } from '@common/middleware/validator';
import {
  requireChannelMember,
  requireChannelAdmin,
  requireChannelOwner,
} from '@rooms/middlewares/channel-access';

const router = Router();

// 所有频道路由都需要认证
router.use(authenticate);

/**
 * @route   GET /api/channels
 * @desc    获取用户的所有频道
 * @access  Private
 */
router.get('/', channelController.getUserChannels);

/**
 * @route   GET /api/channels/public
 * @desc    获取公开频道列表
 * @access  Private
 */
router.get('/public', channelController.getPublicChannels);

/**
 * @route   POST /api/channels
 * @desc    创建新频道
 * @access  Private
 */
router.post('/', validate(createChannelValidation), channelController.createChannel);

/**
 * @route   GET /api/channels/:id
 * @desc    获取频道详情
 * @access  Private (需要是频道成员)
 */
router.get('/:id', requireChannelMember, channelController.getChannelById);

/**
 * @route   PATCH /api/channels/:id
 * @desc    更新频道信息
 * @access  Private (需要 admin 或 owner 权限)
 */
router.patch(
  '/:id',
  requireChannelAdmin,
  validate(updateChannelValidation),
  channelController.updateChannel
);

/**
 * @route   DELETE /api/channels/:id
 * @desc    删除频道
 * @access  Private (需要 owner 权限)
 */
router.delete('/:id', requireChannelOwner, channelController.deleteChannel);

/**
 * @route   POST /api/channels/:id/join
 * @desc    加入公开频道
 * @access  Private
 */
router.post('/:id/join', channelController.joinChannel);

/**
 * @route   POST /api/channels/:id/leave
 * @desc    离开频道
 * @access  Private (需要是频道成员)
 */
router.post('/:id/leave', requireChannelMember, channelController.leaveChannel);

/**
 * @route   POST /api/channels/:id/members
 * @desc    添加成员到频道
 * @access  Private (需要 admin 或 owner 权限)
 */
router.post(
  '/:id/members',
  requireChannelAdmin,
  validate(addMemberValidation),
  channelController.addMember
);

/**
 * @route   POST /api/channels/:id/invites
 * @desc    创建邀请
 * @access  Private (需要 admin 或 owner 权限)
 */
router.post('/:id/invites', requireChannelAdmin, inviteController.createInvite);

/**
 * @route   DELETE /api/channels/:id/members/:userId
 * @desc    从频道移除成员
 * @access  Private (需要 admin 或 owner 权限，或移除自己)
 */
router.delete('/:id/members/:userId', channelController.removeMember);

/**
 * @route   PATCH /api/channels/:id/members/:userId
 * @desc    更新成员角色
 * @access  Private (需要 owner 权限)
 */
router.patch('/:id/members/:userId', requireChannelOwner, channelController.updateMemberRole);

/**
 * @route   GET /api/channels/:id/messages
 * @desc    获取频道历史消息
 * @access  Private (需要是频道成员)
 */
router.get(
  '/:id/messages',
  requireChannelMember,
  validate(getMessagesValidation),
  channelController.getChannelMessages
);

export default router;
