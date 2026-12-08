import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestRefund = vi.fn();
const payments = [
  { id: 'p-chapa', provider: 'CHAPA', reference: 'MEL1ED902AA84574D61B', category: 'REGISTRATION_FEE', status: 'APPROVED', submittedAmount: '50.00', providerFee: '1.25', senderPhone: '+251911000000', auction: { id: 'a1', title: 'Smart TV' }, refunds: [] },
  { id: 'p-tele', provider: 'TELEBIRR_MANUAL', reference: 'DFT2ABC123', category: 'REGISTRATION_FEE', status: 'APPROVED', submittedAmount: '250.00', senderPhone: '+251911000000', auction: { id: 'a2', title: 'Car' }, refunds: [] },
];
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { phone: '+251911000000' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/services/auctions', () => ({
  auctionsService: {},
  paymentsService: { refunds: async () => [], mine: async () => payments, requestRefund: (b: unknown) => requestRefund(b) },
}));

import { MyRefunds } from '@/components/dashboard/customer-money';

async function openDialog() {
  render(<MyRefunds />);
  fireEvent.click(await screen.findByRole('button', { name: 'Request a refund' }));
  return screen.getByLabelText('Which payment?') as HTMLSelectElement;
}

describe('Refund request', () => {
  beforeEach(() => { requestRefund.mockReset(); requestRefund.mockResolvedValue({ id: 'r1' }); });

  it('asks nothing about phones for an online payment: it goes back the way it came', async () => {
    const select = await openDialog();
    fireEvent.change(select, { target: { value: 'p-chapa' } });
    expect(screen.getByText(/money goes back to the account or wallet you paid from/)).toBeInTheDocument();
    expect(screen.getByText(/You will receive 48\.75.*Chapa’s transaction fee \(1\.25.*\) is not refunded/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Phone you paid from')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Original transaction number')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'I can no longer attend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Request refund' }));
    await waitFor(() => expect(requestRefund).toHaveBeenCalledWith({ paymentId: 'p-chapa', originalReference: 'MEL1ED902AA84574D61B', reason: 'I can no longer attend' }));
  });

  it('still asks for the Telebirr details of a manual payment', async () => {
    const select = await openDialog();
    fireEvent.change(select, { target: { value: 'p-tele' } });
    expect(screen.getByLabelText('Phone you paid from')).toBeInTheDocument();
    expect(screen.getByLabelText('Original transaction number')).toBeInTheDocument();
    expect(screen.queryByText(/money goes back to the account or wallet you paid from/)).not.toBeInTheDocument();
  });
});
