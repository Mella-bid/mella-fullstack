/** API shapes for auctions, money flows and the admin workspace. Money arrives as decimal strings. */
export type Money = string;

export type AuctionStatus = 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'PAUSED' | 'CLOSED' | 'COMPLETED' | 'CANCELLED';
export type ItemCondition = 'NEW' | 'LIKE_NEW' | 'USED_GOOD' | 'USED_FAIR' | 'FOR_PARTS';
export type RegistrationStatus = 'PENDING_PAYMENT' | 'PAYMENT_VERIFIED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'REFUNDED';
export type PaymentStatus = 'AWAITING_PAYMENT' | 'EXPIRED' | 'PENDING_VERIFICATION' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'INFO_REQUIRED';
/** A payment that counts: not refused and not an unfinished or abandoned online checkout. */
export const isLivePayment = (p: { status: PaymentStatus }) => !['REJECTED', 'EXPIRED', 'AWAITING_PAYMENT'].includes(p.status);
export type PaymentCategory = 'REGISTRATION_FEE' | 'AUCTION_PAYMENT' | 'OTHER';
export type RefundStatus = 'REQUESTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'PROCESSING' | 'COMPLETED';
export type RoleLevel = 'SUPER_ADMIN' | 'ADMIN' | 'STAFF' | 'CUSTOMER';
export type TaskStatus = 'OPEN' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE' | 'CANCELLED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface PersonRef { id: string; fullName: string; email?: string; phone?: string }
export interface Category { id: string; name: string; slug?: string; description?: string | null; _count?: { auctions: number } }
export interface Spec { label: string; value: string }

export interface PublicAuction {
  id: string; title: string; summary: string; status: AuctionStatus; condition: ItemCondition; location: string | null;
  category: { id: string; name: string } | null;
  startingBid: Money; minIncrement: Money; registrationFee: Money; registrationGoal: number;
  registrationClosesAt: string | null; startsAt: string; endsAt: string; requireEligibilityReview?: boolean;
  currentBidAmount: Money | null; bidCount: number; confirmedRegistrations: number; winningAmount: Money | null;
  coverImageUrl: string | null;
  description?: string; specifications?: Spec[]; images?: string[]; cancelReason?: string | null;
}

export interface PublicBid { id: string; amount: Money; createdAt: string; sequence: number; /** "@abe•••in" (a partly hidden Telegram username) or "Bidder 3". */ bidder: string; bidderNumber: number; voided: boolean }

export interface Payment {
  id: string; userId: string; category: PaymentCategory; provider: string; auctionId: string | null; registrationId: string | null;
  currency: string; expectedAmount: Money; submittedAmount: Money; reference: string; senderPhone: string; transactionDate: string;
  submittedAt: string; customerNote: string | null; status: PaymentStatus; infoRequest: string | null; verificationNotes: string | null;
  decidedAt: string | null; resubmissions: number; createdAt: string; updatedAt: string;
  riskFlags?: string[];
  /** Online (Chapa) payments only. */
  providerRef?: string | null; paymentMethod?: string | null; checkoutUrl?: string | null;
  /** Chapa's fee taken out of what Mella received; not refunded when the customer asks for a refund. */
  providerFee?: Money | null;
  auction?: { id: string; title: string; status?: AuctionStatus; registrationFee?: Money } | null;
  refunds?: { id: string; status: RefundStatus; approvedAmount?: Money | null; requestedAmount?: Money; createdAt?: string }[];
}

export interface Registration {
  id: string; auctionId: string; userId: string; bidderNumber: number; status: RegistrationStatus; outcome: 'WON' | 'LOST' | null;
  eligibilityNote: string | null; eligibilityDecidedAt: string | null; createdAt: string; updatedAt: string;
  payments: Pick<Payment, 'id' | 'status' | 'category' | 'submittedAmount' | 'reference' | 'createdAt'>[] | Payment[];
}

export interface MyRegistration extends Registration {
  auction: { id: string; title: string; status: AuctionStatus; startsAt: string; endsAt: string; registrationFee: Money; currentBidAmount: Money | null; currentBidId: string | null; winnerId: string | null; winningAmount: Money | null; coverImageUrl: string | null };
}

export interface Standing { registration: (Registration & { payments: Payment[] }) | null; myHighestBid: Money | null; isLeading: boolean; auctionPayment: Payment | null; /** They must verify an email or phone before joining. */ needsVerification?: boolean }

