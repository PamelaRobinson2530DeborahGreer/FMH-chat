export interface User {
  id: string;
  username: string;
  email?: string;
  avatar?: string;
  status?: string;
  lastSeen?: string;
  createdAt?: string;
}

export interface ChannelMember {
  id: string;
  name?: string;
  avatar?: string;
  role?: string;
}

export interface Channel {
  id: string;
  name: string;
  description?: string;
  visibility?: 'public' | 'private';
  tags?: string[];
  unreadCount?: number;
  memberCount?: number;
  members?: ChannelMember[];
  lastMessageAt?: string;
  role?: string | null;
  joined?: boolean;
}

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  authorName?: string;
  authorAvatar?: string;
  text: string;
  createdAt: string;
}

export interface UserSession {
  id: string;
  userAgent: string;
  ip?: string;
  current?: boolean;
  lastActive?: string;
}
