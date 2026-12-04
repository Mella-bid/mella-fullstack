# Mella administration, payments and auctions — technical guide

This guide explains how the admin workspace is secured and how the manual Telebirr money flows work.
Read it before changing permissions, workflows or anything that touches money.

- [1. Access control model](#1-access-control-model)
- [2. Separation of duties: flexible and strict mode](#2-separation-of-duties-flexible-and-strict-mode)
- [3. Registration fees and Telebirr verification](#3-registration-fees-and-telebirr-verification)
- [4. Auctions and bidding](#4-auctions-and-bidding)
- [5. Manual refunds](#5-manual-refunds)
- [6. Tasks](#6-tasks)
- [7. Audit trail and tamper resistance](#7-audit-trail-and-tamper-resistance)
- [8. Adding a payment provider later](#8-adding-a-payment-provider-later)
- [9. API reference](#9-api-reference)
- [10. Operating the system](#10-operating-the-system)

---

## 1. Access control model

Every permission check happens **in the API**, on every request (`RolesGuard`, `backend/src/common/guards/roles.guard.ts`).
The frontend hides what you cannot use, but that is a convenience only.

### Tiers (role levels)

| Tier | Who | What it means |
| --- | --- | --- |
| `SUPER_ADMIN` | System owners | Full system authority: appoints admins (`roles.manage`, which exists on this role only), manages roles, permissions, departments and settings, reads the audit log, decides four-eyes requests and oversees every operation. The role carries **no hands-on money permissions** (see below). Super admins never join departments. |
| `ADMIN` | Managers | Runs operations: creates and manages **staff** accounts, departments, auctions (including approving and publishing them), customers, registrations, payment and refund oversight, approvals, tasks and reports. Can delegate any operational permission to staff, within the limits below. |
| `STAFF` | Team members | Nothing beyond opening the workspace until a department, custom role or individual grant gives them specific functions. |
| `CUSTOMER` | Everyone who registers | No admin access. Customer accounts are never promoted: staff get separate accounts, and staff accounts can never register for or bid in auctions. |

A user's tier is the highest tier among their roles. The permissions of each system role are in `SYSTEM_ROLES` (`backend/src/access/catalog.ts`).

**Hands-on money permissions** (`payments.verify`, `payments.approve`, `payments.reject`, `refunds.approve`, `refunds.process`, `refunds.verify_transfer`) are never part of a system role. They are always given to a named person or a department on purpose, so separation of duties is a visible decision.

### Where permissions come from

**Permissions decide what someone can do; nothing else does.** A person's effective permissions are:

> (role permissions ∪ department permissions ∪ individual grants) − individual denials

1. **Roles.** The four system roles above, plus any *custom roles* a super admin creates at `ADMIN` or `STAFF` level.
2. **Departments.** Every member inherits the department's permissions (while the department is active).
3. **Individual grants (`ALLOW`).** Given to one person, with a reason and an optional expiry date. Staff without any department work entirely from grants.
4. **Individual denials (`DENY`).** Take one permission away from one person, whatever their role or departments say. Colleagues are unaffected. A denial can also expire. Workspace access itself (`admin.access`) cannot be denied: suspend the account instead.

**Linked permissions travel together** (`REQUIRES` in `catalog.ts`). Some permissions are useless without others: approving a payment needs verifying it, which needs seeing payments. So:

- granting a permission, to a person, a department or a custom role, also grants everything it needs (`payments.approve` → `payments.verify` → `payments.read`). The response and the audit entry list what was `alsoGranted`;
- removing a person's grant also removes their individual grants that depend on it (`alsoRevoked`);
- denying a permission also stops everything that depends on it.

The permission picker in the admin workspace ticks and unticks linked permissions the same way.

`AccessService.profile()` (`backend/src/access/access.service.ts`) recomputes this on every request. Revoking anything therefore takes effect on the next request, and nothing is cached in the session or token.

The staff detail page shows each effective permission with its source, and each denial with what it overrides.

### Departments

Departments are **organisational groups, not security boundaries**. A department bundles any combination of permissions, from any area, and its members inherit them. Membership never restricts anything else a person is allowed to do, and positions (`HEAD`, `MEMBER`) are labels only: a head has no extra powers.

With `departments.manage` you can create, rename, deactivate and delete departments and manage membership; with `permissions.manage` you set a department's permissions. Moving someone between departments (`PUT admin/staff/:id/departments`) changes only their memberships: their individual grants and denials are kept. Deleting a department removes its permissions from its members (their individual grants stay). It is refused while the department has open tasks, and closed tasks keep their history without a department.

The six starting departments are created once, on a fresh database:

| Key | Name | Starting permissions |
| --- | --- | --- |
| `AUCTIONS` | Auction Management | auctions.read/create/edit/publish/control/cancel/results, categories.manage, bids.read, bids.void |
| `REGISTRATION` | Customer Registration & Verification | customers.read, registrations.read, registrations.approve |
| `FINANCE` | Finance & Payment Verification | payments.read, payments.verify, payments.approve, payments.reject, payments.reopen, refunds.read, refunds.process |
| `REFUNDS` | Refund Management | refunds.read, refunds.create, refunds.review, refunds.verify_transfer |
| `SUPPORT` | Customer Support | customers.read, registrations.read, disputes.read, disputes.manage |
| `REPORTS` | Reports & Analytics | reports.read |

After that they belong to the admins: later edits and deletions are never overwritten (the seed records `rbac.defaultDepartmentsSeeded` in `SystemSetting`).

Examples that each take one change:

- give Finance staff `auctions.create`;
- give someone in Auctions `payments.verify` and `payments.approve`;
- let one person manage refunds (`refunds.read`, `refunds.approve`) with no department and no other finance permission.

The full catalogue, with descriptions, lives in `backend/src/access/catalog.ts` and is shown under **Admin → Roles & permissions**.

### Delegation: nobody grants beyond their authority

| Rule | Code | Enforced in |
| --- | --- | --- |
| You can only change the access or status of accounts **below your tier**. Admins manage staff; only super admins manage admins (and other super admins). | `TARGET_OUTRANKS_YOU` | `outranks()`, `GovernanceService` |
| Your tier caps what you can hand out or take away. Admins can delegate every operational permission, but not `staff.manage`, `permissions.manage`, `departments.manage`, `settings.manage` or `audit.read`: only a super admin can give those. Staff can delegate nothing, even holding `permissions.manage`. | `BEYOND_AUTHORITY` | `canDelegate()` |
| The ceiling covers every route to a permission: individual grants and denials, lifting a denial, department permissions (only the permissions being changed are checked), joining or leaving a department, and creating an account with a custom role. | `BEYOND_AUTHORITY` | `assertDelegable` |
| Changing a department's permissions, or switching it on or off, changes its members' access, so you must outrank every member. | `TARGET_OUTRANKS_YOU` | `assertOutranksMembers` |
| `roles.manage` exists only on the `SUPER_ADMIN` role. It cannot be granted directly, to a department, or to a custom role. Appointing admins or super admins needs it. | `SYSTEM_PERMISSION` | `canDelegate()`, `createStaff` |
| Nobody changes their own roles, grants, denials, departments or account status, a custom role they hold, or a department they belong to. | `SELF_ACTION_FORBIDDEN` | `GovernanceService` |
| System roles cannot be edited or deleted. Custom roles cannot be `SUPER_ADMIN` level. | `SYSTEM_ROLE` | `GovernanceService` |
| The last active super admin cannot be suspended or lose the role. | `LAST_SUPER_ADMIN` | `assertNotLastSuperAdmin` |
| Grants to customer accounts are ignored, even if one is written straight into the database. | | `AccessService.profile` |
| Request bodies are whitelisted. Unknown fields such as `roles` are rejected (400). | | global `ValidationPipe` |

Every grant, denial, revocation, department change, membership change and role change is written to the audit log in the same transaction.

### Secure admin sessions

- **Lifetime.** Staff sessions last at most `ADMIN_SESSION_HOURS` (default 8). "Remember me" is ignored for staff.
- **Idle timeout.** Staff are signed out after `ADMIN_IDLE_MINUTES` (default 30) without activity. This is checked on every request and on token refresh.
- **Step-up re-authentication.** Routes marked `@RecentAuth()` require the password to have been re-entered within `REAUTH_WINDOW_MINUTES` (default 10). Otherwise they return `403 REAUTH_REQUIRED`. The frontend then shows a password dialog and retries automatically (`frontend/lib/reauth.ts`). These routes are:
  - creating staff and changing their status;
  - assigning roles, granting, denying and revoking permissions;
  - changing department permissions and membership, moving staff between departments, deleting departments;
  - creating and editing roles;
  - changing Telebirr settings;
  - approving a payment;
  - approving a refund, recording its transfer and completing it;
  - approving any four-eyes request;
  - finalising auction results;
  - suspending customers.
- **First sign-in.** Staff accounts are created with a temporary password (`mustChangePassword`). The workspace stays locked (`PASSWORD_CHANGE_REQUIRED`) until they set their own.
- **Suspension.** Suspending a staff member or customer revokes all their sessions immediately.

---

## 2. Separation of duties: flexible and strict mode

Mella has two modes. A super admin switches between them under **Admin → Settings → Separation of duties** (`PUT admin/settings/separation`, recorded in the audit log as `settings.separation_changed`).

| | **Flexible** (default) | **Strict** |
| --- | --- | --- |
| Holding a conflicting pair below | Allowed | Refused (`SOD_CONFLICT`) |
| The same person doing two steps on one payment, refund or registration | Allowed: one person can carry a refund through every step | Refused (`SOD_SAME_PERSON`) |
| Approving your own approval request | Allowed | Refused (`SELF_APPROVAL`) |

Both modes keep everything else: staff only do what they were granted, nobody changes their own access, admins only manage staff below them, nobody acts on their own money, and every action is in the audit log.

Flexible mode suits a small team. Switch to strict as you grow. Turning strict mode on never removes access. Instead, the response, and the Settings page, list everyone who currently holds a conflicting pair so you can fix them. From then on, new conflicts and same-person steps are refused. The setting is stored as `access.strictSeparation` in `SystemSetting`.

### Conflicting permissions (strict mode)

No single person may hold both permissions in any pair below, wherever each permission comes from. The check runs inside the same transaction as the change and rolls it back (`SOD_CONFLICT`).

- `refunds.approve` with `refunds.process`
- `payments.verify` with `refunds.approve`
- `payments.approve` with `refunds.approve`

Individual denials count. For example, you can deny `payments.verify` and `refunds.process` to a refund approver and then add them to Finance. Denying `payments.verify` also removes `payments.approve`, which depends on it. Lifting one of those denials later is refused while it would create a conflict.

### Record-level rules

| Workflow | Always | Strict mode only |
| --- | --- | --- |
| Payments | A verifier (`payments.verify`) must claim a payment before deciding it, and only the assigned verifier can decide. Approving also needs `payments.approve`; rejecting needs `payments.reject`. Nobody verifies their own payment. | A reopened payment must be verified by someone other than the original verifier. |
| Eligibility | On ordinary lots, the verified fee approves the bidder automatically. | On lots marked *Require manual eligibility review*, the person who verified the fee cannot also approve that customer's eligibility. |
| Refunds | Nobody acts on a refund of their own money. Only the assigned reviewer submits the review; only the processor records the transfer. | Reviewer ≠ approver. The requester of a staff-opened refund cannot review, approve or transfer it. Approver ≠ processor. Processor ≠ the person who confirms the transfer. |
| Disputes | Only the assigned handler resolves a dispute, unless an admin with `disputes.manage` steps in. | |
| Approvals | | The requester cannot decide their own request. |

### Four-eyes approval requests

Some operations are recorded as a pending `ApprovalRequest` and only run when someone with the approver permission approves them. In strict mode that must be a **different** person; in flexible mode the requester may approve it too. The operation then executes inside the approval's transaction (`backend/src/approvals/approvals.service.ts`).

| Request | Raised by | Decided by | On approval |
| --- | --- | --- | --- |
| `AUCTION_CANCEL` | `auctions.cancel`, once anyone has paid or bid | `approvals.auctions` | Auction cancelled; every verified registration fee gets a refund request; registrants notified |
| `BID_VOID` | `bids.void` | `approvals.auctions` | A `BidVoid` record is written (the bid itself is kept) and the leading bid is recomputed |
| `PAYMENT_REOPEN` | `payments.reopen` | `approvals.finance` | Payment back to `PENDING_VERIFICATION`; eligibility revoked. Refused if a refund exists or the customer has already bid. |

---

## 3. Registration fees and Telebirr verification

Each auction has its own **registration fee** and **registration goal**. For the customer it takes three steps:

1. On the auction page, pay through Telebirr and submit the transaction number. Submitting registers them.
2. Finance verifies the transfer.
3. The customer can bid.

There is no payment gateway. **A submitted transaction number never approves anything by itself**: a finance officer must verify it.

```
Customer submits the payment form ─► registration PENDING_PAYMENT + payment PENDING_VERIFICATION
       │  (reference, sender phone, amount, transfer date)
Payment PENDING_VERIFICATION ──claim──► UNDER_REVIEW (assigned to one verifier)
       ▲                                   │ approve (three attestations + note)
       │ customer replies                  ├────────► APPROVED ─► registration APPROVED → may bid (automatic)
       └──── INFO_REQUIRED ◄── request-info ┤
                                           └─ reject ─► REJECTED (customer may submit a different transfer)
```

**Automatic approval.** When the fee is verified, the registration goes straight to `APPROVED`. The audit log records this as `registration.auto_approved`, with the verifier as the actor. Free auctions approve the moment the customer joins.

**Exceptions, which go to `PAYMENT_VERIFIED` and wait for the Registration team:**

- the auction is marked **Require manual eligibility review**. This per-auction switch is off by default and locks once anyone registers. Use it for very high-value or restricted lots;
- the customer's account is not active, for example suspended.

**Revoking a bidder.** A Registration officer (`registrations.approve`) can revoke an approved bidder before they place any bid. A reason is required. The customer is notified, their verified fee is opened for refund, and the audit log records `registration.revoked`. If they have already bid, their bids must be voided first, which needs four-eyes approval.

**Stored for every payment:** customer, category, expected amount, submitted amount, the Telebirr reference (normalised and upper-cased), sender phone, transfer date, submission date, status, assigned verifier, decision and notes. Every step is also kept in an append-only `PaymentEvent` history.

### Duplicate and fraud protection

- **One use per reference.** A database unique index on `(provider, reference)` means each Telebirr reference can be claimed exactly once, ever, including after a rejection. References normalise spaces, dashes and letter case. A reference already recorded as a refund transfer is also refused.
- **One payment in progress per registration.** At most one active (not rejected) payment is allowed per registration or auction payment.
- **Rate limit.** Each customer can make at most 5 submissions per hour, on top of the route throttles.
- **Future dates refused.** A transfer dated in the future is rejected outright.
- **Risk flags.** These are shown to staff and never to customers, and they never decide anything:
  - the amount doesn't match what is due;
  - the transfer came from a phone other than the account's;
  - the sender phone has been used by another customer;
  - the transfer is older than `PAYMENT_MAX_AGE_DAYS`;
  - the transfer is dated before the registration was made;
  - the customer had repeated rejections recently;
  - the reference has an unusual format;
  - the details were resubmitted after an information request.
- **No underpayments.** An underpaid payment cannot be approved; the verifier must request the balance or reject it.
- **Attestation.** Approving requires the verifier to confirm three things: that the reference is on the statement, that the amount received is right, and that the sender matches. They must also add a note and re-enter their password.
- **Frozen once approved.** A database trigger stops anyone changing the amounts, reference, sender phone, date or owner of an approved payment.

The official Telebirr account name, number and steps live in **Admin → Settings** (`settings.manage`) and are shown to customers before they pay. Until they are configured, customers are told to wait.

Payment categories are `REGISTRATION_FEE`, `AUCTION_PAYMENT` (the winner pays the winning amount through the same flow) and `OTHER`, which is reserved for the future.

---

## 4. Auctions and bidding

```
DRAFT ─publish─► PUBLISHED ─open (goal met, at/after opening time)─► LIVE ⇄ PAUSED
                     │                                               │
                     │                                    close / scheduler at end time
                     ▼                                               ▼
                CANCELLED ◄──── cancel (four-eyes once paid) ──── CLOSED ─finalise─► COMPLETED
```

### Rules

- **Publishing** needs at least one photo and an opening date in the future.
- **Editing.** Fees, prices and the goal lock once anyone registers. Dates lock once bidding starts. Finished auctions are read-only.
- **The scheduler** (`AuctionSchedulerService`, every 30 s) does only two things:
  - closes `LIVE` auctions whose end time has passed;
  - opens `PUBLISHED` auctions whose goal is met at the opening time.

  It never cancels an auction or touches money. Auctions whose goal is at risk appear on the admin dashboard for a person to decide.
- **Finalising** confirms the highest valid (not voided) bid, marks registrations `WON` or `LOST` and notifies bidders. It is refused while disputes or bid-void requests are open.

### Bids

- **Who can bid.** Bidding requires an `APPROVED` registration, a `LIVE` auction and the current time to be within the bidding window.
- **Amounts.** A bid must be at least the current bid plus the increment (or the starting bid if there are no bids yet), and no more than 10 × that minimum, to catch typos.
- **No self-outbidding.** You cannot outbid yourself.
- **Concurrency.** Each bid runs in a transaction holding a `SELECT … FOR UPDATE` lock on the auction row, so concurrent bids are serialised. Each bid gets a gap-free per-auction sequence number. The e2e tests race two equal bids and expect exactly one to succeed.
- **Immutable history.** A trigger blocks UPDATE and DELETE on bids. A correction is a `BidVoid` record created through a four-eyes approval.
- **Public history.** Bidders appear by their linked Telegram username, partly hidden ("@abe•••in"), or as "Bidder N" without one. Bidders see their own name in full; staff see every full username.
- **Disputes.** Registered customers can raise disputes. Support claims, investigates and resolves them, and the customer is notified.

---

## 5. Manual refunds

Mella **never sends money and never marks a refund as done on its own.** A refund records a decision, plus a transfer that a person made by hand in Telebirr.

```
REQUESTED ─start-review (reviewer)─► UNDER_REVIEW ─review submitted─► (decision by a different approver)
                                                                       ├─ approve ─► APPROVED ─start-processing (processor ≠ approver)─► PROCESSING
                                                                       └─ reject  ─► REJECTED                                              │
                                                                                                         record transfer (ref, phone, time)│
                                                                                                                                           ▼
                                                                    COMPLETED ◄─ verify & complete (≠ processor, attests to statement) ─ PROCESSING (transfer recorded)
```

### Where refunds come from

- **The customer.** They must repeat the original Telebirr reference and the phone the payment came from.
- **Staff** with `refunds.create`.
- **Automatically**, when an auction is cancelled or a registration is rejected after its fee was verified.

A registration fee cannot be refunded once the customer has bid in that auction, unless the auction was cancelled.

### What a refund records

The original payment reference and amount, the approved amount (never more than the original), the reason, the customer's Telebirr phone, the destination phone, the refund transfer reference (unique, and never equal to an incoming payment reference), the request date, approval details, the processor, the completion date and the status. Every step also goes into an append-only `RefundEvent` history.

### Database safeguards

- At most one open refund per payment (a partial unique index).
- Amounts must be positive and no larger than the original (check constraints).
- A completed refund cannot be changed (trigger).

Completing a registration-fee refund marks the registration `REFUNDED`.

---

## 6. Tasks

A task goes to **a department, a person, or both**: any department and any active staff member, with no department boundaries. It has a priority, an optional deadline, a status (`OPEN`, `IN_PROGRESS`, `BLOCKED`, `DONE`, `CANCELLED`) and, optionally, the permission the work needs. Its full activity history (`TaskEvent`) is append-only. It records creation, assignment and reassignment, department, priority, deadline, requirement and status changes, and comments.

**A task never grants a permission.** When it names one (`requiredPermission`), only people who already hold it can be assigned (`ASSIGNEE_LACKS_PERMISSION`). The check runs again whenever the assignee or the requirement changes. Without a requirement, the assignee still needs the right permissions to do whatever the task describes, because the API checks every operation as usual.

**Who can create, assign and reassign tasks:** anyone with `tasks.manage` (admins and super admins have it). The creator of a task can also manage it.

**Who can see a task:**

- everyone with `tasks.read` or `tasks.manage` (all tasks);
- whoever it is assigned to and whoever created it;
- members of the department it was given to.

**Who can change it:**

- The assignee can change the status (to track progress) and comment, but cannot cancel, reassign or reopen it.
- Task managers can change everything, including moving it to another person or department.

---

## 7. Audit trail and tamper resistance

- **What is logged.** Every administrative action writes an `AuditLog` entry with the actor, action, record type and id, department, before and after snapshots, details, IP, user agent and request id.
- **Same transaction.** The entry is written inside the same transaction as the change, so a change cannot be committed without its audit entry.
- **Redaction.** Passwords, tokens and hashes are redacted from the snapshots.
- **Append-only tables.** Postgres triggers (`mella_reject_mutation`, in the `admin_platform` migration) reject UPDATE and DELETE on `AuditLog`, `Bid`, `BidVoid`, `PaymentEvent`, `RefundEvent` and `TaskEvent`. Payments and refunds can never be deleted.
- **Still in place:** the customer-facing `ActivityLog` ("your activity") continues alongside the admin audit log.
- **Where to read it:** **Admin → Audit log** (`audit.read`), filterable by record type and action.

---

## 8. Adding a payment provider later

Payments go through a small provider registry (`backend/src/payments/providers.ts`). Today only `TELEBIRR_MANUAL` exists, with `verification: 'manual'`.

To add Chapa or a Telebirr API:

1. Add the value to the `PaymentProvider` enum and create a migration.
2. Implement `PaymentProviderAdapter`, with reference normalisation and `verification: 'automatic'`.
3. Add the provider's webhook or poller. After it has verified the payment *with the provider*, move the payment to `APPROVED` and write a `PaymentEvent` with `actorId = null` and the provider's evidence in `metadata`. This uses the same transaction steps as `PaymentsService.approve`.
4. Register the adapter in `REGISTRY`.

Statuses, refunds, eligibility, the dashboard, reports and the audit trail all work unchanged. Automatic refunds would need their own processor and are deliberately absent.

---

## 9. API reference

Everything is under `/api/v1`. Admin routes need a staff account and the listed permission. ⟲ means a recent password confirmation is also required.

**Public**

- `GET auctions?phase=upcoming|live|ended`
- `GET auctions/:id`, `GET auctions/:id/bids` (names partly hidden), `GET auctions/:id/images/:imageId`, `GET auctions/categories`
- `GET payments/instructions`

**Customer**

- **Auctions:** `POST auctions/:id/register` · `POST auctions/:id/withdraw` · `POST auctions/:id/bids` · `GET me/auctions/:id` · `GET me/registrations` · `GET me/bids`
- **Payments:** `GET/POST me/payments` · `PATCH me/payments/:id` (only after an information request)
- **Refunds:** `GET/POST me/refunds`
- **Disputes:** `GET/POST me/disputes`

**Admin**

| Area | Routes |
| --- | --- |
| Self | `GET admin/me` · `POST admin/reauth` · `GET admin/permissions` · `GET admin/dashboard` |
| Staff | `GET admin/staff[/:id]` (staff.read) · `POST admin/staff` (staff.manage ⟲; optional `departments` and individual `permissions`) · `PATCH admin/staff/:id/status` (staff.manage ⟲) · `POST admin/staff/:id/password` (staff.manage ⟲; temporary password for someone below your tier) · `POST/DELETE admin/staff/:id/roles[/:roleId]` (roles.manage ⟲) · `POST admin/staff/:id/permissions` with `effect: ALLOW` or `DENY`, `DELETE admin/staff/:id/permissions/:key` (permissions.manage ⟲) · `PUT admin/staff/:id/departments` (departments.manage ⟲) · `GET admin/staff/assignable?permission=` |
| Roles | `GET admin/roles` (staff.read) · `POST/PATCH/DELETE admin/roles[/:id]` (roles.manage ⟲) |
| Departments | `GET admin/departments[/:id]` · `POST admin/departments` (departments.manage ⟲) · `PATCH admin/departments/:id` (departments.manage) · `DELETE admin/departments/:id` (departments.manage ⟲) · `PUT admin/departments/:id/permissions` (permissions.manage ⟲) · `POST/PATCH/DELETE admin/departments/:id/members[/:userId]` (departments.manage ⟲) |
| Auctions | `GET/POST admin/auctions` · `GET/PATCH admin/auctions/:id` · `POST/DELETE admin/auctions/:id/images` · `PUT admin/auctions/:id/images/order` · `POST admin/auctions/:id/publish\|open\|pause\|resume\|close\|cancel` · `POST admin/auctions/:id/finalize` (auctions.results ⟲) · `GET admin/auctions/:id/bids` (bids.read) · `POST admin/bids/:id/void-request` (bids.void) · `admin/categories` (categories.manage) |
| Registrations | `GET admin/registrations` (registrations.read) · `POST admin/registrations/:id/approve\|reject` (registrations.approve) |
| Payments | `GET admin/payments[/:id]` · `GET admin/payments/check-reference` (payments.read) · `POST admin/payments/:id/claim\|release\|request-info` (payments.verify) · `POST …/approve` (payments.verify + payments.approve ⟲) · `POST …/reject` (payments.verify + payments.reject) · `POST …/assign` (payments.assign) · `POST …/reopen-request` (payments.reopen) |
| Refunds | `GET admin/refunds[/:id]` (refunds.read) · `POST admin/refunds` (refunds.create) · `POST …/start-review\|review` (refunds.review) · `POST …/approve` (refunds.approve ⟲) · `POST …/reject` (refunds.approve) · `POST …/start-processing` (refunds.process) · `POST …/record-transfer` (refunds.process ⟲) · `POST …/complete` (refunds.verify_transfer ⟲) |
| Approvals | `GET admin/approvals` · `POST admin/approvals/:id/approve` (⟲) · `POST …/reject` · `POST …/cancel` |
| Disputes | `GET admin/disputes` (disputes.read) · `POST admin/disputes/:id/claim\|resolve\|dismiss` (disputes.manage) |
| Tasks | `GET admin/tasks?scope=mine\|department\|created\|all` · `POST admin/tasks` (tasks.manage) · `GET/PATCH admin/tasks/:id` · `POST admin/tasks/:id/comments` |
| Customers | `GET admin/customers[/:id]` (customers.read) · `PATCH admin/customers/:id/status` (customers.manage ⟲) |
| Reports | `GET admin/reports/summary` · `GET admin/reports/payments.csv` (reports.read; cells escaped against formula injection) |
| Audit & settings | `GET admin/audit-log` (audit.read) · `GET admin/settings` · `PUT admin/settings/telebirr` (settings.manage ⟲) · `PUT admin/settings/separation` with `{ strict }` (super admin with settings.manage ⟲) |

Errors use the standard envelope, with a `code` such as `FORBIDDEN`, `REAUTH_REQUIRED`, `SOD_CONFLICT`, `SOD_SAME_PERSON`, `SELF_APPROVAL` (the last three in strict mode only), `SELF_ACTION_FORBIDDEN`, `SUPER_ADMIN_ONLY`, `BEYOND_AUTHORITY`, `TARGET_OUTRANKS_YOU`, `ASSIGNEE_LACKS_PERMISSION`, `DEPARTMENT_HAS_OPEN_TASKS`, `DUPLICATE_REFERENCE`, `NOT_ELIGIBLE`, `BID_TOO_LOW` or `APPROVAL_PENDING`.

---

## 10. Operating the system

### First super admin

Roles, permissions and departments are seeded automatically on every start, but no admin account is created. Make the first super admin once:

```bash
# Docker
docker compose exec -e SEED_ADMIN_EMAIL=you@company.et -e SEED_ADMIN_PHONE=0911000000 \
  -e SEED_ADMIN_PASSWORD='a-long-unique-password' backend node dist/database/seed.js
# Local
cd backend && SEED_ADMIN_EMAIL=… SEED_ADMIN_PHONE=… SEED_ADMIN_PASSWORD=… npm run prisma:seed
```

Then sign in and:

1. Publish the **Telebirr payment instructions** (Settings).
2. Appoint a **second super admin**. Approvals and governance changes need a second person. Then appoint the **admins** who run day-to-day operations.
3. Create staff accounts (admins can do this too). Place them in departments, add individual permissions where needed, and grant `refunds.approve` to a refund approver outside Finance.

### Minimum team for every flow

**In flexible mode (the default)** there is no minimum: one staff member with the right permissions can run every flow. A team of one super admin, one admin and one staff member works.

**In strict mode:** two finance verifiers, one registration officer, one auction manager, one refund reviewer, one refund approver, and a second person to decide approval requests. Small teams can combine roles that don't conflict. The system refuses the combinations that do.

### Flexible mode on upgrade

There is no migration for flexible mode. A database without the `access.strictSeparation` setting is in flexible mode, so after upgrading the strict rules stop applying until a super admin switches strict mode on. Linked permissions take effect at once: anyone holding a permission now also has what it needs.

### Upgrading to flexible permissions

The `flexible_permissions` migration keeps every user, role, department, grant and task. It:

- adds individual denials (`UserPermission.effect`, default `ALLOW`, so existing grants are unchanged);
- lets a task exist without a department and adds `Task.requiredPermission`;
- adds `payments.approve`, `payments.reject` and `tasks.read`;
- gives `payments.approve` and `payments.reject` to everyone who could verify payments before (through a role, a department or an individual grant), so nobody loses a capability;
- records that the starting departments were seeded, so deleting one is permanent.

On the next start the system roles are refreshed:

- `ADMIN` gains staff, department, delegation and operational management permissions;
- `SUPER_ADMIN` gains every permission except hands-on money handling.

Run the new API build before (or instead of) any old build against the migrated database. The old seed deletes permissions it does not know, which would strip the new ones from departments.

### Upgrading from the first release

The `admin_platform` migration turns the old `FINANCE_OFFICER` and `SUPPORT_AGENT` roles into editable custom roles, and removes the old `users.*` and `notifications.broadcast` permissions. Departments now do that job.
