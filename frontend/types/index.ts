export interface User {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  telegramUsername: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  avatarUrl: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  passwordChangedAt: string;
  mustChangePassword?: boolean;
  /** Holds a staff, admin or super admin role (opens the admin workspace). */
  isStaff?: boolean;
  /** Language the person chose (en, am, ti, om); null until they pick one. */
  preferredLanguage?: string | null;
}

export interface SessionInfo {
  id: string;
  deviceLabel: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  rememberMe: boolean;
  current: boolean;
}

export interface NotificationItem {
  id: string;
  type: 'WELCOME' | 'SECURITY' | 'ACCOUNT' | 'SYSTEM' | 'AUCTION' | 'PAYMENT' | 'REFUND';
  title: string;
  body: string;
  /** Translation key (notifications.<key>) and its values; null for older notifications. */
  messageKey?: string | null;
  messageParams?: Record<string, string | number | null> | null;
  readAt: string | null;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  action: string;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface NotificationPage extends Page<NotificationItem> {
  unreadCount: number;
}
