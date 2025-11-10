import { apiFetch } from '@/api/http';
import { Channel, ChannelMember, Message, User, UserSession } from '@/types';

type ApiResponse<T> = {
  success?: boolean;
  data?: T;
};

const unwrap = <T>(payload: ApiResponse<T> | T): T => {
  if (payload && typeof payload === 'object' && 'data' in payload) {
    return (payload as ApiResponse<T>).data ?? ({} as T);
  }
  return payload as T;
};

const normalizeId = (value: unknown): string => {
  if (!value) return '';
  if (typeof value === 'string') return value;

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.$oid === 'string') return record.$oid;
    if (typeof (record as { toHexString?: () => string }).toHexString === 'function') {
      return (record as { toHexString: () => string }).toHexString();
    }
    if (typeof (record as { toString?: () => string }).toString === 'function') {
      const result = (record as { toString: () => string }).toString();
      return result === '[object Object]' ? '' : result;
    }
  }

  return '';
};

type RawRecord = Record<string, unknown>;

const mapChannelMember = (member: RawRecord): ChannelMember => {
  const userRef = (member.userId as RawRecord) ?? {};
  return {
    id: normalizeId(member.id ?? member._id ?? member.userId ?? userRef._id),
    name: (member.name ??
      member.username ??
      userRef.username ??
      member.displayName ??
      userRef.displayName ??
      '') as string,
    avatar: (member.avatar ?? userRef.avatar) as string | undefined,
    role: (member.role as string | undefined) ?? undefined
  };
};

const mapUser = (input: RawRecord): User => ({
  id: normalizeId(input.id ?? input._id),
  username: (input.username ?? input.name ?? '') as string,
  email: input.email as string | undefined,
  avatar: input.avatar as string | undefined,
  status: input.status as string | undefined,
  lastSeen: input.lastSeen as string | undefined,
  createdAt: input.createdAt as string | undefined
});

const mapChannel = (channel: RawRecord): Channel => ({
  id: normalizeId(channel.id ?? channel._id ?? channel.channelId),
  name: (channel.name as string) ?? '',
  description: channel.description as string | undefined,
  unreadCount: typeof channel.unreadCount === 'number' ? channel.unreadCount : 0,
  visibility: (channel.visibility as Channel['visibility']) ?? undefined,
  tags: Array.isArray(channel.tags) ? (channel.tags as string[]) : undefined,
  memberCount:
    typeof channel.memberCount === 'number'
      ? channel.memberCount
      : Array.isArray(channel.members)
        ? channel.members.length
        : 0,
  members: Array.isArray(channel.members)
    ? channel.members.map((member) => mapChannelMember(member as RawRecord))
    : undefined,
  lastMessageAt: channel.lastMessageAt as string | undefined,
  role: (channel.role ?? channel.userRole ?? channel.viewerRole ?? channel.memberRole) as
    | Channel['role']
    | undefined,
  joined: (channel.joined as boolean | undefined) ?? undefined
});

export async function login(
  email: string,
  password: string
): Promise<{ accessToken: string; refreshToken: string }> {
  const res = await apiFetch<
    ApiResponse<{ accessToken: string; refreshToken: string }> | {
      accessToken: string;
      refreshToken: string;
    }
  >('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    skipAuthRefresh: true
  });
  return unwrap(res);
}

export async function me(signal?: AbortSignal): Promise<User> {
  try {
    const res = await apiFetch<ApiResponse<{ user: User }> | { user: RawRecord }>('/api/auth/me', {
      signal
    });
    const { user } = unwrap(res);
    return mapUser(user as RawRecord);
  } catch (error) {
    const err = error as Error & { status?: number; unauthorized?: boolean };
    if (err?.status === 401) {
      err.unauthorized = true;
      throw err;
    }
    throw err;
  }
}

export async function listChannels(signal?: AbortSignal): Promise<Channel[]> {
  const res = await apiFetch<
    ApiResponse<{ channels: Channel[] }> | { channels: Channel[] } | Channel[]
  >('/api/channels', { signal });
  const data = unwrap(res);
  if (Array.isArray(data)) {
    return data.map(mapChannel);
  }
  return (data.channels ?? []).map(mapChannel);
}

export async function createChannel(payload: {
  name: string;
  description?: string;
  type?: string;
}): Promise<Channel> {
  const res = await apiFetch<ApiResponse<{ channel: Channel }> | { channel: Channel }>(
    '/api/channels',
    {
      method: 'POST',
      body: payload
    }
  );
  const data = unwrap(res);
  return mapChannel((data.channel ?? data) as Record<string, unknown>);
}

