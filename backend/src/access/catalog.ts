/**
 * The single source of truth for what can be done in the admin workspace.
 *
 * Access model (enforced in AccessService / GovernanceService):
 *  - What someone can do is decided ONLY by permissions: role permissions ∪ department permissions ∪
 *    individual grants, minus individual denials. Departments are organisational groups that carry a
 *    bundle of permissions; they are not security boundaries.
 *  - Domains only group permissions for display. A department can hold any delegable permission.
 *  - SYSTEM_ONLY permissions exist only on the SUPER_ADMIN role and can never be granted.
 *  - Delegation ceiling: an ADMIN can grant, deny or bundle only permissions outside
 *    SUPER_ADMIN_DELEGATION; only a SUPER_ADMIN can hand those out. Staff can delegate nothing.
 *  - You can only change the access of accounts below your own tier (a super admin may manage
 *    other super admins), and never your own.
 *  - CONFLICTING pairs may not be held by the same person, whatever the source of each grant.
 *  - Nobody receives hands-on money permissions through a system role: verifying payments and
 *    approving, transferring or confirming refunds are always delegated explicitly.
 */

export type Domain = 'system' | 'auctions' | 'registration' | 'finance' | 'refunds' | 'support' | 'reports' | 'operations';

export interface PermissionDef {
  key: string;
  domain: Domain;
  description: string;
  sensitive?: boolean;
}

export const PERMISSIONS: PermissionDef[] = [
  // governance
  { key: 'admin.access', domain: 'system', description: 'Open the admin workspace' },
  { key: 'staff.read', domain: 'system', description: 'View staff members and their access' },
  { key: 'staff.manage', domain: 'system', description: 'Create, suspend and reactivate staff accounts below your tier', sensitive: true },
  { key: 'roles.manage', domain: 'system', description: 'Create custom roles, appoint admins and change anyone’s tier', sensitive: true },
  { key: 'permissions.manage', domain: 'system', description: 'Grant, deny and revoke permissions for staff and departments within your authority', sensitive: true },
  { key: 'departments.manage', domain: 'system', description: 'Create, edit and delete departments and manage their membership', sensitive: true },
  { key: 'settings.manage', domain: 'system', description: 'Change platform settings such as Telebirr payment instructions', sensitive: true },
  { key: 'audit.read', domain: 'system', description: 'Read the administrative audit trail' },
  // four-eyes approvals & tasks
  { key: 'approvals.auctions', domain: 'operations', description: 'Decide auction cancellations and bid voids requested by others', sensitive: true },
  { key: 'approvals.finance', domain: 'operations', description: 'Decide requests to reopen verified or rejected payments', sensitive: true },
  { key: 'tasks.read', domain: 'operations', description: 'View every task, its assignment and its full history' },
  { key: 'tasks.manage', domain: 'operations', description: 'Create, assign and reassign tasks to any staff member or department' },
  // auctions
  { key: 'auctions.read', domain: 'auctions', description: 'View all auctions, including drafts' },
  { key: 'auctions.create', domain: 'auctions', description: 'Create auction drafts' },
  { key: 'auctions.edit', domain: 'auctions', description: 'Edit auction details and photos' },
  { key: 'auctions.publish', domain: 'auctions', description: 'Approve and publish auctions and open bidding' },
  { key: 'auctions.control', domain: 'auctions', description: 'Pause, resume and close auctions' },
  { key: 'auctions.cancel', domain: 'auctions', description: 'Request auction cancellation (needs a second approver once people are registered)' },
  { key: 'auctions.results', domain: 'auctions', description: 'Finalise auction results and confirm winners' },
  { key: 'categories.manage', domain: 'auctions', description: 'Manage auction categories' },
  { key: 'bids.read', domain: 'auctions', description: 'Monitor live bids and full bidding history' },
  { key: 'bids.void', domain: 'auctions', description: 'Request that a bid be voided (needs a second approver)' },
  // customer registration & verification
  { key: 'customers.read', domain: 'registration', description: 'View customer accounts' },
  { key: 'customers.manage', domain: 'registration', description: 'Suspend and reactivate customer accounts', sensitive: true },
  { key: 'registrations.read', domain: 'registration', description: 'View auction registrations' },
  { key: 'registrations.approve', domain: 'registration', description: 'Approve or reject bidding eligibility after payment verification' },
  // finance
  { key: 'payments.read', domain: 'finance', description: 'View submitted Telebirr payments' },
  { key: 'payments.verify', domain: 'finance', description: 'Check Telebirr payments against the statement: claim, release and request information', sensitive: true },
  { key: 'payments.approve', domain: 'finance', description: 'Approve a Telebirr payment you are verifying', sensitive: true },
  { key: 'payments.reject', domain: 'finance', description: 'Reject a Telebirr payment you are verifying', sensitive: true },
  { key: 'payments.assign', domain: 'finance', description: 'Assign payment verifications to colleagues' },
  { key: 'payments.reopen', domain: 'finance', description: 'Request that a decided payment be reopened (needs a second approver)' },
  // refunds
  { key: 'refunds.read', domain: 'refunds', description: 'View refund requests' },
  { key: 'refunds.create', domain: 'refunds', description: 'Open a refund on behalf of a customer' },
  { key: 'refunds.review', domain: 'refunds', description: 'Review refund requests and recommend an amount' },
  { key: 'refunds.approve', domain: 'refunds', description: 'Approve or reject reviewed refunds', sensitive: true },
  { key: 'refunds.process', domain: 'refunds', description: 'Transfer approved refunds through Telebirr and record the transfer', sensitive: true },
  { key: 'refunds.verify_transfer', domain: 'refunds', description: 'Confirm a recorded refund transfer and mark it completed', sensitive: true },
  // support
  { key: 'disputes.read', domain: 'support', description: 'View bidding disputes' },
  { key: 'disputes.manage', domain: 'support', description: 'Investigate and resolve bidding disputes' },
  { key: 'announcements.manage', domain: 'support', description: 'Publish, edit and remove the site-wide announcement banner', sensitive: true },
  // reports
  { key: 'reports.read', domain: 'reports', description: 'View dashboards, financial summaries and exports' },
];

