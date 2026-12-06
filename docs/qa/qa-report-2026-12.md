# Mella pre-launch QA report — December 2026

**Date:** 6 December 2026 · **Branch:** `qa/pre-launch-2026-12` (from `main` at `5782eba`, merged as `e6c5971`); follow-up decisions M-3 to M-5 on `qa/decisions-m3-m5`
**Environment:** local Docker stack (`docker-compose.yml`, http://localhost:3000), backend tests against the disposable `mella-test-pg` database. Production (Vercel / Render) and its database were **not** touched.
**Data:** existing local showcase accounts (`test-accounts.local.md`) plus new `qa-*@mella.test` customers and `QA lot …` / `QA2 lot …` auctions created by the test scripts. All payment references are made-up test values; no real money moved.

## 1. Summary

| Severity | Found | Fixed on this branch | Open |
| --- | --- | --- | --- |
| Critical | 0 | 0 | 0 |
| High | 3 | 3 | 0 |
| Medium | 5 | 5 | 0 |
| Low | 11 | 10 | 0 (L-9 kept as designed) |

No critical security hole was found: authentication, authorisation, IDOR checks, CSRF origin checks, separation of duties and the concurrency guards on bids, registrations, payment decisions and finalisation all held up under direct API testing, including parallel requests.

The three High issues are all **money / business-logic gaps** at the edges of the auction lifecycle (refunds overlapping with bidding, fees verified after the auction ended, and lots whose closing date passed without reaching the goal still being sold as "Registration open").

## 2. What was tested, and how

| Area | Method | Result |
| --- | --- | --- |
| Backend regression | `typecheck`, `test` (92 unit), `test:e2e` (167 e2e, 14 suites) | all passed before changes |
| Frontend regression | `test` (110 Vitest tests, run in Docker because local Node 22.12 is too old), `typecheck` | all passed before changes |
| Customer + admin workflows | Scripted API runs (`flow.mjs`, `flow2.mjs`, ~115 checks) through the Next.js proxy, as real customers and the seeded super admin / auction admin / finance staff | see §4 |
| Pages | Built-in browser: public home, catalogue, auction detail, register, login, customer dashboard and auction room; all 16 admin pages as super admin; mobile 375 px width for 6 pages | see §3 |
| Performance | Median latency of hot endpoints (5 runs each), request counts per page | see §3, L-5 |

**Not tested, and why**

- **Telegram** sign-in, linking and alerts, **Gmail/Brevo email codes** and **Cloudinary** uploads: these need real external accounts/tokens. The local stack has no bot token or mail key. They are covered only by the existing e2e tests, which use fakes.
- **Password recovery end-to-end**: the code is delivered only by Telegram or email, so the full reset could not be completed locally. The API behaviour (same answer for unknown accounts, code limits) is covered by `password-reset.e2e-spec.ts`; the "unknown account" answer was checked live.
- **The four-person refund chain** (review → approve → transfer → confirm) was not driven live because no seeded staff account holds `refunds.approve` / `refunds.process`; it is covered by `financial-workflow.e2e-spec.ts` and `flexible-mode.e2e-spec.ts`. Live tests covered refund requests, duplicates, IDOR and the automatic refund on cancellation.
- **Network failure / offline UI**: not simulated in the browser; the API client's network error path is covered by frontend unit tests.
- **Tablet width**: only desktop and mobile widths were checked.
- **Amharic** screens were not reviewed (a native-speaker review is already pending).

## 3. Issues found

Format: **ID — title** · type · severity · status.

### High

#### H-1 — A customer with an open refund of their registration fee can still bid, and win
*Business-logic error · High · **Fixed***

- **Where:** bidding (`POST /auctions/:id/bids`), refunds.
- **Steps:** customer registers and pays the fee; finance verifies it (registration APPROVED) → customer requests a refund in *Refunds* before bidding opens (allowed, because they have no bids yet) → bidding opens → customer bids → auction closes and is finalised.
- **Expected:** once a refund of the fee is open, the customer can no longer bid (or the refund is refused once they have bid).
- **Actual:** the bid is accepted (201), the customer is named **winner**, and the refund stays open. Staff can then approve and pay the refund, so the winner got free entry; on completion the registration is marked REFUNDED while it holds the winning bid. Reproduced live (checks REF-4, REF-5).
- **Fix:** bidding is refused while a non-rejected refund exists for the registration's fee (`REFUND_OPEN`), and a refund can no longer be approved if the registration has bids in an auction that was not cancelled (`HAS_BIDS`).

#### H-2 — Registration fee verified after the auction closed grants bidding rights and keeps the money
*Business-logic error · High · **Fixed***

- **Where:** payment verification (`POST /admin/payments/:id/approve`).
- **Steps:** customer registers and submits the fee while the auction is open → finance does not verify it before the auction closes → after the close, finance claims and approves the payment.
- **Expected:** the fee is refunded (as already happens when the auction was cancelled) and the customer is told so.
- **Actual:** the registration becomes APPROVED for an auction that is already closed or completed, no refund is opened, and the customer is told "you can bid now". Reproduced live (PAY-20).
- **Fix:** when the auction is CLOSED, COMPLETED or CANCELLED, verifying the fee opens a refund automatically and sends a matching notice (new message `payment.verifiedEnded`, English + Amharic; the Amharic line needs the pending native review).

#### H-3 — Lots past their closing date (goal missed) are still sold as "Registration open"
*Bug / UI-UX · High · **Fixed***

- **Where:** home page hero, catalogue (`/auctions`, "All open" and "Opening soon"), auction room in the dashboard, payment submission.
- **Steps:** look at the "Smart TV 55″" or "Front-load washing machine" lots in the local data: both were scheduled 2–4 Dec, never reached their registration goal, and stay PUBLISHED. Open the home page or catalogue, then *Register to bid*.
- **Expected:** a lot whose closing time has passed is not offered; the customer cannot pay for it.
- **Actual:** the lot is featured as "Open for registration", the room shows the Telebirr instructions and *Register and submit payment*. A customer who follows the instructions sends money in Telebirr first, then gets "Registration for this auction has closed". A customer who had registered earlier can still submit a fee for it (`POST /me/payments` accepted it).
- **Fix:** the public list leaves out PUBLISHED lots whose closing time has passed (all phases except "Ended"); the auction room only offers registration and payment while the registration window is open; the API refuses fee submissions once the auction's closing time has passed.
- **Follow-up (M-3, now fixed):** staff are prompted on the dashboard to cancel such lots so paid fees are refunded.

### Medium

#### M-1 — Unknown status filters crash admin lists with a 500
*Bug · Medium · **Fixed***

- **Where:** `GET /admin/auctions|payments|registrations|refunds|disputes|customers|approvals|staff?status=…`
- **Steps:** call any of them with `status=BOGUS` (e.g. an edited URL or an outdated bookmark).
- **Expected:** 400 with a clear message.
- **Actual:** 500 "Something went wrong", and a Prisma validation error with the full query in the server log (7 occurrences).
- **Fix:** each list checks the status against its enum and answers 400 `VALIDATION_FAILED`.

#### M-2 — Withdrawing a registration can race a payment submission
*Bug (concurrency) · Medium · **Fixed***

- **Where:** `POST /auctions/:id/withdraw`.
- **Steps:** send *withdraw* and *submit payment* for the same registration at the same moment.
- **Expected:** one wins; the registration is never WITHDRAWN while a payment for it is waiting.
- **Actual:** withdraw read the registration without a lock, so the interleaving was possible (payment submission locks the row, withdraw did not). Not reproduced in one live attempt; found in code review.
- **Fix:** withdraw now runs in a transaction that locks the registration row, like payment submission.

#### M-3 — Missed goal: the customer promise "your fee is refunded" depends on a manual cancel nobody is prompted to do
*Business-logic gap · Medium · Fixed (owner's decision: prompt staff)*

- **Steps:** a PUBLISHED lot reaches its closing time without meeting its goal.
- **Expected (as the site promises on the login page and auction page):** fees are refunded.
- **Actual:** the scheduler deliberately leaves such lots alone; they stay PUBLISHED. The staff dashboard lists them under "Goal at risk" with "Opens 4 days ago", and counts them as "upcoming". Refunds only happen if someone cancels the auction.
- **Recommendation:** decide the policy. Either the scheduler files an AUCTION_CANCEL approval automatically for lots past their closing time, or the dashboard shows them as "Missed goal — cancel to refund" with a direct action.
- **Decision:** prompt staff.
- **Fix:** the admin dashboard has a new "Missed goal: cancel to refund" card listing PUBLISHED lots past their closing time, with the number of payments to refund and a link to the lot, where staff use the existing cancel action (four-eyes approval, which refunds every verified fee). Such lots no longer count as "upcoming" or appear under "Goal at risk" (this also fixes L-10).

#### M-4 — Dates of a published auction can be changed after customers have paid
*Inconsistency · Medium · Fixed (owner's decision: no date changes after a customer paid)*

- **Steps:** publish an auction, let a customer pay the fee, then `PATCH /admin/auctions/:id` with a new `startsAt` / `endsAt` (even in the past).
- **Expected (per the API's own message "Fees, prices and dates are locked once customers have registered"):** dates are locked, or at least cannot move into the past.
- **Actual:** fees and prices are locked, but dates stay editable while PUBLISHED, including an opening date in the past (the scheduler then opens bidding at once).
- **Recommendation:** decide whether rescheduling after payment is allowed. If yes, reword the message and refuse past dates; if no, add the schedule fields to the lock.
- **Decision:** no date may change once a customer has paid.
- **Fix:** `startsAt`, `endsAt` and `registrationClosesAt` are refused with `AUCTION_LOCKED` once the lot has any non-rejected payment (and, as before, once it has left PUBLISHED). Dates sent back unchanged (compared to the minute) still save, so other text edits work. The admin form greys out the schedule with "Locked: a customer has paid against these dates." Note: **resuming a paused auction can still extend `endsAt`**; that is kept on purpose as an operational control for the time lost while paused.

#### M-5 — Suspended customer can still be named winner
*Business-logic gap · Medium · Fixed (owner's decision: void automatically)*

- **Steps:** suspend a customer who holds the highest bid, then close and finalise.
- **Expected:** policy decision: their bids are voided or they are skipped.
- **Actual:** finalisation picks the highest non-voided bid regardless of account status (found in code review; suspension does revoke their sessions, so they cannot bid further).
- **Recommendation:** document that staff must void a suspended bidder's bids (existing four-eyes void), or warn on the finalise screen.
- **Decision:** void automatically.
- **Fix:** setting a customer to any non-active status voids, in the same transaction, all their bids in LIVE, PAUSED or CLOSED auctions (newest first, so the highest bid moves to the next bidder). Each void is recorded as an APPROVED `BID_VOID` approval marked `automatic`, any pending manual void request for those bids is cancelled, and the count is added to the audit entry. The suspend dialog warns that this cannot be undone; reactivating the account does not restore the bids. Completed auctions are not touched.

### Low

| ID | Title | Type | Where / steps | Expected → Actual | Recommendation |
| --- | --- | --- | --- | --- | --- |
| L-1 | Catalogue and home can show a lot's old state for ~20 s | UI/UX | Close an auction, reload `/auctions` at once | current state → the closed QA lot still showed "Registration open / opens any moment" on the first reload | Lower `revalidate` in `lib/landing-data.ts` or revalidate on status changes · **Fixed:** cache window lowered from 20 s to 5 s |
| L-2 | Login and register pages log two 401 errors for every anonymous visitor | Improvement | Open `/login` signed out; console | no errors → `GET /auth/me` 401 + `POST /auth/refresh` 401 | Skip the session check on auth pages when the `mella_auth` marker is absent, as public pages do · **Fixed:** auth pages skip the check without the marker |
| L-3 | New account is greeted "Welcome back" with a "last sign-in" of today | UI/UX | Register, land on the dashboard | "Welcome" → "Welcome back, … Your last sign-in before this was on Today" | Show the first-visit wording when the account was just created · **Fixed:** a sign-in within 10 minutes of account creation gets "Welcome to Mella" and no last-sign-in line |
| L-4 | Staff land on the customer dashboard after signing in | UI/UX | Sign in at `/login` as staff | `/admin` → `/dashboard` | Redirect staff to `/admin` when no `next` is given · **Fixed:** staff go to `/admin` when no safe `next` is given |
| L-5 | Every admin page loads the full dashboard just for the approvals badge | Performance | Open any admin page; network | one light count → `GET /admin/dashboard` (~200 ms, many aggregates) on every page, twice on the overview | Use the existing `ApprovalsService.pendingCount` via a small endpoint · **Fixed:** new `GET /admin/approvals/pending-count`; the admin menu uses it |
| L-6 | Refund detail is readable by any staff with `refunds.read` | Security (minor) | `GET /admin/refunds/:id` for a refund outside your queue | same visibility as the list → returned | Apply the list's visibility rule to `get` (payments already do) · **Fixed:** `get` uses the list's visibility rule (404 outside your queue) |
| L-7 | Expired PUBLISHED lot's own page still shows the "Registration open" badge | UI/UX | Open the lot's URL directly | "closed" badge → "Registration open" (the panel now says registration is closed) | Show a "Closed" badge for PUBLISHED lots past their closing time · **Fixed:** new "Registration closed" badge on the lot page and cards |
| L-8 | Bid amount accepts numeric strings such as `"1e3"` | Validation | `POST /auctions/:id/bids {"amount":"1e3"}` | 400 → accepted as 1,000 ETB | Accept JSON numbers only (the UI always sends numbers) · **Fixed:** bids accept JSON numbers only |
| L-9 | Fee for a lot whose registration has closed can still be paid if registered earlier | Business logic | Register before `registrationClosesAt`, pay after | probably allowed (by design?) → allowed | Confirm the policy; now refused only after the closing time (H-3) · **Kept as designed:** someone who registered before `registrationClosesAt` may still pay until the auction ends, so nobody loses a place they claimed in time; after the end it is refused (H-3) |
| L-10 | Admin dashboard counts expired PUBLISHED lots as "upcoming" | UI/UX | Dashboard "Active auctions" tile | 0 upcoming → 2 upcoming | **Fixed with M-3** |
| L-11 | Losers who never bid get outcome LOST | Inconsistency | Approved registrant with no bids, finalise | no outcome / "did not bid" → LOST | Only mark registrations with bids as LOST · **Fixed:** only registrants with bids are marked LOST and sent the "another bidder won" notice |

## 4. Workflow and edge-case results (live API runs)

First run before fixes. Failures marked † were caused by the test script itself (it re-used a reference that had lost a race), not the app; the script was corrected.

**Access control and auth (all passed):** anonymous → 401 on customer APIs; customer → 403 on admin APIs; finance staff → 403 on creating auctions; duplicate email/phone → 409 with field errors; weak password → 400; wrong password → generic 401; forgot-password answers 200 for unknown accounts; cross-origin POST → 403; customers cannot read/mark another's notifications, revoke another's session, pay or edit another's registration/payment, or request a refund of another's payment (404); logout ends the session; staff cannot register or bid; public bid history shows no names, emails or phones.

**Auctions (all passed):** invalid schedules, increments larger than the starting bid, missing fields and negative prices are refused; publish needs a photo and a future start; non-images are refused; drafts are hidden from the public; double publish, early open, double close, finalise before close and editing/cancelling a completed auction are refused; pause blocks bids; resume cannot shorten the end; the scheduler opened bidding when the start time passed and the goal was met; two parallel finalisations → exactly one; the winner is the highest valid bid; winner/loser outcomes, public result and the winner notification are correct.

**Registrations and payments:** duplicate and parallel registrations → exactly one; withdraw and re-register work; future-dated transfers refused; duplicate transaction numbers refused (case-insensitive); two parallel submissions for one registration → exactly one; approving needs a claim and all three attestations; parallel approvals → exactly one; underpaid payments cannot be approved; info request → customer correction → approval works; the customer view hides risk flags and assignees; verified fee → bidder approved automatically; review lots wait in PAYMENT_VERIFIED and parallel eligibility approvals → exactly one; winner payment: only the winner, only once, then verified and shown to the winner. **Failed: M-1 (500 on bad filters), H-2 (late verification).**

**Bidding:** before opening, unregistered, unapproved, below the start, below current + increment, more than two decimals, more than 10× the minimum, self-outbid, paused, closed and cancelled lots are all refused; parallel bids (same bidder, same and different amounts) → exactly one accepted; bid sequence has no gaps; bid void via four-eyes approval recomputes the leader. **Failed: H-1.**

**Cancellation:** cancelling with paid fees needs approval; once approved the lot shows CANCELLED with the reason and a refund is opened for every verified fee.

**Pages:** all 16 admin pages and the customer dashboard pages load with no failed API request and no new console error; no horizontal overflow at 375 px on the checked pages; the register form shows every missing-field message and lands on the dashboard on success. The app refuses to be framed (CSP `frame-ancestors 'none'`).

**Performance:** medians — public catalogue 34 ms, admin lists 45–56 ms, `/admin/dashboard` 206 ms (see L-5). No slow pages found with local data volumes (13 customers, ~11 auctions); production-sized data was not available.

## 5. Fixes and verification

All fixes keep the existing stack, structure and design; no features were added.

| ID | Change | Files | Verified by |
| --- | --- | --- | --- |
| H-1 | Bidding refused with `REFUND_OPEN` while a non-rejected refund exists for the registration's fee; refund approval refused with `HAS_BIDS` when the registration has bids and the auction was not cancelled | `backend/src/auctions/bidding.service.ts`, `backend/src/payments/refunds.service.ts` | e2e `qa-regressions` H-1 (fails on old code, passes now); live re-run REF-4, REF-5 |
| H-2 | Verifying a fee for a CLOSED or COMPLETED auction opens a refund and sends the new `payment.verifiedEnded` notice; the registration is not approved | `backend/src/payments/payments.service.ts`, `backend/src/notifications/messages.ts` | e2e H-2 (fails on old code, passes now); live PAY-20 |
| H-3 | Public list (both query paths) leaves out PUBLISHED lots past their closing time; fee submission refused after the closing time; auction room offers registration/payment only inside the registration window | `backend/src/auctions/bidding.service.ts`, `backend/src/payments/payments.service.ts`, `frontend/components/auctions/auction-room.tsx` | e2e H-3 (fails on old code, passes now); browser: the expired Smart TV lot no longer appears under "All open", and its room shows "Registration for this auction is closed." with no pay form |
| M-1 | New `statusFilter()` helper validates `status` against the Prisma enum in the 8 admin lists → 400 `VALIDATION_FAILED` | `backend/src/common/errors.ts` + 7 services | e2e M-1 (fails on old code, passes now); live VAL-1 ×7 |
| M-2 | Withdraw runs in a transaction that locks the registration row | `backend/src/auctions/bidding.service.ts` | e2e M-2 passes (the race is timing-dependent and did not reproduce on the old code either, so this test guards against regressions rather than proving the fix) |
| M-3 | Dashboard "Missed goal: cancel to refund" card; expired lots left out of "upcoming" and "Goal at risk" | `backend/src/operations/dashboard.service.ts`, `frontend/components/admin/overview.tsx`, `frontend/types/admin.ts` | e2e M-3; browser: the card lists the two expired local lots ("Closed 2 days ago · 2 payments to refund"), tile reads "0 upcoming" |
| M-4 | Schedule fields locked once a non-rejected payment exists; `paymentCount` returned to the admin form, which locks the schedule section | `backend/src/auctions/auctions.service.ts`, `frontend/components/admin/auctions.tsx`, `frontend/types/admin.ts` | e2e M-4 (changed date refused, unchanged dates accepted) |
| M-5 | Suspending a customer auto-voids their bids in unfinished auctions with a recorded automatic approval | `backend/src/auctions/bidding.service.ts`, `backend/src/operations/operations.module.ts`, `frontend/components/admin/operations.tsx` | e2e M-5 (suspended leader's bid voided, next bidder wins at finalise) |
| L-1 | Public pages re-fetch auction data every 5 s instead of 20 s | `frontend/lib/landing-data.ts` | code change only (cache timing) |
| L-2 | Auth layout passes `checkSession` from the `mella_auth` marker, like the public site | `frontend/app/[locale]/(auth)/layout.tsx` | typecheck only; not checked in the browser (the browser session was signed in, and the marker cookie is httpOnly) |
| L-3 | First-visit greeting for a sign-in within 10 min of account creation (en + am) | `frontend/components/dashboard/overview.tsx`, `frontend/messages/*.json` | Vitest suite and typecheck; not checked in the browser (needs a fresh account) |
| L-4 | Staff are sent to `/admin` when there is no safe `next` | `frontend/components/auth/login-form.tsx` | new Vitest test |
| L-5 | `GET /admin/approvals/pending-count`, used by the admin menu badge | `backend/src/approvals/approvals.module.ts`, `frontend/services/admin.ts`, `frontend/components/admin/shell.tsx` | e2e L-5; browser: an admin page load calls `pending-count` and no longer `/admin/dashboard` |
| L-6 | Refund `get` applies the queue visibility rule | `backend/src/payments/refunds.service.ts`, `backend/src/payments/payments.module.ts` | e2e L-6 (reader 404, processor 200) |
| L-7 | `MISSED_GOAL` badge status ("Registration closed", en + am) for PUBLISHED lots past their end; the public lot page's side panel also says "Registration closed" and drops the "Register to bid" button | `frontend/lib/format.ts`, `frontend/components/auctions/auction-showcase.tsx`, `auction-card.tsx`, `public-auction-detail.tsx`, `frontend/messages/*.json` | browser on the expired local Smart TV lot: badge and panel both read "Registration closed", no register button |
| L-8 | `IsBirr(min, coerce)`; bids use `coerce = false` | `backend/src/common/admin-dto.ts`, `backend/src/auctions/dto.ts` | e2e L-8 (`"1e3"` and `"3000"` → 400, `3000` → 201) |
| L-11 | Finalise marks LOST and notifies only registrants with bids; customer list shows "Auction ended" for ended lots with no outcome | `backend/src/auctions/auctions.service.ts`, `frontend/components/dashboard/customer-money.tsx` | e2e L-11 |

**Regression runs after the fixes**

| Suite | Before | After |
| --- | --- | --- |
| Backend `typecheck` | pass | pass |
| Backend `test` (unit) | 92 passed | 93 passed |
| Backend `test:e2e` | 167 passed / 14 suites | 172 passed / 15 suites (5 new in `test/qa-regressions.e2e-spec.ts`); after M-3 to M-5: 175; after the Low fixes: **179 passed / 15 suites** (4 more in the same file) |
| Frontend `test` (Docker) | 110 passed | 110 passed; after the Low fixes 111 (new staff sign-in test) |
| Frontend `typecheck` | pass | pass |
| Live customer + admin workflow (`flow.mjs`) | 79/94 (see §4) | 94/94 (the script itself was corrected for the reference race and the `"1e3"` case, see §4) |
| Live business-rule scenarios (`flow2.mjs`) | 19/22 | 22/22 |

After the M-3 to M-5 changes the full run was repeated: backend typecheck pass, 93 unit, 175 e2e; frontend 110 Vitest, typecheck pass. After the Low fixes: backend typecheck, 93 unit, 179 e2e; frontend 111 Vitest, typecheck: all pass. The live scripts (`flow.mjs`, `flow2.mjs`) were not re-run for M-3 to M-5 or the Low fixes; those changes are covered by the e2e tests and a browser check of the dashboard.

(No unit tests were added or changed on this branch; the 92 → 93 difference between the two runs was not investigated. Both runs had zero failures.)

## 6. Remaining open issues

Nothing Critical or High remains open.

Nothing Medium remains open: M-3, M-4 and M-5 were fixed as the owner decided (see §3).

Nothing Low remains open: L-1 to L-11 are fixed, except L-9, which is kept as designed (see §3; change it if the business wants a hard registration close).

1. Not checked in the browser: L-2 (no session calls on `/login` when signed out) and L-3 (new-account greeting); covered by code review, typecheck and tests only.
2. Not checked in the browser: the locked schedule on the admin auction edit form (covered by the M-4 e2e test only).

Also still to do outside this review: test Telegram, email codes and Cloudinary against real accounts on a staging host, drive the four-person refund chain with real staff accounts, check tablet widths, and get the Amharic text (including the new `payment.verifiedEnded` notice, the "Registration closed" badge and the new-account greeting) reviewed by a native speaker.
