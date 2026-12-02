import { dataCheckString, signInitData, TelegramInitDataError, verifyTelegramContact, verifyTelegramInitData } from './telegram-init-data';

const TOKEN = '123456789:AAFakeTokenForTestsOnly_abcdefghijklmnop';
const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);

/** Builds init data exactly as Telegram does, signed with `token`. */
function initData(fields: Record<string, string>, token = TOKEN) {
  const params = new URLSearchParams(fields);
  params.set('hash', signInitData(dataCheckString(params), token));
  return params.toString();
}
const user = JSON.stringify({ id: 512398771, first_name: 'Abel', last_name: 'Mesfin', username: 'Abel_M', language_code: 'en' });
const fresh = { query_id: 'AAH', user, auth_date: String(Math.floor(NOW / 1000) - 60) };

const problem = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as TelegramInitDataError).problem; } return 'none'; };

describe('Telegram init data', () => {
  it('accepts data Telegram signed and returns the permanent id and current username', () => {
    expect(verifyTelegramInitData(initData(fresh), TOKEN, 3600, NOW)).toEqual({
      id: '512398771', username: 'abel_m', firstName: 'Abel', lastName: 'Mesfin', authDate: new Date((NOW / 1000 - 60) * 1000),
    });
  });

  it('rejects data signed with another bot token, or changed after signing', () => {
    expect(problem(() => verifyTelegramInitData(initData(fresh, '999:OtherBotTokenOtherBotTokenOtherBot'), TOKEN, 3600, NOW))).toBe('BAD_SIGNATURE');
    const tampered = initData(fresh).replace('512398771', '512398772');
    expect(problem(() => verifyTelegramInitData(tampered, TOKEN, 3600, NOW))).toBe('BAD_SIGNATURE');
  });

  it('rejects old data (replay) and data dated far in the future', () => {
    const old = initData({ ...fresh, auth_date: String(Math.floor(NOW / 1000) - 7200) });
    expect(problem(() => verifyTelegramInitData(old, TOKEN, 3600, NOW))).toBe('EXPIRED');
    const future = initData({ ...fresh, auth_date: String(Math.floor(NOW / 1000) + 3600) });
    expect(problem(() => verifyTelegramInitData(future, TOKEN, 3600, NOW))).toBe('EXPIRED');
  });

  it('rejects empty, unsigned or user-less data', () => {
    expect(problem(() => verifyTelegramInitData('', TOKEN, 3600, NOW))).toBe('MISSING');
    expect(problem(() => verifyTelegramInitData(new URLSearchParams(fresh).toString(), TOKEN, 3600, NOW))).toBe('MISSING');
    expect(problem(() => verifyTelegramInitData(initData({ auth_date: fresh.auth_date }), TOKEN, 3600, NOW))).toBe('NO_USER');
    expect(problem(() => verifyTelegramInitData(initData({ ...fresh, user: '{"id":"1; DROP"}' }), TOKEN, 3600, NOW))).toBe('NO_USER');
  });

  it('handles users without a username', () => {
    const noName = initData({ ...fresh, user: JSON.stringify({ id: 7, first_name: 'Hana' }) });
    expect(verifyTelegramInitData(noName, TOKEN, 3600, NOW)).toMatchObject({ id: '7', username: null, lastName: null });
  });
});

describe('Telegram shared contact', () => {
  const contactData = (contact: Record<string, unknown>, token = TOKEN) => initData({ contact: JSON.stringify(contact), auth_date: fresh.auth_date }, token);

  it('accepts the signed phone number Telegram shares, normalised to +digits', () => {
    expect(verifyTelegramContact(contactData({ user_id: 512398771, phone_number: '251912345678', first_name: 'Abel' }), TOKEN, 3600, NOW))
      .toEqual({ userId: '512398771', phone: '+251912345678' });
    expect(verifyTelegramContact(contactData({ user_id: 7, phone_number: '+251 91 234 5678' }), TOKEN, 3600, NOW).phone).toBe('+251912345678');
  });

  it('rejects a contact signed by another bot, edited, or without a usable number', () => {
    expect(problem(() => verifyTelegramContact(contactData({ user_id: 7, phone_number: '251912345678' }, '999:OtherBotTokenOtherBotTokenOtherBot'), TOKEN, 3600, NOW))).toBe('BAD_SIGNATURE');
    const edited = contactData({ user_id: 7, phone_number: '251912345678' }).replace('251912345678', '251900000000');
    expect(problem(() => verifyTelegramContact(edited, TOKEN, 3600, NOW))).toBe('BAD_SIGNATURE');
    expect(problem(() => verifyTelegramContact(contactData({ user_id: 7, phone_number: '12' }), TOKEN, 3600, NOW))).toBe('NO_USER');
  });
});
