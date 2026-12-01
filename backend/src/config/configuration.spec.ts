import { loadConfiguration } from './configuration';

const base = { DATABASE_URL: 'postgresql://u:p@h/db', JWT_ACCESS_SECRET: 'x'.repeat(40) };

describe('loadConfiguration', () => {
  it('applies safe defaults', () => {
    const c = loadConfiguration({ ...base } as any);
    expect(c.port).toBe(4000);
    expect(c.cookieSecure).toBe(false);
    expect(c.corsOrigins).toEqual(['http://localhost:3000']);
  });
  it('secures cookies by default in production', () => {
    expect(loadConfiguration({ ...base, NODE_ENV: 'production' } as any).cookieSecure).toBe(true);
  });
  it('refuses to start without a database URL or with a short/placeholder secret', () => {
    expect(() => loadConfiguration({ JWT_ACCESS_SECRET: base.JWT_ACCESS_SECRET } as any)).toThrow(/DATABASE_URL/);
    expect(() => loadConfiguration({ DATABASE_URL: base.DATABASE_URL, JWT_ACCESS_SECRET: 'short' } as any)).toThrow(/32 characters/);
    expect(() => loadConfiguration({ ...base, NODE_ENV: 'production', JWT_ACCESS_SECRET: 'change-me-'.repeat(5) } as any)).toThrow(/placeholder/);
  });
  it('stores photos locally unless a valid CLOUDINARY_URL is given', () => {
    expect(loadConfiguration({ ...base } as any).cloudinaryUrl).toBeUndefined();
    expect(loadConfiguration({ ...base, CLOUDINARY_URL: ' ' } as any).cloudinaryUrl).toBeUndefined();
    const url = 'cloudinary://123456789012345:abcDEF_ghi-jkl@my-cloud';
    expect(loadConfiguration({ ...base, CLOUDINARY_URL: url } as any).cloudinaryUrl).toBe(url);
    expect(() => loadConfiguration({ ...base, CLOUDINARY_URL: 'https://api.cloudinary.com/my-cloud' } as any)).toThrow(/CLOUDINARY_URL/);
  });
  it('parses a comma-separated origin list', () => {
    expect(loadConfiguration({ ...base, CORS_ORIGINS: 'https://a.com/, https://b.com' } as any).corsOrigins).toEqual(['https://a.com', 'https://b.com']);
  });
});
