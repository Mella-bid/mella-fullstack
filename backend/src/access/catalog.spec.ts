import { canDelegate, CONFLICTING, MONEY_HANDLING, outranks, PERMISSION_KEYS, REQUIRES, SUPER_ADMIN_DELEGATION, SYSTEM_ONLY, SYSTEM_ROLES, withDependents, withRequirements } from './catalog';

describe('permission catalogue', () => {
  it('only references permissions that exist', () => {
    for (const r of SYSTEM_ROLES) for (const k of r.permissions) expect(PERMISSION_KEYS.has(k)).toBe(true);
    for (const [a, b] of CONFLICTING) expect(PERMISSION_KEYS.has(a) && PERMISSION_KEYS.has(b)).toBe(true);
  });

  it('never puts a conflicting pair or a hands-on money permission in a system role', () => {
    for (const r of SYSTEM_ROLES) {
      for (const [a, b] of CONFLICTING) expect(r.permissions.includes(a) && r.permissions.includes(b)).toBe(false);
      for (const k of MONEY_HANDLING) expect(r.permissions).not.toContain(k);
    }
  });

  it('keeps system-only permissions on the super admin role alone', () => {
    for (const r of SYSTEM_ROLES) for (const k of SYSTEM_ONLY) expect(r.permissions.includes(k)).toBe(r.level === 'SUPER_ADMIN');
  });

  it('caps delegation by tier', () => {
    expect(canDelegate('SUPER_ADMIN', 'audit.read')).toBe(true);
    expect(canDelegate('SUPER_ADMIN', 'roles.manage')).toBe(false);
    expect(canDelegate('SUPER_ADMIN', 'admin.access')).toBe(false);
    expect(canDelegate('ADMIN', 'payments.verify')).toBe(true);
    for (const k of SUPER_ADMIN_DELEGATION) expect(canDelegate('ADMIN', k)).toBe(false);
    expect(canDelegate('STAFF', 'payments.read')).toBe(false);
    expect(canDelegate('ADMIN', 'no.such.permission')).toBe(false);
  });

  it('lets people manage only accounts below them (super admins may manage each other)', () => {
    expect(outranks('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(true);
    expect(outranks('SUPER_ADMIN', 'ADMIN')).toBe(true);
    expect(outranks('ADMIN', 'STAFF')).toBe(true);
    expect(outranks('ADMIN', 'ADMIN')).toBe(false);
    expect(outranks('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(outranks('STAFF', 'STAFF')).toBe(false);
    expect(outranks('SUPER_ADMIN', 'CUSTOMER')).toBe(false);
  });

  it('links permissions both ways, transitively, using only real keys', () => {
    for (const [k, reqs] of Object.entries(REQUIRES)) for (const r of [k, ...reqs]) expect(PERMISSION_KEYS.has(r)).toBe(true);
    expect(withRequirements(['payments.approve']).sort()).toEqual(['payments.approve', 'payments.read', 'payments.verify']);
    expect(withDependents(['payments.verify']).sort()).toEqual(['payments.approve', 'payments.reject', 'payments.verify']);
    expect(withRequirements(['reports.read'])).toEqual(['reports.read']);
  });

  it('never links a delegable permission to one an admin cannot delegate', () => {
    for (const [k, reqs] of Object.entries(REQUIRES)) if (canDelegate('ADMIN', k)) for (const r of reqs) expect(canDelegate('ADMIN', r)).toBe(true);
  });
});