export const PERMISSION_KEYS = new Set(PERMISSIONS.map((p) => p.key));
export const PERMISSION_BY_KEY = new Map(PERMISSIONS.map((p) => [p.key, p]));

/** Lives on the SUPER_ADMIN role only: never granted directly, to a department or to a custom role. */
export const SYSTEM_ONLY = new Set(['roles.manage']);

/** Governance powers only a super admin may delegate (an admin may hold some of them, but cannot pass them on). */
export const SUPER_ADMIN_DELEGATION = new Set(['staff.manage', 'permissions.manage', 'departments.manage', 'settings.manage', 'audit.read']);

/** Hands-on money permissions: never part of a system role, always delegated to a named person or department. */
export const MONEY_HANDLING = new Set(['payments.verify', 'payments.approve', 'payments.reject', 'refunds.approve', 'refunds.process', 'refunds.verify_transfer']);

/**
 * Permissions that are only useful together. Granting a key also grants everything it requires
 * (transitively); removing or denying a key also removes everything that depends on it.
 */
export const REQUIRES: Record<string, string[]> = {
  'staff.manage': ['staff.read'],
  'permissions.manage': ['staff.read'],
  'departments.manage': ['staff.read'],
  'tasks.manage': ['tasks.read'],
  'auctions.create': ['auctions.read'],
  'auctions.edit': ['auctions.read'],
  'auctions.publish': ['auctions.read'],
  'auctions.control': ['auctions.read'],
  'auctions.cancel': ['auctions.read'],
  'auctions.results': ['auctions.read', 'bids.read'],
  'categories.manage': ['auctions.read'],
  'bids.read': ['auctions.read'],
  'bids.void': ['bids.read'],
  'approvals.auctions': ['auctions.read', 'bids.read'],
  'approvals.finance': ['payments.read'],
  'customers.manage': ['customers.read'],
  'registrations.approve': ['registrations.read'],
  'payments.verify': ['payments.read'],
  'payments.approve': ['payments.verify'],
  'payments.reject': ['payments.verify'],
  'payments.assign': ['payments.read'],
  'payments.reopen': ['payments.read'],
  'refunds.create': ['refunds.read'],
  'refunds.review': ['refunds.read'],
  'refunds.approve': ['refunds.read'],
  'refunds.process': ['refunds.read'],
  'refunds.verify_transfer': ['refunds.read'],
  'disputes.manage': ['disputes.read'],
};

/** `keys` plus everything they require, transitively. */
export function withRequirements(keys: Iterable<string>): string[] {
  const out = new Set<string>();
  const visit = (k: string) => { if (out.has(k)) return; out.add(k); (REQUIRES[k] ?? []).forEach(visit); };
  for (const k of keys) visit(k);
  return [...out];
}

/** `keys` plus everything that depends on them, transitively (what stops working when they are removed). */
export function withDependents(keys: Iterable<string>): string[] {
  const out = new Set<string>(keys);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [k, reqs] of Object.entries(REQUIRES)) if (!out.has(k) && reqs.some((r) => out.has(r))) { out.add(k); grew = true; }
  }
  return [...out];
}

/**
 * SystemSetting key for strict separation of duties. Off (flexible) by default: one person may hold any
 * mix of permissions and carry a payment, refund or approval through every step. A super admin can turn
 * it on as the team grows; then the CONFLICTING pairs and every same-person rule apply again.
 */
export const STRICT_SEPARATION_KEY = 'access.strictSeparation';

/** Separation of duties (strict mode only): nobody may hold both permissions of a pair. */
export const CONFLICTING: [string, string][] = [
  ['refunds.approve', 'refunds.process'],
  ['payments.verify', 'refunds.approve'],
  ['payments.approve', 'refunds.approve'],
];

