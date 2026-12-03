import { TelegramBotService } from './telegram-bot.service';

describe('TelegramBotService', () => {
  afterEach(() => jest.restoreAllMocks());
  const bot = new TelegramBotService({ telegramBotToken: '123:abc' } as never);
  const sentBody = (f: jest.SpyInstance) => JSON.parse(f.mock.calls[0][1].body);

  it('adds a button that copies the code', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'));
    expect(await bot.send('42', 'Code <code>012345</code>', { label: 'Copy code', text: '012345' })).toBe(true);
    expect(sentBody(f)).toEqual({
      chat_id: '42', text: 'Code <code>012345</code>', parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Copy code', copy_text: { text: '012345' } }]] },
    });
  });

  it('sends plain messages without a button, and reports refusals', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }));
    expect(await bot.send('42', 'Hello')).toBe(false);
    expect(sentBody(f)).not.toHaveProperty('reply_markup');
  });
});
