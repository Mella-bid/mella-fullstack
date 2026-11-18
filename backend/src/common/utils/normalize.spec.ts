import { classifyIdentifier, normalizeEmail, normalizePhone, normalizeTelegram } from './normalize';

describe('normalize', () => {
  it.each([
    ['0912345678', '+251912345678'],
    ['0712345678', '+251712345678'],
    ['+251 91 234 5678', '+251912345678'],
    ['251912345678', '+251912345678'],
    ['00251912345678', '+251912345678'],
    ['(0912) 345-678', '+251912345678'],
    ['+14165550123', '+14165550123'],
  ])('normalises phone %s', (input, expected) => expect(normalizePhone(input)).toBe(expected));

  it('normalises emails and telegram handles', () => {
    expect(normalizeEmail('  Foo@Bar.COM ')).toBe('foo@bar.com');
    expect(normalizeTelegram('@Some_Name')).toBe('some_name');
    expect(normalizeTelegram('https://t.me/Some_Name')).toBe('some_name');
  });

  it.each([
    ['a@b.co', 'email'], ['A@B.CO', 'email'], ['0912345678', 'phone'], ['+251912345678', 'phone'],
    ['@mella_fan', 'telegram'], ['mella_fan', 'telegram'],
  ])('classifies %s as %s', (input, kind) => expect(classifyIdentifier(input).kind).toBe(kind));
});
