import { redact } from './json-logger';

describe('redact', () => {
  it('masks passwords, tokens, cookies and hashes at any depth', () => {
    const out = redact({ user: 'a', password: 'p', nested: { refreshToken: 't', passwordHash: 'h', ok: 1 }, list: [{ authorization: 'Bearer x' }] }) as any;
    expect(out.user).toBe('a');
    expect(out.password).toBe('[redacted]');
    expect(out.nested.refreshToken).toBe('[redacted]');
    expect(out.nested.passwordHash).toBe('[redacted]');
    expect(out.nested.ok).toBe(1);
    expect(out.list[0].authorization).toBe('[redacted]');
  });
});
