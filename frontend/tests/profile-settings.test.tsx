import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/api';
import { makeUser } from './helpers';

const setUser = vi.fn();
let user = makeUser();
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user, setUser }) }));
// The language card refreshes the page after saving the account language.
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }), usePathname: () => '/dashboard/settings/profile' }));
vi.mock('@/services/profile', () => ({
  profileService: {
    update: vi.fn(), changeEmail: vi.fn(), changePhone: vi.fn(), changePassword: vi.fn(), uploadAvatar: vi.fn(), removeAvatar: vi.fn(),
  },
}));

import { ProfileSettings } from '@/components/dashboard/profile-settings';
import { ToastProvider } from '@/hooks/use-toast';
import { profileService } from '@/services/profile';

const svc = vi.mocked(profileService, true);
const ui = () => render(<ToastProvider><ProfileSettings /></ToastProvider>);

beforeEach(() => { user = makeUser(); setUser.mockReset(); Object.values(svc).forEach((f) => f.mockReset()); });

describe('profile management', () => {
  it('shows the current account details', () => {
    ui();
    expect(screen.getByText('muluken@example.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Muluken Bekele')).toBeInTheDocument();
  });

  it('saves edited profile details', async () => {
    svc.update.mockResolvedValue(makeUser({ fullName: 'Muluken B.' }));
    ui();
    const name = screen.getByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Muluken B.');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(svc.update).toHaveBeenCalled());
    expect(svc.update.mock.calls[0][0]).toMatchObject({ fullName: 'Muluken B.' });
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument();
    expect(setUser).toHaveBeenCalled();
  });

  it('requires the current password to change email', async () => {
    ui();
    await userEvent.click(screen.getAllByRole('button', { name: 'Change' })[0]);
    await userEvent.type(screen.getByLabelText('New email address'), 'new@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Update email' }));
    expect(await screen.findByText(/Enter your current password to confirm/)).toBeInTheDocument();
    expect(svc.changeEmail).not.toHaveBeenCalled();
  });

  it('changes email and confirms with a toast', async () => {
    svc.changeEmail.mockResolvedValue(makeUser({ email: 'new@example.com' }));
    ui();
    await userEvent.click(screen.getAllByRole('button', { name: 'Change' })[0]);
    await userEvent.type(screen.getByLabelText('New email address'), 'new@example.com');
    await userEvent.type(screen.getByLabelText('Current password', { exact: true }), 'correct-horse-9');
    await userEvent.click(screen.getByRole('button', { name: 'Update email' }));
    expect(await screen.findByText('Email address updated.')).toBeInTheDocument();
    expect(svc.changeEmail).toHaveBeenCalledWith({ newEmail: 'new@example.com', currentPassword: 'correct-horse-9' });
  });

  it('shows a wrong-password error from the API on the form', async () => {
    svc.changeEmail.mockRejectedValue(new ApiError('Current password is incorrect.', 400, 'BAD_REQUEST', { currentPassword: ['Current password is incorrect.'] }));
    ui();
    await userEvent.click(screen.getAllByRole('button', { name: 'Change' })[0]);
    await userEvent.type(screen.getByLabelText('New email address'), 'new@example.com');
    await userEvent.type(screen.getByLabelText('Current password', { exact: true }), 'nope-nope-1');
    await userEvent.click(screen.getByRole('button', { name: 'Update email' }));
    expect(await screen.findByText('Current password is incorrect.')).toBeInTheDocument();
    expect(setUser).not.toHaveBeenCalled();
  });
});
