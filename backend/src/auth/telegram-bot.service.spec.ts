import { TelegramBotService } from './telegram-bot.service';

describe('TelegramBotService', () => {
  afterEach(() => jest.restoreAllMocks());
  const bot = new TelegramBotService({ telegramBotToken: '123:abc', corsOrigins: ['https://mella.example'] } as never);
  const sentBody = (f: jest.SpyInstance) => JSON.parse(f.mock.calls[0][1].body);

  it('adds a button that copies the code', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'));
    expect(await bot.send('42', 'Code <code>012345</code>', { label: 'Copy code', copy: '012345' })).toBe(true);
    expect(sentBody(f)).toEqual({
      chat_id: '42', text: 'Code <code>012345</code>', parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Copy code', copy_text: { text: '012345' } }]] },
    });
  });

  it('adds a button that opens a page in the Mini App', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'));
    await bot.send('42', 'Outbid', { label: 'Open auction', openApp: 'https://mella.example/dashboard' });
    expect(sentBody(f).reply_markup).toEqual({ inline_keyboard: [[{ text: 'Open auction', web_app: { url: 'https://mella.example/dashboard' } }]] });
  });

  it('sets the Open App button beside the text box', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}'));
    expect(await bot.setMenuButton()).toBe(true);
    expect(f.mock.calls[0][0]).toMatch(/setChatMenuButton$/);
    expect(sentBody(f)).toEqual({ menu_button: { type: 'web_app', text: 'Open App', web_app: { url: 'https://mella.example/' } } });
  });

  it('sends a photo with a caption, or the text alone when Telegram cannot use the photo', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 400 })).mockResolvedValueOnce(new Response('{}'));
    expect(await bot.send('42', 'New', undefined, 'https://x.example/a.jpg')).toBe(true);
    expect(sentBody(f)).toMatchObject({ photo: 'https://x.example/a.jpg', caption: 'New' });
    expect(JSON.parse(f.mock.calls[1][1]!.body as string)).toMatchObject({ text: 'New' });
  });

  it('sends plain messages without a button, and reports refusals', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }));
    expect(await bot.send('42', 'Hello')).toBe(false);
    expect(sentBody(f)).not.toHaveProperty('reply_markup');
  });
});