export interface Refund {
  id: string; status: RefundStatus; origin: 'CUSTOMER' | 'STAFF' | 'AUCTION_CANCELLED'; reason: string; originalReference: string;
  originalAmount: Money; requestedAmount: Money; approvedAmount: Money | null; recommendedAmount?: Money | null;
  customerPhone?: string; destinationPhone: string; transferReference: string | null; transferredAt: string | null; transferRecordedAt?: string | null;
  completedAt: string | null; rejectionReason: string | null; createdAt: string;
  /** CHAPA: sent back through Chapa's refund API. MANUAL: transferred by hand in Telebirr. */
  method?: 'MANUAL' | 'CHAPA'; providerRef?: string | null;
  /** The most this refund may be (Chapa's fee is not refunded on a customer's request). */
  refundableAmount?: Money | null; providerStatus?: string | null; providerCheckedAt?: string | null;
  reviewNote?: string | null; reviewedAt?: string | null; approvalNote?: string | null; approvedAt?: string | null; processingStartedAt?: string | null;
  payment?: { id: string; category: PaymentCategory; reference?: string; provider?: string; paymentMethod?: string | null; submittedAmount?: Money; senderPhone?: string; auction?: { id: string; title: string; status?: AuctionStatus } | null };
  user?: PersonRef; requestedBy?: PersonRef; reviewer?: PersonRef | null; approver?: PersonRef | null; processor?: PersonRef | null; completedBy?: PersonRef | null;
  events?: TimelineEvent[];
}

export interface TimelineEvent { id: string; type: string; fromStatus?: string | null; toStatus?: string | null; note: string | null; createdAt: string; actor: PersonRef | null; metadata?: Record<string, unknown> | null }

export interface AdminPayment extends Payment {
  user: PersonRef & { status: string; createdAt: string };
  registration: { id: string; status: RegistrationStatus; bidderNumber: number; createdAt: string } | null;
  assignedTo: PersonRef | null; decidedBy: PersonRef | null;
  events?: TimelineEvent[];
  riskDetails?: { flag: string; description: string }[];
  sameSender?: { id: string; reference: string; status: PaymentStatus; submittedAmount: Money; createdAt: string; user: PersonRef }[];
}

export interface AdminAuction extends Omit<PublicAuction, 'images'> {
  description: string; specifications: Spec[]; categoryId: string | null; createdBy?: PersonRef; winner?: PersonRef | null;
  images?: { id: string; sortOrder: number; url: string }[]; registrationStats?: Partial<Record<RegistrationStatus, number>>;
  openDisputes?: number; pendingApproval?: { id: string; type: string; reason: string; createdAt: string } | null; paymentCount?: number;
  registrationCount?: number; publishedAt: string | null; closedAt: string | null; completedAt: string | null; cancelledAt: string | null; pausedAt: string | null;
  winnerId: string | null; winningBidId: string | null; currentBidId: string | null; updatedAt: string;
}

export interface AdminBid { id: string; amount: Money; sequence: number; createdAt: string; ipAddress: string | null; user: PersonRef & { telegramUsername?: string | null }; registration: { bidderNumber: number }; void: { reason: string; createdAt: string; voidedBy: PersonRef } | null }

export interface DepartmentAccess { id: string; key: string; name: string; position: 'HEAD' | 'MEMBER' }

export interface AdminMe {
  user: { id: string; fullName: string; email: string; mustChangePassword: boolean };
  level: RoleLevel; roles: string[]; permissions: string[]; departments: DepartmentAccess[];
  reauthAt: string | null; sessionExpiresAt: string | null;
}

export interface PermissionDef {
  key: string; domain: string; description: string; sensitive: boolean;
  /** Lives on the super admin role only; never granted. */
  systemOnly: boolean;
  /** Only a super admin may grant or remove it. */
  superAdminDelegation?: boolean;
  /** Hands-on money permission: never built into a system role. */
  moneyHandling?: boolean;
  /** Whether the signed-in person may grant, deny or bundle it. */
  delegable?: boolean;
  /** Permissions granted together with this one. */
  requires?: string[];
}

export interface SeparationSettings { strict: boolean; conflicts: { userId: string; fullName: string; permissions: [string, string] }[] }

