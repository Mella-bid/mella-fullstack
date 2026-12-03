import { EmailService } from './email.service';

describe('EmailService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('sends the code through Brevo from the configured sender', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const ok = await new EmailService({ email: { apiKey: 'k', from: 'a@example.com' } } as never).sendCode('b@example.com', 'Hi', '012345', 'Bye');
    expect(ok).toBe(true);
    const init = f.mock.calls[0][1]!;
    expect(init.headers).toMatchObject({ 'api-key': 'k' });
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ sender: { name: 'Mella', email: 'a@example.com' }, to: [{ email: 'b@example.com' }], subject: 'Hi' });
    expect(body.textContent).toContain('012345');
  });

  it('reports refusals, and sends nothing when not set up', async () => {
    const f = jest.spyOn(global, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }));
    expect(await new EmailService({ email: { apiKey: 'k', from: 'a@example.com' } } as never).sendCode('b@example.com', 'Hi', '1', '')).toBe(false);
    expect(await new EmailService({} as never).sendCode('b@example.com', 'Hi', '1', '')).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
