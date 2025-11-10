/**
 * CacheService 单元测试
 * 测试基础 Redis 缓存操作
 */

import { redisConnection } from '@config/database';
import { cacheService, CachePrefix, CacheTTL } from '../cache.service';

// Mock Redis 客户端
jest.mock('@config/database', () => ({
  redisConnection: {
    getClient: jest.fn(),
  },
}));

// Mock logger
jest.mock('@common/utils/logger', () => ({
  debug: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
}));

describe('CacheService', () => {
  let mockRedisClient: any;

  beforeEach(() => {
    // 创建 Mock Redis 客户端
    mockRedisClient = {
      set: jest.fn().mockResolvedValue('OK'),
      get: jest.fn().mockResolvedValue(null),
      del: jest.fn().mockResolvedValue(1),
      keys: jest.fn().mockResolvedValue([]),
      exists: jest.fn().mockResolvedValue(0),
      expire: jest.fn().mockResolvedValue(1),
      ttl: jest.fn().mockResolvedValue(-1),
      hSet: jest.fn().mockResolvedValue(1),
      hGet: jest.fn().mockResolvedValue(null),
      hGetAll: jest.fn().mockResolvedValue({}),
      hDel: jest.fn().mockResolvedValue(1),
      sAdd: jest.fn().mockResolvedValue(1),
      sRem: jest.fn().mockResolvedValue(1),
      sMembers: jest.fn().mockResolvedValue([]),
      sIsMember: jest.fn().mockResolvedValue(false),
      lPush: jest.fn().mockResolvedValue(1),
      lRange: jest.fn().mockResolvedValue([]),
      lTrim: jest.fn().mockResolvedValue('OK'),
      incr: jest.fn().mockResolvedValue(1),
      decr: jest.fn().mockResolvedValue(0),
      incrBy: jest.fn().mockResolvedValue(10),
    };

    (redisConnection.getClient as jest.Mock).mockReturnValue(mockRedisClient);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('基础字符串操作', () => {
    describe('set()', () => {
      it('应成功设置字符串缓存（无 TTL）', async () => {
        await cacheService.set('test:key', 'test-value');

        expect(mockRedisClient.set).toHaveBeenCalledWith('test:key', 'test-value');
      });

      it('应成功设置字符串缓存（带 TTL）', async () => {
        await cacheService.set('test:key', 'test-value', 60);

        expect(mockRedisClient.set).toHaveBeenCalledWith('test:key', 'test-value', {
          EX: 60,
        });
      });

      it('Redis 错误时应抛出异常', async () => {
        mockRedisClient.set.mockRejectedValue(new Error('Redis error'));

        await expect(cacheService.set('test:key', 'test-value')).rejects.toThrow(
          'Redis error'
        );
      });
    });

    describe('get()', () => {
      it('应成功获取缓存值', async () => {
        mockRedisClient.get.mockResolvedValue('test-value');

        const result = await cacheService.get('test:key');

        expect(result).toBe('test-value');
        expect(mockRedisClient.get).toHaveBeenCalledWith('test:key');
      });

      it('缓存不存在时应返回 null', async () => {
        mockRedisClient.get.mockResolvedValue(null);

        const result = await cacheService.get('nonexistent');

        expect(result).toBeNull();
      });

      it('Redis 错误时应返回 null', async () => {
        mockRedisClient.get.mockRejectedValue(new Error('Redis error'));

        const result = await cacheService.get('test:key');

        expect(result).toBeNull();
      });
    });

    describe('del()', () => {
      it('应成功删除缓存', async () => {
        await cacheService.del('test:key');

        expect(mockRedisClient.del).toHaveBeenCalledWith('test:key');
      });

      it('Redis 错误时应抛出异常', async () => {
        mockRedisClient.del.mockRejectedValue(new Error('Redis error'));

        await expect(cacheService.del('test:key')).rejects.toThrow('Redis error');
      });
    });
  });

  describe('对象序列化操作', () => {
    const testObject = { id: 1, name: 'test', active: true };

    describe('setObject()', () => {
      it('应成功序列化并存储对象', async () => {
        await cacheService.setObject('test:obj', testObject, 60);

        expect(mockRedisClient.set).toHaveBeenCalledWith(
          'test:obj',
          JSON.stringify(testObject),
          { EX: 60 }
        );
      });

      it('应处理复杂嵌套对象', async () => {
        const complexObject = {
          users: [{ id: 1 }, { id: 2 }],
          meta: { count: 2 },
        };

        await cacheService.setObject('test:complex', complexObject);

        expect(mockRedisClient.set).toHaveBeenCalledWith(
          'test:complex',
          JSON.stringify(complexObject)
        );
      });
    });

    describe('getObject()', () => {
      it('应成功反序列化对象', async () => {
        mockRedisClient.get.mockResolvedValue(JSON.stringify(testObject));

        const result = await cacheService.getObject<typeof testObject>('test:obj');

        expect(result).toEqual(testObject);
      });

      it('缓存不存在时应返回 null', async () => {
        mockRedisClient.get.mockResolvedValue(null);

        const result = await cacheService.getObject('nonexistent');

        expect(result).toBeNull();
      });

      it('JSON 解析错误时应返回 null', async () => {
        mockRedisClient.get.mockResolvedValue('invalid-json{');

        const result = await cacheService.getObject('test:obj');

        expect(result).toBeNull();
      });
    });
  });

  describe('模式匹配操作', () => {
    describe('delPattern()', () => {
      it('应成功删除匹配的键', async () => {
        const keys = ['user:1', 'user:2', 'user:3'];
        mockRedisClient.keys.mockResolvedValue(keys);

        await cacheService.delPattern('user:*');

        expect(mockRedisClient.keys).toHaveBeenCalledWith('user:*');
        expect(mockRedisClient.del).toHaveBeenCalledWith(keys);
      });

      it('没有匹配键时不应调用 del', async () => {
        mockRedisClient.keys.mockResolvedValue([]);

        await cacheService.delPattern('nonexistent:*');

        expect(mockRedisClient.del).not.toHaveBeenCalled();
      });

      it('Redis 错误时应抛出异常', async () => {
        mockRedisClient.keys.mockRejectedValue(new Error('Redis error'));

        await expect(cacheService.delPattern('test:*')).rejects.toThrow('Redis error');
      });
    });
  });

  describe('键存在性检查', () => {
    describe('exists()', () => {
      it('键存在时应返回 true', async () => {
        mockRedisClient.exists.mockResolvedValue(1);

        const result = await cacheService.exists('test:key');

        expect(result).toBe(true);
        expect(mockRedisClient.exists).toHaveBeenCalledWith('test:key');
      });

      it('键不存在时应返回 false', async () => {
        mockRedisClient.exists.mockResolvedValue(0);

        const result = await cacheService.exists('nonexistent');

        expect(result).toBe(false);
      });

      it('Redis 错误时应返回 false', async () => {
        mockRedisClient.exists.mockRejectedValue(new Error('Redis error'));

        const result = await cacheService.exists('test:key');

        expect(result).toBe(false);
      });
    });
  });

  describe('过期时间操作', () => {
    describe('expire()', () => {
      it('应成功设置过期时间', async () => {
        await cacheService.expire('test:key', 3600);

        expect(mockRedisClient.expire).toHaveBeenCalledWith('test:key', 3600);
      });

      it('Redis 错误时应抛出异常', async () => {
        mockRedisClient.expire.mockRejectedValue(new Error('Redis error'));

        await expect(cacheService.expire('test:key', 60)).rejects.toThrow('Redis error');
      });
    });

    describe('ttl()', () => {
      it('应返回剩余过期时间', async () => {
        mockRedisClient.ttl.mockResolvedValue(120);

        const result = await cacheService.ttl('test:key');

        expect(result).toBe(120);
        expect(mockRedisClient.ttl).toHaveBeenCalledWith('test:key');
      });

      it('键不存在时应返回 -2', async () => {
        mockRedisClient.ttl.mockResolvedValue(-2);

        const result = await cacheService.ttl('nonexistent');

        expect(result).toBe(-2);
      });

      it('键无过期时间时应返回 -1', async () => {
        mockRedisClient.ttl.mockResolvedValue(-1);

        const result = await cacheService.ttl('permanent:key');

        expect(result).toBe(-1);
      });

      it('Redis 错误时应返回 -1', async () => {
        mockRedisClient.ttl.mockRejectedValue(new Error('Redis error'));

        const result = await cacheService.ttl('test:key');

        expect(result).toBe(-1);
      });
    });
  });

  describe('Hash 操作', () => {
    describe('hset()', () => {
      it('应成功设置哈希字段', async () => {
        await cacheService.hset('user:1', 'name', 'John');

        expect(mockRedisClient.hSet).toHaveBeenCalledWith('user:1', 'name', 'John');
      });
    });

    describe('hget()', () => {
      it('应成功获取哈希字段', async () => {
        mockRedisClient.hGet.mockResolvedValue('John');

        const result = await cacheService.hget('user:1', 'name');

        expect(result).toBe('John');
        expect(mockRedisClient.hGet).toHaveBeenCalledWith('user:1', 'name');
      });

      it('字段不存在时应返回 undefined', async () => {
        mockRedisClient.hGet.mockResolvedValue(undefined);

        const result = await cacheService.hget('user:1', 'nonexistent');

        expect(result).toBeUndefined();
      });
    });

    describe('hgetall()', () => {
      it('应成功获取所有哈希字段', async () => {
        const userData = { name: 'John', age: '30' };
        mockRedisClient.hGetAll.mockResolvedValue(userData);

        const result = await cacheService.hgetall('user:1');

        expect(result).toEqual(userData);
        expect(mockRedisClient.hGetAll).toHaveBeenCalledWith('user:1');
      });

      it('哈希不存在时应返回空对象', async () => {
        mockRedisClient.hGetAll.mockResolvedValue({});

        const result = await cacheService.hgetall('nonexistent');

        expect(result).toEqual({});
      });
    });

    describe('hdel()', () => {
      it('应成功删除哈希字段', async () => {
        await cacheService.hdel('user:1', 'name');

        expect(mockRedisClient.hDel).toHaveBeenCalledWith('user:1', 'name');
      });
    });
  });

  describe('Set 操作', () => {
    describe('sadd()', () => {
      it('应成功添加集合成员', async () => {
        await cacheService.sadd('online:users', 'user:1');

        expect(mockRedisClient.sAdd).toHaveBeenCalledWith('online:users', 'user:1');
      });
    });

    describe('srem()', () => {
      it('应成功移除集合成员', async () => {
        await cacheService.srem('online:users', 'user:1');

        expect(mockRedisClient.sRem).toHaveBeenCalledWith('online:users', 'user:1');
      });
    });

    describe('smembers()', () => {
      it('应成功获取所有集合成员', async () => {
        mockRedisClient.sMembers.mockResolvedValue(['user:1', 'user:2']);

        const result = await cacheService.smembers('online:users');

        expect(result).toEqual(['user:1', 'user:2']);
        expect(mockRedisClient.sMembers).toHaveBeenCalledWith('online:users');
      });

      it('集合为空时应返回空数组', async () => {
        mockRedisClient.sMembers.mockResolvedValue([]);

        const result = await cacheService.smembers('empty:set');

        expect(result).toEqual([]);
      });
    });

    describe('sismember()', () => {
      it('成员存在时应返回 true', async () => {
        mockRedisClient.sIsMember.mockResolvedValue(true);

        const result = await cacheService.sismember('online:users', 'user:1');

        expect(result).toBe(true);
      });

      it('成员不存在时应返回 false', async () => {
        mockRedisClient.sIsMember.mockResolvedValue(false);

        const result = await cacheService.sismember('online:users', 'user:999');

        expect(result).toBe(false);
      });
    });
  });

  describe('List 操作', () => {
    describe('lpush()', () => {
      it('应成功推入列表元素', async () => {
        await cacheService.lpush('messages:channel:1', 'msg1');

        expect(mockRedisClient.lPush).toHaveBeenCalledWith('messages:channel:1', 'msg1');
      });
    });

    describe('lrange()', () => {
      it('应成功获取列表范围', async () => {
        mockRedisClient.lRange.mockResolvedValue(['msg3', 'msg2', 'msg1']);

        const result = await cacheService.lrange('messages:channel:1', 0, 2);

        expect(result).toEqual(['msg3', 'msg2', 'msg1']);
        expect(mockRedisClient.lRange).toHaveBeenCalledWith('messages:channel:1', 0, 2);
      });

      it('列表为空时应返回空数组', async () => {
        mockRedisClient.lRange.mockResolvedValue([]);

        const result = await cacheService.lrange('empty:list', 0, -1);

        expect(result).toEqual([]);
      });
    });

    describe('ltrim()', () => {
      it('应成功修剪列表', async () => {
        await cacheService.ltrim('messages:channel:1', 0, 99);

        expect(mockRedisClient.lTrim).toHaveBeenCalledWith('messages:channel:1', 0, 99);
      });
    });
  });

  describe('计数器操作', () => {
    describe('incr()', () => {
      it('应成功递增计数器', async () => {
        mockRedisClient.incr.mockResolvedValue(5);

        const result = await cacheService.incr('counter:visits');

        expect(result).toBe(5);
        expect(mockRedisClient.incr).toHaveBeenCalledWith('counter:visits');
      });
    });

    describe('decr()', () => {
      it('应成功递减计数器', async () => {
        mockRedisClient.decr.mockResolvedValue(3);

        const result = await cacheService.decr('counter:visits');

        expect(result).toBe(3);
        expect(mockRedisClient.decr).toHaveBeenCalledWith('counter:visits');
      });
    });

    describe('incrBy()', () => {
      it('应成功按指定值递增', async () => {
        mockRedisClient.incrBy.mockResolvedValue(15);

        const result = await cacheService.incrBy('counter:visits', 5);

        expect(result).toBe(15);
        expect(mockRedisClient.incrBy).toHaveBeenCalledWith('counter:visits', 5);
      });
    });
  });

  describe('缓存前缀常量', () => {
    it('应定义所有必要的缓存前缀', () => {
      expect(CachePrefix.USER_ONLINE).toBe('user:online:');
      expect(CachePrefix.USER_STATUS).toBe('user:status:');
      expect(CachePrefix.CHANNEL_INFO).toBe('channel:info:');
      expect(CachePrefix.CHANNEL_MEMBERS).toBe('channel:members:');
      expect(CachePrefix.USER_ROLE).toBe('user:role:');
      expect(CachePrefix.UNREAD_COUNT).toBe('unread:count:');
      expect(CachePrefix.PUBLIC_CHANNELS).toBe('channels:public');
      expect(CachePrefix.RECENT_MESSAGES).toBe('channel:messages:');
      expect(CachePrefix.SESSION).toBe('session:');
      expect(CachePrefix.BLACKLIST).toBe('session:blacklist:');
    });
  });

  describe('TTL 配置常量', () => {
    it('应定义所有必要的 TTL 配置', () => {
      expect(CacheTTL.USER_ONLINE).toBe(60);
      expect(CacheTTL.USER_STATUS).toBe(60);
      expect(CacheTTL.CHANNEL_INFO).toBe(900);
      expect(CacheTTL.CHANNEL_MEMBERS).toBe(300);
      expect(CacheTTL.USER_ROLE).toBe(900);
      expect(CacheTTL.UNREAD_COUNT).toBe(300);
      expect(CacheTTL.PUBLIC_CHANNELS).toBe(600);
      expect(CacheTTL.RECENT_MESSAGES).toBe(60);
      expect(CacheTTL.SESSION).toBe(1800);
    });
  });
});
