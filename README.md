# Mella

Mella is an auction platform for Ethiopia. Customers pay an auction's registration fee through **Telebirr** and submit the transaction number, which registers them. As soon as Mella's finance team has verified the payment by hand, they can bid; there is no separate approval step, except for lots marked for manual review. There is **no payment gateway**: every incoming payment is checked manually against Mella's Telebirr statement, and every refund is transferred by a person and then recorded.

This repository contains:

- **Public site.** Landing page and auction catalogue.
- **Customer area.** Account, profile and sessions; per-auction registration; submitting Telebirr transactions; live bidding; refunds; disputes.
- **Admin workspace (`/admin`):**
  - departments, staff, custom roles and fine-grained permissions;
  - auction management;
  - Telebirr payment verification;
  - the manual refund workflow;
  - four-eyes approvals;
  - task assignment;
  - dashboards and reports;
  - an append-only audit trail.

**Read [docs/ADMINISTRATION.md](docs/ADMINISTRATION.md)** for the access-control model, separation-of-duties rules, every money workflow and the API reference.

Mella also opens inside Telegram as the Mini App of [@MellaBidsBot](https://t.me/MellaBidsBot). See [docs/TELEGRAM_MINI_APP.md](docs/TELEGRAM_MINI_APP.md) for how it works and how to test it on your phone.

```
mella-fullstack/
├── backend/    NestJS 10 · TypeScript · Prisma · PostgreSQL   (REST API, /api/v1)
├── frontend/   Next.js 15 (App Router) · TypeScript · Tailwind v4 · React Hook Form + Zod
├── docs/       ADMINISTRATION.md – RBAC, workflows, audit, API reference · TELEGRAM_MINI_APP.md
├── scripts/    telegram-tunnel.ps1 – temporary https address for testing the Mini App
├── docker-compose.yml
└── .env.example            (values used by docker compose)
```

## Quick start (Docker)

```bash
cp .env.example .env
# fill in POSTGRES_PASSWORD and JWT_ACCESS_SECRET:
#   openssl rand -base64 24     # database password
#   openssl rand -base64 48     # JWT secret
docker compose up --build
```

Open http://localhost:3000. On start, the backend applies database migrations and seeds the permission catalogue, system roles and six departments. Seeding is safe to repeat. Data lives in the `mella_pgdata` volume; avatars and auction photos live in `mella_uploads`.

**Create the first super admin** once, then sign in at http://localhost:3000/admin:

```bash
docker compose exec -e SEED_ADMIN_EMAIL=you@company.et -e SEED_ADMIN_PHONE=0911000000 \
  -e SEED_ADMIN_PASSWORD='a-long-unique-password' backend node dist/database/seed.js
```

In the admin workspace:

1. Publish the official Telebirr payment instructions under **Settings**.
2. Appoint a second super admin. Four-eyes approvals need two people.
3. Create staff accounts and place them in departments.

Serving over HTTPS? Set `APP_ORIGIN=https://your.domain` and `COOKIE_SECURE=true` in `.env`.

## Local development (without Docker)

Prerequisites: Node 22+, PostgreSQL 14+.

```bash
# 1. database
createdb mella

# 2. backend
cd backend
cp .env.example .env            # set DATABASE_URL and JWT_ACCESS_SECRET
npm ci
npx prisma generate
npx prisma migrate deploy       # or: npm run prisma:migrate:dev
npm run start:dev               # http://localhost:4000/api/v1/health

# 3. frontend (new terminal)
cd frontend
cp .env.example .env.local      # BACKEND_INTERNAL_URL=http://127.0.0.1:4000 (127.0.0.1, not localhost: Node may resolve localhost to IPv6)
npm ci
npm run dev                     # http://localhost:3000
```

The browser only ever talks to the Next.js origin. Next proxies `/api/v1/*` to the API (`rewrites()` in `frontend/next.config.ts`), so auth cookies are first-party and no cross-site cookie or CORS tricks are needed. `BACKEND_INTERNAL_URL` is read **at build time**.

## Environment variables

Backend (`backend/.env.example`): `DATABASE_URL`, `JWT_ACCESS_SECRET` (≥ 32 chars, required – the app refuses to boot without it, and rejects placeholder values in production), `CORS_ORIGINS`, `PORT`, token/session lifetimes, `LOGIN_MAX_ATTEMPTS` (wrong passwords from one IP before that IP is locked out of the account), `LOGIN_ACCOUNT_MAX_ATTEMPTS` (from all IPs together before the whole account locks, default 50), `LOGIN_LOCK_MINUTES`, `THROTTLE_LIMIT` (requests a minute per route: per user when signed in, per IP otherwise), `THROTTLE_PUBLIC_READ_LIMIT` (per-IP limit for public auction pages, default 600), `THROTTLE_AUTH_IP_LIMIT` (per-IP ceiling on sign-in routes, default 100), `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN`, `TRUST_PROXY` (number of proxy hops), `UPLOAD_DIR`, `TELEGRAM_BOT_TOKEN` (enables Telegram linking and one-tap sign-in in the Mini App; see [docs/TELEGRAM_MINI_APP.md](docs/TELEGRAM_MINI_APP.md)), `TELEGRAM_WEBHOOK_URL` (production only: where Telegram delivers the bot's messages, for "Connect Telegram" from the website), `CLOUDINARY_URL` (store auction photos on Cloudinary instead of the local disk; see [docs/DEPLOYMENT_PLAN.md](docs/DEPLOYMENT_PLAN.md)), `AVATAR_MAX_BYTES`, `ADMIN_SESSION_HOURS` (staff session cap, default 8), `ADMIN_IDLE_MINUTES` (staff idle sign-out, default 30), `REAUTH_WINDOW_MINUTES` (how long a password re-confirmation unlocks sensitive actions, default 10), `AUCTION_IMAGE_MAX_BYTES`, `PAYMENT_MAX_AGE_DAYS` (older transfers are flagged), and `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PHONE` / `SEED_ADMIN_PASSWORD` (only for the seed script).
Frontend (`frontend/.env.example`): `BACKEND_INTERNAL_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`.
No real secrets are committed anywhere.

## Tests

```bash
cd backend  && TEST_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/mella_test?schema=public' npm run test:all
            # unit + e2e; the test DB must exist and have migrations applied (prisma migrate deploy with that URL)
cd frontend && npm test             # Vitest + Testing Library
cd frontend && npm run typecheck
```

**Backend end-to-end tests** run against a real PostgreSQL database:

- **Accounts and sessions:** registration, login by email, phone or Telegram, protected routes, refresh rotation and reuse detection, lockout, profile changes, sessions, avatar validation.
- **Admin access control** (`admin-access.e2e-spec.ts`):
  - tiers;
  - department inheritance and immediate revocation;
  - departments holding permissions from any area;
  - heads having no extra powers;
  - admins creating staff but never admins;
  - the self-action ban;
  - system-only permissions;
  - separation-of-duties conflicts (strict mode);
  - re-authentication;
  - forced password change;
  - staff session cap and idle timeout;
  - suspension;
  - expiring grants;
  - custom roles;
  - audit immutability.
- **Flexible permissions** (`permissions.e2e-spec.ts`):
  - department inheritance plus individual grants and denials;
  - staff with no department;
  - moving staff between departments without losing individual grants;
  - cross-department permissions;
  - department create, edit and delete;
  - task assignment and reassignment across departments, with history;
  - tasks never granting permissions;
  - the admin delegation ceiling and peer protection;
  - escalation attempts by staff;
  - separation-of-duties conflicts resolved by denials;
  - split payment approval and rejection.
- **Flexible mode** (`flexible-mode.e2e-spec.ts`):
  - any combination of permissions;
  - one person verifying a payment and taking its refund through every step;
  - self-approval of requests;
  - linked permissions added, revoked and denied together;
  - the super-admin-only strict switch, which lists existing conflicts and re-enables every strict rule.
- **Financial workflows** (`financial-workflow.e2e-spec.ts`):
  - registration-fee verification, which is never automatic;
  - duplicate and future-dated references;
  - claim and assignment rules;
  - attestations;
  - information requests and underpayment;
  - the rule that the verifier cannot also approve eligibility;
  - bid validation and racing concurrent bids;
  - immutable bids and payment history;
  - scheduler close and finalisation;
  - winner payment;
  - bid void with approval;
  - cancellation with approval, then a four-person refund ending in completion;
  - record-level separation of duties on refunds (strict mode);
  - payment reopen with approval;
  - dashboard visibility per permission;
  - the CSV export.

**Frontend tests** cover validation schemas, the API client (single-flight refresh, no web storage), login and register flows, the middleware for `/dashboard` and `/admin`, the dashboard gate, profile management, step-up re-authentication with retry, the payment-submission rules and the admin permission gate.

The frontend test tooling (jsdom 31) needs **Node 22.22 or later**. On an older Node, run the tests in a container:

```bash
docker run --rm -v "$PWD/frontend:/src:ro" node:22-bookworm-slim sh -c "cp -r /src /app && cd /app && rm -rf node_modules && npm ci && npm test"
```

## API (all under `/api/v1`)

| Area | Endpoints |
| --- | --- |
| Auth | `POST auth/register` · `auth/login` · `auth/refresh` · `auth/logout` · `GET auth/me` |
| Profile | `GET/PATCH profile` · `PATCH profile/email` · `PATCH profile/phone` · `POST profile/password` · `POST/DELETE/GET profile/avatar` |
| Sessions | `GET sessions` · `DELETE sessions/:id` · `POST sessions/revoke-others` |
| Notifications | `GET notifications` · `POST notifications/:id/read` · `POST notifications/read-all` |
| Activity | `GET activity` |
| Auctions (public / customer) | `GET auctions` · `GET auctions/:id` · `GET auctions/:id/bids` · `POST auctions/:id/register` · `POST auctions/:id/bids` · `GET me/registrations` · `GET me/auctions/:id` |
| Payments & refunds (customer) | `GET/POST me/payments` · `PATCH me/payments/:id` · `GET/POST me/refunds` · `GET/POST me/disputes` · `GET payments/instructions` |
| Admin | `admin/*` – staff, roles, departments, auctions, registrations, payments, refunds, approvals, disputes, tasks, customers, reports, audit log, settings. Every route is listed with its required permission in [docs/ADMINISTRATION.md](docs/ADMINISTRATION.md#9-api-reference). |
| Health | `GET health` · `GET health/ready` |

## Authentication design

- **Access token**: short-lived (15 min) JWT in an HTTP-only cookie. **Refresh token**: opaque random value in an HTTP-only cookie scoped to `/api/v1/auth`; only its SHA-256 hash is stored. A non-secret marker cookie lets the Next middleware redirect signed-out visitors early. Nothing is stored in `localStorage`/`sessionStorage`.
- **Rotation & reuse detection**: every refresh issues a new token inside the same session row. Re-presenting an old token (outside a 10 s grace window for racing tabs) revokes the whole session and raises a security notification.
- **Instant revocation**: the guard checks the session row on every request, so "sign out other devices" and password changes take effect immediately.
- **Brute force**: per-route throttling plus account lock after 5 failed sign-ins (15 min); unknown identifiers still pay for a dummy Argon2 verification to flatten timing.
- **Passwords**: Argon2id. **Sensitive changes** (email, phone, password) require the current password; a password change signs out other devices.
- **CSRF**: SameSite=Lax cookies plus an Origin check on state-changing requests.
- **Hardening**: Helmet, strict CORS, global DTO validation (whitelist + forbid unknown), uniform error envelope, structured JSON logs that never include passwords or tokens, avatar uploads validated by magic bytes with server-generated filenames and authenticated reads.
- **RBAC.** Tiers (`SUPER_ADMIN`, `ADMIN`, `STAFF`, `CUSTOMER`), custom roles, departments (organisational groups whose permissions members inherit), and time-limited individual grants and denials. Admins delegate only within their tier's ceiling and only to staff below them. Effective permissions are recomputed on every request. The guard decorators are `@StaffOnly()`, `@RequirePermissions()`, `@RequireAnyPermission()` and `@RecentAuth()`.
- **Admin sessions.** Capped at 8 hours with a 30-minute idle timeout. Sensitive actions need a fresh password confirmation, and staff are forced to change their password at first sign-in.
- **Money and bidding integrity.** Each Telebirr reference can be used once. Bids, payment and refund history, task history and the audit log are append-only (database triggers). Approved payments and completed refunds are frozen. Bidding is serialised with row locks. Separation of duties runs in **flexible mode** by default: staff can do every step they were granted. A super admin can switch on **strict mode**, which brings back conflicting-permission checks, a different person for each step, and four-eyes approvals. See [docs/ADMINISTRATION.md](docs/ADMINISTRATION.md).

## Known trade-offs and limitations

- **User enumeration on registration**: the form reports "an account with this email/phone already exists" because that is better UX than silence. Login and lookup responses are uniform. If this matters to you, switch registration to an email-verification flow.
- **Email/phone verification**: changes are protected by re-entering the password; sending verification codes needs an email/SMS provider, which is deliberately not hard-wired. Accounts show a "Not verified" badge until you add one.
- **Legal pages** (`/terms`, `/privacy`) are early-access drafts and must be reviewed by counsel before launch. `support@mella.example` is a placeholder – set `SUPPORT_EMAIL`.
- **Payments are manual by design.** There is no gateway or Telebirr API. Nothing is approved and no money is sent automatically. The provider registry (`backend/src/payments/providers.ts`) is the extension point for Chapa or a Telebirr API later.
- **Bidding updates by polling.** Live pages refresh every 5 seconds; there is no WebSocket push yet.
- **Bid times.** A bid placed in the last moments does not extend the auction (no anti-sniping). The scheduler closes auctions within 30 seconds of their end time, and bids after the end time are refused.
- **Where uploads live.** Profile pictures are stored in the database. Auction photos go to the local disk volume by default, or to Cloudinary when `CLOUDINARY_URL` is set (needed on hosts without a persistent disk, and for running several backend instances). Cloudinary photos are private `authenticated` assets: the API checks access (draft photos are staff-only) and then redirects to a signed, resized address.
- **Landing-page launch copy.** The hero and FAQ still say "first auctions soon". Update them when you go live.

## Troubleshooting

- *Backend exits at start with "Invalid environment configuration"*: set `DATABASE_URL` and a real `JWT_ACCESS_SECRET`.
- *Signed in, but immediately signed out over plain HTTP*: keep `COOKIE_SECURE=false` unless you are on HTTPS.
- *Frontend returns 502/ECONNREFUSED on `/api/v1/...`*: `BACKEND_INTERNAL_URL` was wrong **at build time**; rebuild the frontend.
- *429 Too Many Requests*: rate limits are per client IP; with a reverse proxy set `TRUST_PROXY` to the number of hops so real client IPs are used.
- *Prisma can't download engines in a locked-down network*: the backend uses Prisma's driver-adapter client (no query-engine binary), but `prisma migrate deploy` still needs the schema engine from `binaries.prisma.sh` once.
