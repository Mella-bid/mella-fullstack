import { api } from '@/lib/api';
import { adminApi } from '@/lib/reauth';
import type { Page } from '@/types';
import type {
  AdminAuction, AdminBid, AdminMe, AdminPayment, Approval, AuditEntry, Category, DashboardData, DepartmentRow, Dispute,
  FinanceSummary, PermissionDef, PersonRef, Refund, RoleRow, SeparationSettings, StaffDetailData, StaffMember, Task, TelebirrInstructions,
} from '@/types/admin';
import { qs } from './auctions';
import type { AdminAnnouncement, AnnouncementType } from '@/lib/announcements';

export interface AnnouncementInput { type: AnnouncementType; message: string; messageAm: string | null; expiresAt: string | null }

type Q = Record<string, string | number | boolean | null | undefined>;
const post = <T>(path: string, body?: unknown) => adminApi<T>(path, { method: 'POST', body: body ?? {} });
const patch = <T>(path: string, body: unknown) => adminApi<T>(path, { method: 'PATCH', body });
const del = <T>(path: string) => adminApi<T>(path, { method: 'DELETE' });

export const adminService = {
  me: () => api<AdminMe>('/admin/me'),
  reauth: (password: string) => api<{ ok: true }>('/admin/reauth', { method: 'POST', body: { password } }),
  catalog: () => api<{ permissions: PermissionDef[] }>('/admin/permissions'),
  dashboard: () => api<DashboardData>('/admin/dashboard'),
  reports: (q: Q) => api<FinanceSummary>(`/admin/reports/summary${qs(q)}`),
  assignable: (permission?: string, departmentId?: string) => api<PersonRef[]>(`/admin/staff/assignable${qs({ permission, departmentId })}`),

  // auctions
  auctions: (q: Q) => api<Page<AdminAuction>>(`/admin/auctions${qs(q)}`),
  auction: (id: string) => api<AdminAuction>(`/admin/auctions/${id}`),
  createAuction: (body: unknown) => post<AdminAuction>('/admin/auctions', body),
  updateAuction: (id: string, body: unknown) => patch<AdminAuction>(`/admin/auctions/${id}`, body),
  uploadImages: (id: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('images', f));
    return adminApi<{ id: string; url: string }[]>(`/admin/auctions/${id}/images`, { method: 'POST', form });
  },
  removeImage: (id: string, imageId: string) => del(`/admin/auctions/${id}/images/${imageId}`),
  reorderImages: (id: string, imageIds: string[]) => adminApi(`/admin/auctions/${id}/images/order`, { method: 'PUT', body: { imageIds } }),
  auctionAction: (id: string, action: 'publish' | 'open' | 'pause' | 'resume' | 'close' | 'finalize' | 'cancel', body?: unknown) =>
    post<AdminAuction & { approvalRequired?: boolean; cancelled?: boolean }>(`/admin/auctions/${id}/${action}`, body),
  auctionBids: (id: string, page = 1) => api<Page<AdminBid>>(`/admin/auctions/${id}/bids${qs({ page, limit: 50 })}`),
  recentBids: () => api<(AdminBid & { auction: { id: string; title: string; status: string } })[]>('/admin/auctions/recent-bids'),
  voidBid: (bidId: string, reason: string) => post<Approval>(`/admin/bids/${bidId}/void-request`, { reason }),
  announcements: () => api<AdminAnnouncement[]>('/admin/announcements'),
  createAnnouncement: (body: AnnouncementInput & { publish?: boolean }) => post<AdminAnnouncement>('/admin/announcements', body),
  updateAnnouncement: (id: string, body: AnnouncementInput) => patch<AdminAnnouncement>(`/admin/announcements/${id}`, body),
  publishAnnouncement: (id: string, publish: boolean) => post<AdminAnnouncement>(`/admin/announcements/${id}/${publish ? 'publish' : 'unpublish'}`),
  deleteAnnouncement: (id: string) => del(`/admin/announcements/${id}`),
  categories: () => api<Category[]>('/admin/categories'),
  createCategory: (body: { name: string; description?: string }) => post<Category>('/admin/categories', body),
  updateCategory: (id: string, body: { name: string; description?: string }) => patch<Category>(`/admin/categories/${id}`, body),
  deleteCategory: (id: string) => del(`/admin/categories/${id}`),

  // registrations
  registrations: (q: Q) => api<Page<any>>(`/admin/registrations${qs(q)}`),
  decideRegistration: (id: string, approve: boolean, note?: string) => post(`/admin/registrations/${id}/${approve ? 'approve' : 'reject'}`, { note }),

  // payments
  payments: (q: Q) => api<Page<AdminPayment>>(`/admin/payments${qs(q)}`),
  payment: (id: string) => api<AdminPayment>(`/admin/payments/${id}`),
  checkReference: (reference: string) => api<{ reference: string; plausible: boolean; payment: { id: string; status: string; user: { fullName: string } } | null; refund: { id: string } | null }>(`/admin/payments/check-reference${qs({ reference })}`),
  paymentAction: (id: string, action: 'claim' | 'release' | 'approve' | 'reject' | 'request-info' | 'assign' | 'reopen-request', body?: unknown) => post<AdminPayment>(`/admin/payments/${id}/${action}`, body),

  // refunds
  refunds: (q: Q) => api<Page<Refund>>(`/admin/refunds${qs(q)}`),
  refund: (id: string) => api<Refund>(`/admin/refunds/${id}`),
  refundAction: (id: string, action: 'start-review' | 'review' | 'approve' | 'reject' | 'start-processing' | 'check-chapa' | 'record-transfer' | 'complete', body?: unknown) => post<Refund>(`/admin/refunds/${id}/${action}`, body),

  // disputes & approvals
  disputes: (q: Q) => api<Page<Dispute>>(`/admin/disputes${qs(q)}`),
  disputeAction: (id: string, action: 'claim' | 'resolve' | 'dismiss', body?: unknown) => post<Dispute>(`/admin/disputes/${id}/${action}`, body),
  approvals: (q: Q) => api<Page<Approval>>(`/admin/approvals${qs(q)}`),
  approvalsPendingCount: () => api<{ count: number }>('/admin/approvals/pending-count'),
  decideApproval: (id: string, action: 'approve' | 'reject' | 'cancel', note?: string) => post<Approval>(`/admin/approvals/${id}/${action}`, { note }),

  // tasks
  tasks: (q: Q) => api<Page<Task>>(`/admin/tasks${qs(q)}`),
  task: (id: string) => api<Task>(`/admin/tasks/${id}`),
  createTask: (body: unknown) => post<Task>('/admin/tasks', body),
  updateTask: (id: string, body: unknown) => patch<Task>(`/admin/tasks/${id}`, body),
  commentTask: (id: string, note: string) => post(`/admin/tasks/${id}/comments`, { note }),

  // customers
  customers: (q: Q) => api<Page<any>>(`/admin/customers${qs(q)}`),
  customer: (id: string) => api<any>(`/admin/customers/${id}`),
  customerStatus: (id: string, status: string, reason: string) => patch(`/admin/customers/${id}/status`, { status, reason }),

  // governance
  staff: (q: Q) => api<Page<StaffMember>>(`/admin/staff${qs(q)}`),
  staffMember: (id: string) => api<StaffDetailData>(`/admin/staff/${id}`),
  createStaff: (body: unknown) => post<StaffMember>('/admin/staff', body),
  resetStaffPassword: (id: string, temporaryPassword: string, reason: string) => post(`/admin/staff/${id}/password`, { temporaryPassword, reason }),
  staffStatus: (id: string, status: string, reason: string) => patch(`/admin/staff/${id}/status`, { status, reason }),
  assignRole: (id: string, roleId: string) => post(`/admin/staff/${id}/roles`, { roleId }),
  removeRole: (id: string, roleId: string) => del(`/admin/staff/${id}/roles/${roleId}`),
  grantPermission: (id: string, body: { permission: string; reason: string; expiresAt?: string; effect?: 'ALLOW' | 'DENY' }) => post<{ alsoGranted: string[] }>(`/admin/staff/${id}/permissions`, body),
  setStaffDepartments: (id: string, departments: { departmentId: string; position: 'HEAD' | 'MEMBER' }[]) => adminApi(`/admin/staff/${id}/departments`, { method: 'PUT', body: { departments } }),
  revokePermission: (id: string, key: string) => del<{ alsoRevoked: string[] }>(`/admin/staff/${id}/permissions/${encodeURIComponent(key)}`),
  roles: () => api<RoleRow[]>('/admin/roles'),
  createRole: (body: unknown) => post<RoleRow>('/admin/roles', body),
  updateRole: (id: string, body: unknown) => patch(`/admin/roles/${id}`, body),
  deleteRole: (id: string) => del(`/admin/roles/${id}`),
  departments: () => api<DepartmentRow[]>('/admin/departments'),
  department: (id: string) => api<DepartmentRow>(`/admin/departments/${id}`),
  createDepartment: (body: unknown) => post<DepartmentRow>('/admin/departments', body),
  updateDepartment: (id: string, body: { name?: string; description?: string; isActive?: boolean }) => patch<DepartmentRow>(`/admin/departments/${id}`, body),
  deleteDepartment: (id: string) => del(`/admin/departments/${id}`),
  setDepartmentPermissions: (id: string, permissions: string[]) => adminApi(`/admin/departments/${id}/permissions`, { method: 'PUT', body: { permissions } }),
  addMember: (id: string, userId: string, position: 'HEAD' | 'MEMBER') => post(`/admin/departments/${id}/members`, { userId, position }),
  updateMember: (id: string, userId: string, position: 'HEAD' | 'MEMBER') => patch(`/admin/departments/${id}/members/${userId}`, { position }),
  removeMember: (id: string, userId: string) => del(`/admin/departments/${id}/members/${userId}`),
  audit: (q: Q) => api<Page<AuditEntry>>(`/admin/audit-log${qs(q)}`),
  settings: () => api<{ telebirr: TelebirrInstructions; separation: SeparationSettings }>('/admin/settings'),
  setSeparation: (strict: boolean) => adminApi<SeparationSettings>('/admin/settings/separation', { method: 'PUT', body: { strict } }),
  saveTelebirr: (body: Omit<TelebirrInstructions, 'configured'>) => adminApi<TelebirrInstructions>('/admin/settings/telebirr', { method: 'PUT', body }),
};
