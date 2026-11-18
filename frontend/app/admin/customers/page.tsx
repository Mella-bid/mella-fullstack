import type { Metadata } from 'next';
import { CustomerList } from '@/components/admin/operations';

export const metadata: Metadata = { title: 'Customers' };

export default function CustomerListPage() {
  return <CustomerList />;
}
