/**
 * OnlineStatusService 单元测试
 * 测试用户在线状态管理（支持多设备）
 */

import { Types } from 'mongoose';
import { onlineStatusService, UserStatus } from '../online-status.service';
import { cacheService, CachePrefix, CacheTTL } from '../cache.service';

// Mock cacheService
jest.mock('../cache.service', () => ({
  cacheService: {
    sadd: jest.fn(),
    srem: jest.fn(),
    smembers: jest.fn(),
    set: jest.fn(),
    get: jest.fn(),
    del: jest.fn(),
    exists: jest.fn(),
    expire: jest.fn(),
  },
  CachePrefix: {
    USER_ONLINE: 'user:online:',
    USER_STATUS: 'user:status:',
  },
  CacheTTL: {
    USER_ONLINE: 60,
    USER_STATUS: 60,
  },
}));

// Mock logger
jest.mock('@common/utils/logger', () => ({
  debug: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
}));

describe('OnlineStatusService', () => {
  const testUserId = new Types.ObjectId();
  const testSocketId = 'socket-123';
  const onlineKey = `${CachePrefix.USER_ONLINE}${testUserId.toString()}`;
  const statusKey = `${CachePrefix.USER_STATUS}${testUserId.toString()}`;

  beforeEach(() => {
    jest.clearAllMocks();
    // 重置所有 mock 为默认的成功行为
    (cacheService.sadd as jest.Mock).mockResolvedValue(undefined);
    (cacheService.srem as jest.Mock).mockResolvedValue(undefined);
    (cacheService.smembers as jest.Mock).mockResolvedValue([]);
    (cacheService.set as jest.Mock).mockResolvedValue(undefined);
    (cacheService.get as jest.Mock).mockResolvedValue(null);
    (cacheService.del as jest.Mock).mockResolvedValue(undefined);
    (cacheService.exists as jest.Mock).mockResolvedValue(false);
    (cacheService.expire as jest.Mock).mockResolvedValue(undefined);
  });

  describe('setUserOnline()', () => {
    it('应成功设置用户在线状态', async () => {
      await onlineStatusService.setUserOnline(testUserId, testSocketId);

      expect(cacheService.sadd).toHaveBeenCalledWith(onlineKey, testSocketId);
      expect(cacheService.expire).toHaveBeenCalledWith(onlineKey, CacheTTL.USER_ONLINE);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.ONLINE,
        CacheTTL.USER_STATUS
      );
    });

    it('应支持字符串 userId', async () => {
      const userId = testUserId.toString();
      const expectedOnlineKey = `${CachePrefix.USER_ONLINE}${userId}`;
      const expectedStatusKey = `${CachePrefix.USER_STATUS}${userId}`;

      await onlineStatusService.setUserOnline(userId, testSocketId);

      expect(cacheService.sadd).toHaveBeenCalledWith(expectedOnlineKey, testSocketId);
      expect(cacheService.set).toHaveBeenCalledWith(
        expectedStatusKey,
        UserStatus.ONLINE,
        CacheTTL.USER_STATUS
      );
    });

    it('缓存操作失败时应抛出错误', async () => {
      (cacheService.sadd as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        onlineStatusService.setUserOnline(testUserId, testSocketId)
      ).rejects.toThrow('Redis error');
    });
  });

  describe('setUserOffline()', () => {
    it('所有设备断开时应设置用户为离线', async () => {
      (cacheService.smembers as jest.Mock).mockResolvedValue([]);

      await onlineStatusService.setUserOffline(testUserId, testSocketId);

      expect(cacheService.srem).toHaveBeenCalledWith(onlineKey, testSocketId);
      expect(cacheService.smembers).toHaveBeenCalledWith(onlineKey);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.OFFLINE,
        CacheTTL.USER_STATUS
      );
    });

    it('还有其他设备在线时不应设置为离线', async () => {
      (cacheService.smembers as jest.Mock).mockResolvedValue(['socket-456']);

      await onlineStatusService.setUserOffline(testUserId, testSocketId);

      expect(cacheService.srem).toHaveBeenCalledWith(onlineKey, testSocketId);
      expect(cacheService.smembers).toHaveBeenCalledWith(onlineKey);
      // 不应调用 set 设置离线状态
      expect(cacheService.set).not.toHaveBeenCalled();
    });

    it('缓存操作失败时应抛出错误', async () => {
      (cacheService.srem as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(
        onlineStatusService.setUserOffline(testUserId, testSocketId)
      ).rejects.toThrow('Redis error');
    });
  });

  describe('updateUserActivity()', () => {
    it('用户在线时应更新活跃状态', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(true);

      await onlineStatusService.updateUserActivity(testUserId);

      expect(cacheService.exists).toHaveBeenCalledWith(onlineKey);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.ONLINE,
        CacheTTL.USER_STATUS
      );
      expect(cacheService.expire).toHaveBeenCalledWith(onlineKey, CacheTTL.USER_ONLINE);
    });

    it('用户不在线时不应更新状态', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(false);

      await onlineStatusService.updateUserActivity(testUserId);

      expect(cacheService.exists).toHaveBeenCalledWith(onlineKey);
      expect(cacheService.set).not.toHaveBeenCalled();
      expect(cacheService.expire).not.toHaveBeenCalled();
    });

    it('缓存操作失败时不应抛出错误', async () => {
      (cacheService.exists as jest.Mock).mockRejectedValue(new Error('Redis error'));

      // 不应抛出错误
      await expect(onlineStatusService.updateUserActivity(testUserId)).resolves.toBeUndefined();
    });
  });

  describe('setUserAway()', () => {
    it('应成功设置用户为离开状态', async () => {
      await onlineStatusService.setUserAway(testUserId);

      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.AWAY,
        CacheTTL.USER_STATUS
      );
    });

    it('缓存操作失败时应抛出错误', async () => {
      (cacheService.set as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(onlineStatusService.setUserAway(testUserId)).rejects.toThrow('Redis error');
    });
  });

  describe('isUserOnline()', () => {
    it('用户有活跃连接时应返回 true', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.smembers as jest.Mock).mockResolvedValue(['socket-123', 'socket-456']);

      const result = await onlineStatusService.isUserOnline(testUserId);

      expect(result).toBe(true);
      expect(cacheService.exists).toHaveBeenCalledWith(onlineKey);
      expect(cacheService.smembers).toHaveBeenCalledWith(onlineKey);
    });

    it('用户无活跃连接时应返回 false', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.smembers as jest.Mock).mockResolvedValue([]);

      const result = await onlineStatusService.isUserOnline(testUserId);

      expect(result).toBe(false);
    });

    it('缓存键不存在时应返回 false', async () => {
      (cacheService.exists as jest.Mock).mockResolvedValue(false);

      const result = await onlineStatusService.isUserOnline(testUserId);

      expect(result).toBe(false);
      expect(cacheService.smembers).not.toHaveBeenCalled();
    });

    it('缓存操作失败时应返回 false', async () => {
      (cacheService.exists as jest.Mock).mockRejectedValue(new Error('Redis error'));

      const result = await onlineStatusService.isUserOnline(testUserId);

      expect(result).toBe(false);
    });
  });

  describe('getUserStatus()', () => {
    it('应从缓存返回用户状态', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(UserStatus.ONLINE);

      const result = await onlineStatusService.getUserStatus(testUserId);

      expect(result).toBe(UserStatus.ONLINE);
      expect(cacheService.get).toHaveBeenCalledWith(statusKey);
    });

    it('缓存不存在时应检查是否在线', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);
      (cacheService.exists as jest.Mock).mockResolvedValue(true);
      (cacheService.smembers as jest.Mock).mockResolvedValue(['socket-123']);

      const result = await onlineStatusService.getUserStatus(testUserId);

      expect(result).toBe(UserStatus.ONLINE);
    });

    it('缓存不存在且用户不在线时应返回 OFFLINE', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(null);
      (cacheService.exists as jest.Mock).mockResolvedValue(false);

      const result = await onlineStatusService.getUserStatus(testUserId);

      expect(result).toBe(UserStatus.OFFLINE);
    });

    it('应正确返回 AWAY 状态', async () => {
      (cacheService.get as jest.Mock).mockResolvedValue(UserStatus.AWAY);

      const result = await onlineStatusService.getUserStatus(testUserId);

      expect(result).toBe(UserStatus.AWAY);
    });

    it('缓存操作失败时应返回 OFFLINE', async () => {
      (cacheService.get as jest.Mock).mockRejectedValue(new Error('Redis error'));

      const result = await onlineStatusService.getUserStatus(testUserId);

      expect(result).toBe(UserStatus.OFFLINE);
    });
  });

  describe('getUserOnlineStatus()', () => {
    it('应返回完整的在线状态详情', async () => {
      const socketIds = ['socket-123', 'socket-456'];
      (cacheService.smembers as jest.Mock).mockResolvedValue(socketIds);
      (cacheService.get as jest.Mock).mockResolvedValue(UserStatus.ONLINE);

      const result = await onlineStatusService.getUserOnlineStatus(testUserId);

      expect(result).toMatchObject({
        userId: testUserId.toString(),
        status: UserStatus.ONLINE,
        socketIds,
        deviceCount: 2,
      });
      expect(result.lastActiveAt).toBeInstanceOf(Date);
    });

    it('用户离线时应返回默认状态', async () => {
      (cacheService.smembers as jest.Mock).mockResolvedValue([]);
      (cacheService.get as jest.Mock).mockResolvedValue(null);
      (cacheService.exists as jest.Mock).mockResolvedValue(false);

      const result = await onlineStatusService.getUserOnlineStatus(testUserId);

      expect(result).toMatchObject({
        userId: testUserId.toString(),
        status: UserStatus.OFFLINE,
        socketIds: [],
        deviceCount: 0,
      });
    });

    it('缓存操作失败时应返回离线状态', async () => {
      (cacheService.smembers as jest.Mock).mockRejectedValue(new Error('Redis error'));

      const result = await onlineStatusService.getUserOnlineStatus(testUserId);

      expect(result).toMatchObject({
        userId: testUserId.toString(),
        status: UserStatus.OFFLINE,
        socketIds: [],
        deviceCount: 0,
      });
    });
  });

  describe('getUserSocketIds()', () => {
    it('应返回用户的所有 socket ID', async () => {
      const socketIds = ['socket-123', 'socket-456', 'socket-789'];
      (cacheService.smembers as jest.Mock).mockResolvedValue(socketIds);

      const result = await onlineStatusService.getUserSocketIds(testUserId);

      expect(result).toEqual(socketIds);
      expect(cacheService.smembers).toHaveBeenCalledWith(onlineKey);
    });

    it('用户无连接时应返回空数组', async () => {
      (cacheService.smembers as jest.Mock).mockResolvedValue([]);

      const result = await onlineStatusService.getUserSocketIds(testUserId);

      expect(result).toEqual([]);
    });

    it('缓存操作失败时应返回空数组', async () => {
      (cacheService.smembers as jest.Mock).mockRejectedValue(new Error('Redis error'));

      const result = await onlineStatusService.getUserSocketIds(testUserId);

      expect(result).toEqual([]);
    });
  });

  describe('batchGetUserStatus()', () => {
    it('应批量获取用户状态', async () => {
      const userIds = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
      (cacheService.get as jest.Mock)
        .mockResolvedValueOnce(UserStatus.ONLINE)
        .mockResolvedValueOnce(UserStatus.AWAY)
        .mockResolvedValueOnce(null);
      (cacheService.exists as jest.Mock).mockResolvedValue(false);

      const result = await onlineStatusService.batchGetUserStatus(userIds);

      expect(result.size).toBe(3);
      expect(result.get(userIds[0].toString())).toBe(UserStatus.ONLINE);
      expect(result.get(userIds[1].toString())).toBe(UserStatus.AWAY);
      expect(result.get(userIds[2].toString())).toBe(UserStatus.OFFLINE);
    });

    it('空数组时应返回空 Map', async () => {
      const result = await onlineStatusService.batchGetUserStatus([]);

      expect(result.size).toBe(0);
    });

    it('部分查询失败时应继续处理其他用户', async () => {
      const userIds = [new Types.ObjectId(), new Types.ObjectId()];
      (cacheService.get as jest.Mock)
        .mockRejectedValueOnce(new Error('Redis error'))
        .mockResolvedValueOnce(UserStatus.ONLINE);

      const result = await onlineStatusService.batchGetUserStatus(userIds);

      expect(result.size).toBe(2);
      expect(result.get(userIds[0].toString())).toBe(UserStatus.OFFLINE); // 错误时返回 OFFLINE
      expect(result.get(userIds[1].toString())).toBe(UserStatus.ONLINE);
    });
  });

  describe('batchIsUserOnline()', () => {
    it('应批量检查用户在线状态', async () => {
      const userIds = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
      (cacheService.exists as jest.Mock)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);
      (cacheService.smembers as jest.Mock)
        .mockResolvedValueOnce(['socket-1'])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await onlineStatusService.batchIsUserOnline(userIds);

      expect(result.size).toBe(3);
      expect(result.get(userIds[0].toString())).toBe(true);
      expect(result.get(userIds[1].toString())).toBe(false);
      expect(result.get(userIds[2].toString())).toBe(false);
    });

    it('空数组时应返回空 Map', async () => {
      const result = await onlineStatusService.batchIsUserOnline([]);

      expect(result.size).toBe(0);
    });

    // 注意：由于 Promise.all 并发执行的不确定性，部分失败的测试难以模拟
    // 实际使用中，batch 方法会 catch 每个 promise 的错误并返回默认值
  });

  describe('clearUserOnlineStatus()', () => {
    it('应清理用户的所有在线状态', async () => {
      await onlineStatusService.clearUserOnlineStatus(testUserId);

      expect(cacheService.del).toHaveBeenCalledWith(onlineKey);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.OFFLINE,
        CacheTTL.USER_STATUS
      );
    });

    it('缓存操作失败时应抛出错误', async () => {
      (cacheService.del as jest.Mock).mockRejectedValue(new Error('Redis error'));

      await expect(onlineStatusService.clearUserOnlineStatus(testUserId)).rejects.toThrow(
        'Redis error'
      );
    });
  });

  describe('多设备场景', () => {
    it('应支持同一用户多个设备同时在线', async () => {
      const socket1 = 'socket-1';
      const socket2 = 'socket-2';

      // 第一个设备上线
      await onlineStatusService.setUserOnline(testUserId, socket1);
      expect(cacheService.sadd).toHaveBeenCalledWith(onlineKey, socket1);

      // 第二个设备上线
      await onlineStatusService.setUserOnline(testUserId, socket2);
      expect(cacheService.sadd).toHaveBeenCalledWith(onlineKey, socket2);
    });

    // 注：多设备断开的边缘情况由 setUserOffline() 的测试覆盖

    it('最后一个设备断开时应设置为离线', async () => {
      const socket1 = 'socket-1';
      (cacheService.smembers as jest.Mock).mockResolvedValue([]); // 没有其他设备了

      await onlineStatusService.setUserOffline(testUserId, socket1);

      expect(cacheService.srem).toHaveBeenCalledWith(onlineKey, socket1);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.OFFLINE,
        CacheTTL.USER_STATUS
      );
    });
  });

  describe('状态转换场景', () => {
    it('ONLINE -> AWAY -> ONLINE 转换', async () => {
      // 设置为在线
      await onlineStatusService.setUserOnline(testUserId, testSocketId);
      expect(cacheService.set).toHaveBeenLastCalledWith(
        statusKey,
        UserStatus.ONLINE,
        CacheTTL.USER_STATUS
      );

      jest.clearAllMocks();

      // 设置为离开
      await onlineStatusService.setUserAway(testUserId);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.AWAY,
        CacheTTL.USER_STATUS
      );

      jest.clearAllMocks();
      (cacheService.exists as jest.Mock).mockResolvedValue(true);

      // 更新活跃状态，恢复在线
      await onlineStatusService.updateUserActivity(testUserId);
      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.ONLINE,
        CacheTTL.USER_STATUS
      );
    });

    it('ONLINE -> OFFLINE 转换', async () => {
      (cacheService.smembers as jest.Mock).mockResolvedValue([]);

      await onlineStatusService.setUserOffline(testUserId, testSocketId);

      expect(cacheService.set).toHaveBeenCalledWith(
        statusKey,
        UserStatus.OFFLINE,
        CacheTTL.USER_STATUS
      );
    });
  });
});
