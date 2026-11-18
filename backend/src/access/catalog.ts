/**
 * The single source of truth for what can be done in the admin workspace.
 *
 * Design rules enforced in code (see AccessService):
 *  - Permissions belong to a functional domain. A department can only hold permissions from the
 *    domains it is allowed (system permissions can never be given to a department).
 *  - SYSTEM_ONLY permissions exist only on the SUPER_ADMIN role: they cannot be granted directly,
 *    to a department, or to a custom role.
 *  - CONFLICTING pairs may not be held by the same person, whatever the source of each grant.
 *  - Nothing here gives any one admin or staff member unrestricted access: operational powers are
 *    split across departments, and the super admin's role is governance + read-only oversight.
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
  { key: 'staff.manage', domain: 'system', description: 'Create, suspend and reactivate staff accounts', sensitive: true },
  { key: 'roles.manage', domain: 'system', description: 'Create custom roles and assign roles to staff', sensitive: true },
  { key: 'permissions.manage', domain: 'system', description: 'Grant and revoke individual and department permissions', sensitive: true },
  { key: 'departments.manage', domain: 'system', description: 'Create departments and manage their membership', sensitive: true },
  { key: 'settings.manage', domain: 'system', description: 'Change platform settings such as Telebirr payment instructions', sensitive: true },
  { key: 'audit.read', domain: 'system', description: 'Read the administrative audit trail' },
  // four-eyes approvals
  { key: 'approvals.auctions', domain: 'operations', description: 'Decide auction cancellations and bid voids requested by others', sensitive: true },
  { key: 'approvals.finance', domain: 'operations', description: 'Decide requests to reopen verified or rejected payments', sensitive: true },
  { key: 'tasks.manage', domain: 'operations', description: 'Create and assign tasks in your departments' },
  // auctions
  { key: 'auctions.read', domain: 'auctions', description: 'View all auctions, including drafts' },
  { key: 'auctions.create', domain: 'auctions', description: 'Create auction drafts' },
  { key: 'auctions.edit', domain: 'auctions', description: 'Edit auction details and photos' },
  { key: 'auctions.publish', domain: 'auctions', description: 'Publish auctions and open bidding' },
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
  { key: 'payments.verify', domain: 'finance', description: 'Verify Telebirr payments: approve, reject or request information', sensitive: true },
  { key: 'payments.assign', domain: 'finance', description: 'Assign payment verifications to finance staff' },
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
  // reports
  { key: 'reports.read', domain: 'reports', description: 'View dashboards, financial summaries and exports' },
];

export const PERMISSION_KEYS = new Set(PERMISSIONS.map((p) => p.key));
export const PERMISSION_BY_KEY = new Map(PERMISSIONS.map((p) => [p.key, p]));

/** Governance powers that live on the SUPER_ADMIN role only. */
export const SYSTEM_ONLY = new Set(['staff.manage', 'roles.manage', 'permissions.manage', 'departments.manage', 'settings.manage']);

/** Separation of duties: nobody may hold both permissions of a pair. */
export const CONFLICTING: [string, string][] = [
  ['refunds.approve', 'refunds.process'],
  ['payments.verify', 'refunds.approve'],
];

export const ROLE_NAMES = { SUPER_ADMIN: 'SUPER_ADMIN', ADMIN: 'ADMIN', STAFF: 'STAFF', CUSTOMER: 'CUSTOMER' } as const;

export const SYSTEM_ROLES: { name: string; level: 'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'CUSTOMER'; description: string; permissions: string[] }[] = [
  {
    name: ROLE_NAMES.SUPER_ADMIN,
    level: 'SUPER_ADMIN',
    description: 'System authority: roles, permissions, departments, settings and oversight. Read-only on operations.',
    permissions: [
      'admin.access', 'staff.read', 'staff.manage', 'roles.manage', 'permissions.manage', 'departments.manage', 'settings.manage', 'audit.read',
      'approvals.auctions', 'approvals.finance', 'tasks.manage', 'reports.read',
      'auctions.read', 'bids.read', 'customers.read', 'registrations.read', 'payments.read', 'refunds.read', 'disputes.read',
    ],
  },
  {
    name: ROLE_NAMES.ADMIN,
    level: 'ADMIN',
    description: 'Runs assigned departments: staff oversight and task assignment. Operational powers come from departments.',
    permissions: ['admin.access', 'staff.read', 'tasks.manage'],
  },
  { name: ROLE_NAMES.STAFF, level: 'STAFF', description: 'Staff member. Can only use the functions explicitly assigned to them.', permissions: ['admin.access'] },
  { name: ROLE_NAMES.CUSTOMER, level: 'CUSTOMER', description: 'Registered customer', permissions: [] },
];

export interface DepartmentDef { key: string; name: string; description: string; domains: Domain[]; defaults: string[] }

export const DEPARTMENTS: DepartmentDef[] = [
  {
    key: 'AUCTIONS', name: 'Auction Management', description: 'Creates, publishes and runs auctions; monitors bidding and results.',
    domains: ['auctions'],
    defaults: ['auctions.read', 'auctions.create', 'auctions.edit', 'auctions.publish', 'auctions.control', 'auctions.cancel', 'auctions.results', 'categories.manage', 'bids.read', 'bids.void'],
  },
  {
    key: 'REGISTRATION', name: 'Customer Registration & Verification', description: 'Checks customers and approves bidding eligibility.',
    domains: ['registration'],
    defaults: ['customers.read', 'registrations.read', 'registrations.approve'],
  },
  {
    key: 'FINANCE', name: 'Finance & Payment Verification', description: 'Verifies incoming Telebirr transfers and transfers approved refunds.',
    domains: ['finance', 'refunds'],
    defaults: ['payments.read', 'payments.verify', 'payments.reopen', 'refunds.read', 'refunds.process'],
  },
  {
    key: 'REFUNDS', name: 'Refund Management', description: 'Reviews refund requests and confirms completed transfers.',
    domains: ['refunds'],
    defaults: ['refunds.read', 'refunds.create', 'refunds.review', 'refunds.verify_transfer'],
  },
  {
    key: 'SUPPORT', name: 'Customer Support', description: 'Helps customers and handles bidding disputes.',
    domains: ['support', 'registration'],
    defaults: ['customers.read', 'registrations.read', 'disputes.read', 'disputes.manage'],
  },
  {
    key: 'REPORTS', name: 'Reports & Analytics', description: 'Reads dashboards, financial summaries and exports.',
    domains: ['reports'],
    defaults: ['reports.read'],
  },
];

/** Domains a custom (non-system) department may draw permissions from. */
export const CUSTOM_DEPARTMENT_DOMAINS: Domain[] = ['auctions', 'registration', 'finance', 'refunds', 'support', 'reports', 'operations'];

export const LEVEL_RANK = { CUSTOMER: 0, STAFF: 1, ADMIN: 2, SUPER_ADMIN: 3 } as const;
