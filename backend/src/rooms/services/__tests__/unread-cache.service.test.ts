/**
 * UnreadCacheService 单元测试
 * 测试未读消息计数缓存功能
 */

import { Types } from 'mongoose';
import { unreadCacheService } from '../unread-cache.service';
import { cacheService, CachePrefix, CacheTTL } from '@common/services/cache.service';
import Channel from '@models/Channel';

// Mock cacheService
jest.mock('@common/services/cache.service', () => ({
  cacheService: {
    set: jest.fn(),
    get: jest.fn(),
    del: jest.fn(),
    exists: jest.fn(),
    expire: jest.fn(),
    incrBy: jest.fn(),
    delPattern: jest.fn(),
  },
  CachePrefix: {
    UNREAD_COUNT: 'unread:count:',
  },
  CacheTTL: {
    UNREAD_COUNT: 300,
  },
}));

// Mock Channel model
jest.mock('@models/Channel');

// Mock logger
jest.mock('@common/utils/logger', () => ({
  debug: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
}));

describe('UnreadCacheService', () => {
  const testUserId = new Types.ObjectId();
  const testChannelId = new Types.ObjectId();
  const unreadKey = `${CachePrefix.UNREAD_COUNT}${testChannelId.toString()}:${testUserId.toString()}`;

  beforeEach(() => {
    jest.clearAllMocks();
    // 重置所有 mock 为默认行为
    (cacheService.set as jest.Mock).mockResolvedValue(undefined);
    (cacheService.get as jest.Mock).mockResolvedValue(null);
    (cacheService.del as jest.Mock).mockResolvedValue(undefined);
    (cacheService.exists as jest.Mock).mockResolvedValue(false);
    (cacheService.expire as jest.Mock).mockResolvedValue(undefined);
    (cacheService.incrBy as jest.Mock).mockResolvedValue(1);
    (cacheService.delPattern as jest.Mock).mockResolvedValue(undefined);
  });

  describe('cacheUnreadCount()', () => {
    it('应成功缓存未读消息计数', async () => {
      await unreadCacheService.cacheUnreadCount(testChannelId, testUserId, 5);

      expect(cacheService.set).toHaveBeenCalledWith(unreadKey, '5', CacheTTL.UNREAD_COUNT);
    });

    it('应支持字符串类型的 ID', async () => {
      const channelId = testChannelId.toString();
      const userId = testUserId.toString();
      const key = `${CachePrefix.UNREAD_COUNT}${channelId}:${userId}`;

      await unreadCacheService.cacheUnreadCount(channelId, userId, 10);

      expect(cacheService.set).toHaveBeenCalledWith(key, '10', CacheTTL.UNREAD_COUNT);
    });

    it('缓存失败时不应抛出错误', async () => {
      (cacheService.set as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        unreadCacheService.cacheUnreadCount(testChannelId, testUserId, 5)
      ).resolves.toBeUndefined();
    });
  });

  describe('getUnreadCount()', () => {
    it('缓存命中时应从缓存返回', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue('10');

      const result = await unreadCacheService.getUnreadCount(testChannelId, testUserId);

      expect(result).toBe(10);
      expect(cacheService.get).toHaveBeenCalledWith(unreadKey);
      expect(Channel.findById).not.toHaveBeenCalled();
    });

    it('缓存未命中时应从数据库加载', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);

      const mockChannel = {
        _id: testChannelId,
        members: [
          {
            userId: testUserId,
            unreadCount: 7,
          },
        ],
      };
      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockChannel),
      });

      const result = await unreadCacheService.getUnreadCount(testChannelId, testUserId);

      expect(result).toBe(7);
      expect(Channel.findById).toHaveBeenCalledWith(testChannelId);
      // 应异步缓存结果
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(cacheService.set).toHaveBeenCalledWith(unreadKey, '7', CacheTTL.UNREAD_COUNT);
    });

    it('频道不存在时应返回 0', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);
      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });

      const result = await unreadCacheService.getUnreadCount(testChannelId, testUserId);

      expect(result).toBe(0);
    });

    it('用户不是频道成员时应返回 0', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);

      const mockChannel = {
        _id: testChannelId,
        members: [
          {
            userId: new Types.ObjectId(), // 不同的用户
            unreadCount: 5,
          },
        ],
      };
      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockChannel),
      });

      const result = await unreadCacheService.getUnreadCount(testChannelId, testUserId);

      expect(result).toBe(0);
    });

    it('数据库查询失败时应返回 0', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);
      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockRejectedValue(new Error('DB error')),
      });

      const result = await unreadCacheService.getUnreadCount(testChannelId, testUserId);

      expect(result).toBe(0);
    });
  });

  describe('incrementUnreadCount()', () => {
    it('缓存存在时应直接递增', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.incrBy as jest.Mock).mockResolvedValue(6);

      const result = await unreadCacheService.incrementUnreadCount(
        testChannelId,
        testUserId,
        1
      );

      expect(result).toBe(6);
      expect(cacheService.incrBy).toHaveBeenCalledWith(unreadKey, 1);
      expect(cacheService.expire).toHaveBeenCalledWith(unreadKey, CacheTTL.UNREAD_COUNT);
    });

    it('缓存不存在时应从数据库加载后递增', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(false);
      (cacheService.get as jest.Mock).mockResolvedValue(null);

      const mockChannel = {
        _id: testChannelId,
        members: [
          {
            userId: testUserId,
            unreadCount: 5,
          },
        ],
      };
      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockChannel),
      });

      const result = await unreadCacheService.incrementUnreadCount(
        testChannelId,
        testUserId,
        2
      );

      expect(result).toBe(7); // 5 + 2
      expect(cacheService.set).toHaveBeenCalledWith(unreadKey, '7', CacheTTL.UNREAD_COUNT);
    });

    it('应支持自定义增量', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.incrBy as jest.Mock).mockResolvedValue(15);

      const result = await unreadCacheService.incrementUnreadCount(
        testChannelId,
        testUserId,
        10
      );

      expect(result).toBe(15);
      expect(cacheService.incrBy).toHaveBeenCalledWith(unreadKey, 10);
    });

    it('操作失败时应返回 0', async () => {
      (cacheService.exists as jest.Mock).mockRejectedValue(new Error('Redis error'));

      const result = await unreadCacheService.incrementUnreadCount(
        testChannelId,
        testUserId
      );

      expect(result).toBe(0);
    });
  });

  describe('resetUnreadCount()', () => {
    it('应成功重置未读计数', async () => {
      await unreadCacheService.resetUnreadCount(testChannelId, testUserId);

      expect(cacheService.set).toHaveBeenCalledWith(unreadKey, '0', CacheTTL.UNREAD_COUNT);
    });

    it('操作失败时不应抛出错误', async () => {
      (cacheService.set as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        unreadCacheService.resetUnreadCount(testChannelId, testUserId)
      ).resolves.toBeUndefined();
    });
  });

  describe('batchGetUnreadCounts()', () => {
    it('应批量获取多个频道的未读数', async () => {
      const channel1 = new Types.ObjectId();
      const channel2 = new Types.ObjectId();
      const channel3 = new Types.ObjectId();
      const channelIds = [channel1, channel2, channel3];

      (cacheService.get as jest.Mock)
        .mockResolvedValueOnce('5')
        .mockResolvedValueOnce('10')
        .mockResolvedValueOnce('0');

      const result = await unreadCacheService.batchGetUnreadCounts(testUserId, channelIds);

      expect(result.size).toBe(3);
      expect(result.get(channel1.toString())).toBe(5);
      expect(result.get(channel2.toString())).toBe(10);
      expect(result.get(channel3.toString())).toBe(0);
    });

    it('空数组时应返回空 Map', async () => {
      const result = await unreadCacheService.batchGetUnreadCounts(testUserId, []);

      expect(result.size).toBe(0);
    });

    it('部分查询失败时应继续处理其他频道', async () => {
      const channel1 = new Types.ObjectId();
      const channel2 = new Types.ObjectId();

      (cacheService.get as jest.Mock)
        .mockRejectedValueOnce(new Error('Redis error'))
        .mockResolvedValueOnce('5');

      (Channel.findById as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(null),
      });

      const result = await unreadCacheService.batchGetUnreadCounts(testUserId, [
        channel1,
        channel2,
      ]);

      expect(result.size).toBe(2);
      expect(result.get(channel1.toString())).toBe(0); // 失败返回 0
      expect(result.get(channel2.toString())).toBe(5);
    });
  });

  describe('batchIncrementUnreadCount()', () => {
    it('应批量增加多个用户的未读数', async () => {
      const user1 = new Types.ObjectId();
      const user2 = new Types.ObjectId();
      const user3 = new Types.ObjectId();

      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.incrBy as jest.Mock).mockResolvedValue(1);

      await unreadCacheService.batchIncrementUnreadCount(testChannelId, [
        user1,
        user2,
        user3,
      ]);

      expect(cacheService.incrBy).toHaveBeenCalledTimes(3);
    });

    it('应支持自定义增量', async () => {
      const user1 = new Types.ObjectId();

      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.incrBy as jest.Mock).mockResolvedValue(5);

      await unreadCacheService.batchIncrementUnreadCount(testChannelId, [user1], 5);

      expect(cacheService.incrBy).toHaveBeenCalledWith(expect.any(String), 5);
    });

    it('空数组时不应调用任何缓存操作', async () => {
      await unreadCacheService.batchIncrementUnreadCount(testChannelId, []);

      expect(cacheService.incrBy).not.toHaveBeenCalled();
    });

    it('部分增量失败时不应影响其他用户', async () => {
      const user1 = new Types.ObjectId();
      const user2 = new Types.ObjectId();

      let callCount = 0;
      (cacheService.exists as jest.Mock).mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.reject(new Error('Redis error'));
        }
        return Promise.resolve(true);
      });

      (cacheService.incrBy as jest.Mock).mockResolvedValue(1);

      await unreadCacheService.batchIncrementUnreadCount(testChannelId, [user1, user2]);

      // 第二个用户的操作应该成功
      expect(cacheService.incrBy).toHaveBeenCalled();
    });
  });

  describe('getTotalUnreadCount()', () => {
    it('应计算用户所有频道的总未读数', async () => {
      const mockChannels = [
        {
          _id: new Types.ObjectId(),
          members: [
            { userId: testUserId, unreadCount: 5 },
            { userId: new Types.ObjectId(), unreadCount: 3 },
          ],
        },
        {
          _id: new Types.ObjectId(),
          members: [
            { userId: testUserId, unreadCount: 10 },
            { userId: new Types.ObjectId(), unreadCount: 2 },
          ],
        },
        {
          _id: new Types.ObjectId(),
          members: [{ userId: testUserId, unreadCount: 0 }],
        },
      ];

      (Channel.find as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue(mockChannels),
      });

      const result = await unreadCacheService.getTotalUnreadCount(testUserId);

      expect(result).toBe(15); // 5 + 10 + 0
      expect(Channel.find).toHaveBeenCalledWith({ 'members.userId': testUserId });
    });

    it('用户没有频道时应返回 0', async () => {
      (Channel.find as jest.Mock).mockReturnValue({
        lean: jest.fn().mockResolvedValue([]),
      });

      const result = await unreadCacheService.getTotalUnreadCount(testUserId);

      expect(result).toBe(0);
    });

    it('数据库查询失败时应返回 0', async () => {
      (Channel.find as jest.Mock).mockReturnValue({
        lean: jest.fn().mockRejectedValue(new Error('DB error')),
      });

      const result = await unreadCacheService.getTotalUnreadCount(testUserId);

      expect(result).toBe(0);
    });
  });

  describe('invalidateUnreadCount()', () => {
    it('应使单个频道的未读计数缓存失效', async () => {
      await unreadCacheService.invalidateUnreadCount(testChannelId, testUserId);

      expect(cacheService.del).toHaveBeenCalledWith(unreadKey);
    });

    it('操作失败时不应抛出错误', async () => {
      (cacheService.del as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        unreadCacheService.invalidateUnreadCount(testChannelId, testUserId)
      ).resolves.toBeUndefined();
    });
  });

  describe('invalidateAllUserUnreadCounts()', () => {
    it('应使用户所有频道的未读计数缓存失效', async () => {
      const expectedPattern = `${CachePrefix.UNREAD_COUNT}*:${testUserId.toString()}`;

      await unreadCacheService.invalidateAllUserUnreadCounts(testUserId);

      expect(cacheService.delPattern).toHaveBeenCalledWith(expectedPattern);
    });

    it('操作失败时不应抛出错误', async () => {
      (cacheService.delPattern as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        unreadCacheService.invalidateAllUserUnreadCounts(testUserId)
      ).resolves.toBeUndefined();
    });
  });

  describe('syncUnreadCountToDatabase()', () => {
    it('应将缓存同步到数据库', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue('15');
      (Channel.updateOne as jest.Mock).mockResolvedValue({ modifiedCount: 1 });

      await unreadCacheService.syncUnreadCountToDatabase(testChannelId, testUserId);

      expect(cacheService.get).toHaveBeenCalledWith(unreadKey);
      expect(Channel.updateOne).toHaveBeenCalledWith(
        { _id: testChannelId, 'members.userId': testUserId },
        { $set: { 'members.$.unreadCount': 15 } }
      );
    });

    it('缓存不存在时不应更新数据库', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);

      await unreadCacheService.syncUnreadCountToDatabase(testChannelId, testUserId);

      expect(Channel.updateOne).not.toHaveBeenCalled();
    });

    it('数据库更新失败时应抛出错误', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue('10');
      (Channel.updateOne as jest.Mock).mockRejectedValue(new Error('DB error'));

      await expect(
        unreadCacheService.syncUnreadCountToDatabase(testChannelId, testUserId)
      ).rejects.toThrow('DB error');
    });
  });

  describe('缓存键生成', () => {
    it('应生成正确格式的缓存键', async () => {
      const channelId = '64a1b2c3d4e5f6';
      const userId = '64a1b2c3d4e5f7';

      await unreadCacheService.cacheUnreadCount(channelId, userId, 5);

      expect(cacheService.set).toHaveBeenCalledWith(
        `${CachePrefix.UNREAD_COUNT}${channelId}:${userId}`,
        '5',
        CacheTTL.UNREAD_COUNT
      );
    });
  });
});