export async function getMessages(
  channelId: string,
  cursor?: string,
  signal?: AbortSignal
): Promise<{ items: Message[]; nextCursor?: string }> {
  const suffix = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
  const res = await apiFetch<
    | ApiResponse<{ messages: Message[]; nextCursor?: string }>
    | { messages: Message[]; nextCursor?: string }
  >(`/api/channels/${channelId}/messages${suffix}`, { signal });
  const data = unwrap(res);
  return {
    items: (data.messages ?? []) as Message[],
    nextCursor: data.nextCursor
  };
}

export async function sendMessage(channelId: string, text: string): Promise<Message> {
  const res = await apiFetch<ApiResponse<{ message: Message }> | { message: Message }>(
    `/api/messages`,
    {
      method: 'POST',
      body: { channelId, text }
    }
  );
  const data = unwrap(res);
  return data.message;
}

export async function fetchProfile(): Promise<User> {
  const res = await apiFetch<ApiResponse<{ user: User }> | { user: RawRecord }>('/api/me');
  const { user } = unwrap(res);
  return mapUser(user as RawRecord);
}

export async function updateProfile(payload: {
  username?: string;
  avatar?: string;
  avatarFile?: string;
  status?: string;
}): Promise<User> {
  const res = await apiFetch<ApiResponse<{ user: User }> | { user: RawRecord }>('/api/me', {
    method: 'PATCH',
    body: payload
  });
  const { user } = unwrap(res);
  return mapUser(user as RawRecord);
}

export async function changePassword(payload: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiFetch('/api/me/password', {
    method: 'POST',
    body: payload
  });
}

export async function listSessions(): Promise<UserSession[]> {
  const res = await apiFetch<ApiResponse<{ sessions: UserSession[] }> | { sessions: UserSession[] }>(
    '/api/me/sessions'
  );
  const data = unwrap(res);
  return data.sessions ?? [];
}

export async function revokeSession(sessionId: string): Promise<void> {
  await apiFetch(`/api/me/sessions/${sessionId}`, {
    method: 'DELETE'
  });
}

export async function discoverChannels(params: {
  query?: string;
  tag?: string;
  limit?: number;
} = {}): Promise<Channel[]> {
  const search = new URLSearchParams();
  search.set('visibility', 'public');
  if (params.query) search.set('query', params.query);
  if (params.tag) search.set('tag', params.tag);
  if (params.limit) search.set('limit', String(params.limit));
  const res = await apiFetch<
    ApiResponse<{ channels: RawRecord[] }> | { channels: RawRecord[] }
  >(`/api/channels?${search.toString()}`);
  const data = unwrap(res);
  const channels = Array.isArray(data.channels) ? data.channels : [];
  return channels.map((ch) => mapChannel(ch));
}

export async function joinChannel(channelId: string): Promise<Channel> {
  const res = await apiFetch<ApiResponse<{ channel: RawRecord }> | { channel: RawRecord }>(
    `/api/channels/${channelId}/join`,
    {
      method: 'POST'
    }
  );
  const data = unwrap(res);
  return mapChannel(data.channel as RawRecord);
}

export async function createChannelInvite(
  channelId: string,
  payload: { expiresInHours?: number; inviteeUserId?: string } = {}
): Promise<{ token: string; expiresAt: string }> {
  const res = await apiFetch<
    ApiResponse<{ invitation: { token: string; expiresAt: string } }> | {
      invitation: { token: string; expiresAt: string };
    }
  >(`/api/channels/${channelId}/invites`, {
    method: 'POST',
    body: payload
  });
  const data = unwrap(res);
  return data.invitation;
}

export async function acceptInvite(token: string): Promise<Channel> {
  const res = await apiFetch<ApiResponse<{ channel: RawRecord }> | { channel: RawRecord }>(
    `/api/invites/${token}/accept`,
    {
      method: 'POST'
    }
  );
  const data = unwrap(res);
  return mapChannel(data.channel as RawRecord);
}

export async function fetchChannelDetail(channelId: string): Promise<Channel> {
  const res = await apiFetch<ApiResponse<{ channel: RawRecord }> | { channel: RawRecord }>(
    `/api/channels/${channelId}`
  );
  const { channel } = unwrap(res);
  return mapChannel(channel);
}

export async function updateChannelInfo(
  channelId: string,
  payload: { name?: string; description?: string }
): Promise<Channel> {
  const res = await apiFetch<ApiResponse<{ channel: RawRecord }> | { channel: RawRecord }>(
    `/api/channels/${channelId}`,
    {
      method: 'PATCH',
      body: payload
    }
  );
  const { channel } = unwrap(res);
  return mapChannel(channel);
}

export async function deleteChannel(channelId: string): Promise<void> {
  await apiFetch(`/api/channels/${channelId}`, {
    method: 'DELETE'
  });
}

export async function leaveChannel(channelId: string): Promise<void> {
  await apiFetch(`/api/channels/${channelId}/leave`, {
    method: 'POST'
  });
}
