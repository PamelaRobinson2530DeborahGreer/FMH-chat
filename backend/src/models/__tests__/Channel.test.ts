/**
 * Channel 模型单元测试
 * 重点测试 populate 后的成员判断逻辑
 */

import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Channel, { IChannelDocument } from '../Channel';
import User, { IUserDocument } from '../User';
import { ChannelType, ChannelRole } from '@types';

describe('Channel Model', () => {
  let mongoServer: MongoMemoryServer;
  let testUser1: IUserDocument;
  let testUser2: IUserDocument;
  let testChannel: IChannelDocument;

  beforeAll(async () => {
    // 启动内存 MongoDB
    mongoServer = await MongoMemoryServer.create();
    const mongoUri = mongoServer.getUri();
    await mongoose.connect(mongoUri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
  });

  beforeEach(async () => {
    // 清理数据
    await Channel.deleteMany({});
    await User.deleteMany({});

    // 创建测试用户
    testUser1 = await User.create({
      username: 'testuser1',
      email: 'test1@example.com',
      passwordHash: 'hashedpassword123',
    });

    testUser2 = await User.create({
      username: 'testuser2',
      email: 'test2@example.com',
      passwordHash: 'hashedpassword456',
    });

    // 创建测试频道
    testChannel = await Channel.create({
      name: 'Test Channel',
      type: ChannelType.PUBLIC,
      createdBy: testUser1._id,
      members: [
        {
          userId: testUser1._id,
          role: ChannelRole.OWNER,
          joinedAt: new Date(),
        },
      ],
    });
  });

  describe('成员判断方法 - 无 populate', () => {
    it('isMember() 应正确判断成员身份', () => {
      expect(testChannel.isMember(testUser1._id)).toBe(true);
      expect(testChannel.isMember(testUser2._id)).toBe(false);
    });

    it('getMemberRole() 应正确返回成员角色', () => {
      expect(testChannel.getMemberRole(testUser1._id)).toBe(ChannelRole.OWNER);
      expect(testChannel.getMemberRole(testUser2._id)).toBeNull();
    });
  });

  describe('成员判断方法 - 有 populate（Bug 修复验证）', () => {
    it('isMember() 在 populate 后应正确判断成员身份', async () => {
      // 重新查询并 populate
      const populatedChannel = await Channel.findById(testChannel._id).populate('members.userId');

      expect(populatedChannel).not.toBeNull();
      expect(populatedChannel!.isMember(testUser1._id)).toBe(true);
      expect(populatedChannel!.isMember(testUser2._id)).toBe(false);
    });

    it('getMemberRole() 在 populate 后应正确返回角色', async () => {
      const populatedChannel = await Channel.findById(testChannel._id).populate('members.userId');

      expect(populatedChannel).not.toBeNull();
      expect(populatedChannel!.getMemberRole(testUser1._id)).toBe(ChannelRole.OWNER);
      expect(populatedChannel!.getMemberRole(testUser2._id)).toBeNull();
    });

    it('addMember() 在 populate 后应能检测已存在成员', async () => {
      const populatedChannel = await Channel.findById(testChannel._id).populate('members.userId');

      expect(populatedChannel).not.toBeNull();

      // 尝试添加已存在的成员
      await expect(populatedChannel!.addMember(testUser1._id)).rejects.toThrow(
        'User is already a member of this channel'
      );
    });

    it('removeMember() 在 populate 后应正确移除成员', async () => {
      // 先添加 user2
      await testChannel.addMember(testUser2._id, ChannelRole.MEMBER);

      // 重新查询并 populate
      const populatedChannel = await Channel.findById(testChannel._id).populate('members.userId');

      expect(populatedChannel).not.toBeNull();
      expect(populatedChannel!.isMember(testUser2._id)).toBe(true);

      // 移除 user2
      await populatedChannel!.removeMember(testUser2._id);

      expect(populatedChannel!.isMember(testUser2._id)).toBe(false);
    });

    it('updateMemberRole() 在 populate 后应正确更新角色', async () => {
      // 先添加 user2
      await testChannel.addMember(testUser2._id, ChannelRole.MEMBER);

      // 重新查询并 populate
      const populatedChannel = await Channel.findById(testChannel._id).populate('members.userId');

      expect(populatedChannel).not.toBeNull();
      expect(populatedChannel!.getMemberRole(testUser2._id)).toBe(ChannelRole.MEMBER);

      // 更新角色
      await populatedChannel!.updateMemberRole(testUser2._id, ChannelRole.ADMIN);

      expect(populatedChannel!.getMemberRole(testUser2._id)).toBe(ChannelRole.ADMIN);
    });
  });

  describe('成员管理业务逻辑', () => {
    it('addMember() 应正确添加新成员', async () => {
      await testChannel.addMember(testUser2._id, ChannelRole.MEMBER);

      expect(testChannel.isMember(testUser2._id)).toBe(true);
      expect(testChannel.getMemberRole(testUser2._id)).toBe(ChannelRole.MEMBER);
      expect(testChannel.memberCount).toBe(2);
    });

    it('addMember() 不应添加重复成员', async () => {
      await expect(testChannel.addMember(testUser1._id)).rejects.toThrow(
        'User is already a member of this channel'
      );
    });

    it('removeMember() 应正确移除成员', async () => {
      await testChannel.addMember(testUser2._id);
      await testChannel.removeMember(testUser2._id);

      expect(testChannel.isMember(testUser2._id)).toBe(false);
      expect(testChannel.memberCount).toBe(1);
    });

    it('removeMember() 不应移除频道所有者', async () => {
      await expect(testChannel.removeMember(testUser1._id)).rejects.toThrow(
        'Cannot remove channel owner'
      );
    });

    it('removeMember() 不应移除不存在的成员', async () => {
      await expect(testChannel.removeMember(testUser2._id)).rejects.toThrow(
        'User is not a member of this channel'
      );
    });

    it('updateMemberRole() 应正确更新角色', async () => {
      await testChannel.addMember(testUser2._id, ChannelRole.MEMBER);
      await testChannel.updateMemberRole(testUser2._id, ChannelRole.ADMIN);

      expect(testChannel.getMemberRole(testUser2._id)).toBe(ChannelRole.ADMIN);
    });

    it('updateMemberRole() 不应更新不存在成员的角色', async () => {
      await expect(testChannel.updateMemberRole(testUser2._id, ChannelRole.ADMIN)).rejects.toThrow(
        'User is not a member of this channel'
      );
    });

    it('updateMemberRole() 不应更改所有者角色', async () => {
      await expect(testChannel.updateMemberRole(testUser1._id, ChannelRole.ADMIN)).rejects.toThrow(
        'Cannot change owner role'
      );
    });
  });

  describe('虚拟字段', () => {
    it('memberCount 应正确计算成员数量', async () => {
      expect(testChannel.memberCount).toBe(1);

      await testChannel.addMember(testUser2._id);
      expect(testChannel.memberCount).toBe(2);

      await testChannel.removeMember(testUser2._id);
      expect(testChannel.memberCount).toBe(1);
    });
  });

  describe('边界情况', () => {
    it('应处理 createdBy 被 populate 的情况', async () => {
      const populatedChannel = await Channel.findById(testChannel._id).populate('createdBy');

      expect(populatedChannel).not.toBeNull();

      // 不应移除所有者
      await expect(populatedChannel!.removeMember(testUser1._id)).rejects.toThrow(
        'Cannot remove channel owner'
      );

      // 不应更改所有者角色
      await expect(
        populatedChannel!.updateMemberRole(testUser1._id, ChannelRole.ADMIN)
      ).rejects.toThrow('Cannot change owner role');
    });

    it('应处理 members.userId 和 createdBy 都被 populate 的情况', async () => {
      await testChannel.addMember(testUser2._id, ChannelRole.MEMBER);

      const fullyPopulatedChannel = await Channel.findById(testChannel._id)
        .populate('members.userId')
        .populate('createdBy');

      expect(fullyPopulatedChannel).not.toBeNull();
      expect(fullyPopulatedChannel!.isMember(testUser1._id)).toBe(true);
      expect(fullyPopulatedChannel!.isMember(testUser2._id)).toBe(true);
      expect(fullyPopulatedChannel!.getMemberRole(testUser1._id)).toBe(ChannelRole.OWNER);
      expect(fullyPopulatedChannel!.getMemberRole(testUser2._id)).toBe(ChannelRole.MEMBER);
    });
  });
});
