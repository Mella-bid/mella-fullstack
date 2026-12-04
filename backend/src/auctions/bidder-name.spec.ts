import { hiddenUsername } from './bidder-name';

describe('hiddenUsername', () => {
  const hide = (telegramUsername: string | null, telegramId: string | null = '1') => hiddenUsername({ telegramId, telegramUsername });

  it('keeps the ends and hides the middle, and more of it in short names', () => {
    expect(hide('abelmesfin')).toBe('@abe•••in');
    expect(hide('chala')).toBe('@c•••a');
    expect(hide('abel')).toBe('@a•••l');
  });

  it('shows nothing without a linked account or a username', () => {
    expect(hide(null)).toBeNull();
    expect(hide('abelmesfin', null)).toBeNull();
  });
});