export interface Approval {
  id: string; type: 'AUCTION_CANCEL' | 'BID_VOID' | 'PAYMENT_REOPEN'; status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  entityType: string; entityId: string; reason: string; payload: Record<string, unknown> | null; createdAt: string; decidedAt: string | null; decisionNote: string | null;
  requestedBy: PersonRef; decidedBy: PersonRef | null; canDecide: boolean;
}

export interface Task {
  id: string; title: string; description: string; priority: TaskPriority; status: TaskStatus; dueAt: string | null; completedAt: string | null;
  entityType: string | null; entityId: string | null; createdAt: string; updatedAt: string; overdue?: boolean; canManage?: boolean;
  department: { id: string; key: string; name: string } | null; assignee: PersonRef | null; createdBy: PersonRef; requiredPermission?: string | null;
  events?: { id: string; type: string; fromValue: string | null; toValue: string | null; note: string | null; createdAt: string; actor: PersonRef }[];
}

export interface StaffMember {
  id: string; fullName: string; email: string; phone: string; status: 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED'; mustChangePassword: boolean; lastLoginAt: string | null; createdAt: string;
  roles: { assignedAt: string; role: { id: string; name: string; level: RoleLevel; isSystem: boolean } }[];
  departmentMemberships: { position: 'HEAD' | 'MEMBER'; department: { id: string; key: string; name: string } }[];
  directPermissions?: { id: string; effect: 'ALLOW' | 'DENY'; reason: string | null; expiresAt: string | null; createdAt: string; permission: { key: string }; grantedBy: PersonRef | null }[];
}

export interface StaffDetailData {
  user: StaffMember; level: RoleLevel; canManage: boolean;
  effectivePermissions: { key: string; sources: string[] }[];
  deniedPermissions: { key: string; overrides: string[] }[];
}

export interface RoleRow { id: string; name: string; description: string; level: RoleLevel; isSystem: boolean; permissions: string[]; userCount: number }

export interface DepartmentRow {
  id: string; key: string; name: string; description: string; isSystem: boolean; isActive: boolean; permissions: string[];
  memberCount?: number; heads?: PersonRef[]; openTasks?: number;
  members?: { id: string; position: 'HEAD' | 'MEMBER'; createdAt: string; user: PersonRef & { status: string } }[];
  allowedPermissions?: string[];
}

export interface AuditEntry { id: string; action: string; entityType: string; entityId: string | null; departmentKey: string | null; before: unknown; after: unknown; metadata: unknown; ipAddress: string | null; createdAt: string; actor: PersonRef | null }

export interface Dispute {
  id: string; subject: string; description: string; status: 'OPEN' | 'UNDER_REVIEW' | 'RESOLVED' | 'DISMISSED'; resolution: string | null; createdAt: string; resolvedAt: string | null;
  auction: { id: string; title: string; status?: AuctionStatus }; raisedBy?: PersonRef; assignedTo?: PersonRef | null; resolvedBy?: PersonRef | null;
  bid?: { id: string; amount: Money; sequence: number; createdAt: string } | null;
}

export interface TelebirrInstructions { accountName: string; accountNumber: string; supportPhone: string; steps: string[]; configured: boolean }

export interface FinanceSummary {
  received: number; refunded: number; net: number; refundsCompleted: number;
  byCategory: { category: PaymentCategory; total: number; count: number }[];
  monthly: { month: string; category: PaymentCategory; total: number; count: number }[];
}

export interface DashboardData {
  customers?: { total: number; verified: number; newThisWeek: number };
  registrations?: { awaitingPayment: number; awaitingEligibility: number; approved: number; pending: number };
  payments?: { pending: number; flagged: number; infoRequired: number; assignedToMe: number };
  auctions?: { active: number; upcoming: number; completed: number; drafts: number; totalBids: number; winningBidders: number; goalAtRisk: { id: string; title: string; startsAt: string; registrationGoal: number; confirmed: number }[]; missedGoal: { id: string; title: string; endsAt: string; registrationGoal: number; payments: number }[] };
  refunds?: { pending: number; completed: number; completedAmount: number; awaitingMe: number };
  finance?: FinanceSummary;
  departments?: { id: string; key: string; name: string; members: number; actionsLast7Days: number; openTasks: number }[];
  disputes?: { open: number };
  myWork: { openTasks: number; overdueTasks: number; approvalsWaiting: number };
}