export const ROLE_NAMES = { SUPER_ADMIN: 'SUPER_ADMIN', ADMIN: 'ADMIN', STAFF: 'STAFF', CUSTOMER: 'CUSTOMER' } as const;

export type Level = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'CUSTOMER';

export const LEVEL_RANK: Record<Level, number> = { CUSTOMER: 0, STAFF: 1, ADMIN: 2, SUPER_ADMIN: 3 };

/** True when `level` may hand `key` to someone else (directly, through a department or a custom role). */
export function canDelegate(level: Level, key: string): boolean {
  if (!PERMISSION_KEYS.has(key) || SYSTEM_ONLY.has(key) || key === 'admin.access') return false;
  if (level === 'SUPER_ADMIN') return true;
  if (level === 'ADMIN') return !SUPER_ADMIN_DELEGATION.has(key);
  return false;
}

/** True when `actor` may change the access or status of an account at `target` tier. */
export function outranks(actor: Level, target: Level): boolean {
  if (target === 'CUSTOMER') return false;
  return actor === 'SUPER_ADMIN' || LEVEL_RANK[actor] > LEVEL_RANK[target];
}

const ADMIN_PERMISSIONS = [
  'admin.access', 'staff.read', 'staff.manage', 'permissions.manage', 'departments.manage', 'audit.read',
  'approvals.auctions', 'approvals.finance', 'tasks.read', 'tasks.manage', 'reports.read',
  'auctions.read', 'auctions.create', 'auctions.edit', 'auctions.publish', 'auctions.control', 'auctions.cancel', 'auctions.results',
  'categories.manage', 'bids.read', 'bids.void',
  'customers.read', 'customers.manage', 'registrations.read', 'registrations.approve',
  'payments.read', 'payments.assign', 'payments.reopen',
  'refunds.read', 'refunds.create', 'refunds.review',
  'disputes.read', 'disputes.manage', 'announcements.manage',
];

export const SYSTEM_ROLES: { name: string; level: Level; description: string; permissions: string[] }[] = [
  {
    name: ROLE_NAMES.SUPER_ADMIN,
    level: 'SUPER_ADMIN',
    description: 'Full system authority: appoints admins, manages roles, permissions and settings, and oversees every operation. Hands-on money permissions are delegated, never built in.',
    permissions: PERMISSIONS.map((p) => p.key).filter((k) => !MONEY_HANDLING.has(k)),
  },
  {
    name: ROLE_NAMES.ADMIN,
    level: 'ADMIN',
    description: 'Runs operations: staff below admin, departments, auctions, payments and refunds oversight, approvals and tasks. Can delegate any operational permission to staff.',
    permissions: ADMIN_PERMISSIONS,
  },
  { name: ROLE_NAMES.STAFF, level: 'STAFF', description: 'Staff member. Can only use the functions explicitly assigned to them, directly or through a department.', permissions: ['admin.access'] },
  { name: ROLE_NAMES.CUSTOMER, level: 'CUSTOMER', description: 'Registered customer', permissions: [] },
];

export interface DepartmentDef { key: string; name: string; description: string; defaults: string[] }

/** Starting departments, created once on a fresh database. Admins may change or delete them afterwards. */
export const DEPARTMENTS: DepartmentDef[] = [
  {
    key: 'AUCTIONS', name: 'Auction Management', description: 'Creates, publishes and runs auctions; monitors bidding and results.',
    defaults: ['auctions.read', 'auctions.create', 'auctions.edit', 'auctions.publish', 'auctions.control', 'auctions.cancel', 'auctions.results', 'categories.manage', 'bids.read', 'bids.void'],
  },
  {
    key: 'REGISTRATION', name: 'Customer Registration & Verification', description: 'Checks customers and approves bidding eligibility.',
    defaults: ['customers.read', 'registrations.read', 'registrations.approve'],
  },
  {
    key: 'FINANCE', name: 'Finance & Payment Verification', description: 'Verifies incoming Telebirr transfers and transfers approved refunds.',
    defaults: ['payments.read', 'payments.verify', 'payments.approve', 'payments.reject', 'payments.reopen', 'refunds.read', 'refunds.process'],
  },
  {
    key: 'REFUNDS', name: 'Refund Management', description: 'Reviews refund requests and confirms completed transfers.',
    defaults: ['refunds.read', 'refunds.create', 'refunds.review', 'refunds.verify_transfer'],
  },
  {
    key: 'SUPPORT', name: 'Customer Support', description: 'Helps customers and handles bidding disputes.',
    defaults: ['customers.read', 'registrations.read', 'disputes.read', 'disputes.manage'],
  },
  {
    key: 'REPORTS', name: 'Reports & Analytics', description: 'Reads dashboards, financial summaries and exports.',
    defaults: ['reports.read'],
  },
];

/** SystemSetting key recording that the starting departments were created (so deleted ones stay deleted). */
export const DEPARTMENTS_SEEDED_KEY = 'rbac.defaultDepartmentsSeeded';
