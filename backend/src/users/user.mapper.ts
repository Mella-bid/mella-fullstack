import { Role, User, UserProfile, UserRole } from '@prisma/client';

export type UserWithRelations = User & {
  profile: UserProfile | null;
  roles: (UserRole & { role: Role })[];
};

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  telegramUsername: string | null;
  /** A Telegram account is linked (verified by Telegram, not typed). */
  telegramLinked: boolean;
  telegramAlerts: boolean;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  roles: string[];
  avatarUrl: string | null;
  createdAt: Date;
  lastLoginAt: Date | null;
  passwordChangedAt: Date;
  mustChangePassword: boolean;
  isStaff: boolean;
  preferredLanguage: string | null;
}

/** The ONLY shape of a user that may leave the API. Never includes passwordHash. */
export function toPublicUser(u: UserWithRelations): PublicUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    telegramUsername: u.telegramId ? u.telegramUsername : null,
    telegramLinked: !!u.telegramId,
    telegramAlerts: u.telegramAlerts,
    status: u.status,
    emailVerified: !!u.emailVerifiedAt,
    phoneVerified: !!u.phoneVerifiedAt,
    roles: u.roles.map((r) => r.role.name),
    avatarUrl: u.profile?.avatarMime ? `/api/v1/profile/avatar?v=${u.profile.updatedAt.getTime()}` : null,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    passwordChangedAt: u.passwordChangedAt,
    mustChangePassword: u.mustChangePassword,
    isStaff: u.roles.some((r) => r.role.level !== 'CUSTOMER'),
    preferredLanguage: u.preferredLanguage,
  };
}
