# Mella

Mella is an auction platform for Ethiopia. This repository contains the first release: a distinctive public site and a secure customer account area (registration, sign-in, dashboard, profile and session management). Auctions themselves are marked **Coming soon** in the UI – nothing in the product pretends otherwise.

```
mella-fullstack/
├── backend/    NestJS 10 · TypeScript · Prisma · PostgreSQL   (REST API, /api/v1)
├── frontend/   Next.js 15 (App Router) · TypeScript · Tailwind v4 · React Hook Form + Zod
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

Open http://localhost:3000. The backend applies database migrations on start and seeds the RBAC roles/permissions idempotently. Data lives in the `mella_pgdata` volume, avatars in `mella_uploads`.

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
cp .env.example .env.local      # BACKEND_INTERNAL_URL=http://localhost:4000
npm ci
npm run dev                     # http://localhost:3000
```

The browser only ever talks to the Next.js origin. Next proxies `/api/v1/*` to the API (`rewrites()` in `frontend/next.config.ts`), so auth cookies are first-party and no cross-site cookie or CORS tricks are needed. `BACKEND_INTERNAL_URL` is read **at build time**.

## Environment variables

Backend (`backend/.env.example`): `DATABASE_URL`, `JWT_ACCESS_SECRET` (≥ 32 chars, required – the app refuses to boot without it, and rejects placeholder values in production), `CORS_ORIGINS`, `PORT`, token/session lifetimes, `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES`, `THROTTLE_LIMIT`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `COOKIE_DOMAIN`, `TRUST_PROXY` (number of proxy hops), `UPLOAD_DIR`, `AVATAR_MAX_BYTES`.
Frontend (`frontend/.env.example`): `BACKEND_INTERNAL_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`.
No real secrets are committed anywhere.

## Tests

```bash
cd backend  && TEST_DATABASE_URL='postgresql://USER:PASSWORD@localhost:5432/mella_test?schema=public' npm run test:all
            # unit + e2e; the test DB must exist and have migrations applied (prisma migrate deploy with that URL)
cd frontend && npm test             # Vitest + Testing Library
cd frontend && npm run typecheck
```

Backend e2e covers registration, login (email/phone/Telegram), protected routes, refresh rotation and reuse detection, lockout, profile changes, sessions, avatar upload validation and authorization/RBAC. Frontend tests cover validation schemas, the API client (single-flight refresh, no web-storage), login and register flows, the protected-route middleware and dashboard gate, and profile management.

## API (all under `/api/v1`)

| Area | Endpoints |
| --- | --- |
| Auth | `POST auth/register` · `auth/login` · `auth/refresh` · `auth/logout` · `GET auth/me` |
| Profile | `GET/PATCH profile` · `PATCH profile/email` · `PATCH profile/phone` · `POST profile/password` · `POST/DELETE/GET profile/avatar` |
| Sessions | `GET sessions` · `DELETE sessions/:id` · `POST sessions/revoke-others` |
| Notifications | `GET notifications` · `POST notifications/:id/read` · `POST notifications/read-all` |
| Activity | `GET activity` |
| Health | `GET health` · `GET health/ready` |

## Authentication design

- **Access token**: short-lived (15 min) JWT in an HTTP-only cookie. **Refresh token**: opaque random value in an HTTP-only cookie scoped to `/api/v1/auth`; only its SHA-256 hash is stored. A non-secret marker cookie lets the Next middleware redirect signed-out visitors early. Nothing is stored in `localStorage`/`sessionStorage`.
- **Rotation & reuse detection**: every refresh issues a new token inside the same session row. Re-presenting an old token (outside a 10 s grace window for racing tabs) revokes the whole session and raises a security notification.
- **Instant revocation**: the guard checks the session row on every request, so "sign out other devices" and password changes take effect immediately.
- **Brute force**: per-route throttling plus account lock after 5 failed sign-ins (15 min); unknown identifiers still pay for a dummy Argon2 verification to flatten timing.
- **Passwords**: Argon2id. **Sensitive changes** (email, phone, password) require the current password; a password change signs out other devices.
- **CSRF**: SameSite=Lax cookies plus an Origin check on state-changing requests.
- **Hardening**: Helmet, strict CORS, global DTO validation (whitelist + forbid unknown), uniform error envelope, structured JSON logs that never include passwords or tokens, avatar uploads validated by magic bytes with server-generated filenames and authenticated reads.
- **RBAC foundation**: `SUPER_ADMIN`, `ADMIN`, `FINANCE_OFFICER`, `SUPPORT_AGENT`, `CUSTOMER` roles with permissions; `@Roles()` / `@RequirePermissions()` decorators and a global roles guard.

## Known trade-offs and limitations

- **User enumeration on registration**: the form reports "an account with this email/phone already exists" because that is better UX than silence. Login and lookup responses are uniform. If this matters to you, switch registration to an email-verification flow.
- **Email/phone verification**: changes are protected by re-entering the password; sending verification codes needs an email/SMS provider, which is deliberately not hard-wired. Accounts show a "Not verified" badge until you add one.
- **Legal pages** (`/terms`, `/privacy`) are early-access drafts and must be reviewed by counsel before launch. `support@mella.example` is a placeholder – set `SUPPORT_EMAIL`.
- Auctions, bidding and payments are not part of this release and are labelled as coming soon.

## Troubleshooting

- *Backend exits at start with "Invalid environment configuration"*: set `DATABASE_URL` and a real `JWT_ACCESS_SECRET`.
- *Signed in, but immediately signed out over plain HTTP*: keep `COOKIE_SECURE=false` unless you are on HTTPS.
- *Frontend returns 502/ECONNREFUSED on `/api/v1/...`*: `BACKEND_INTERNAL_URL` was wrong **at build time**; rebuild the frontend.
- *429 Too Many Requests*: rate limits are per client IP; with a reverse proxy set `TRUST_PROXY` to the number of hops so real client IPs are used.
- *Prisma can't download engines in a locked-down network*: the backend uses Prisma's driver-adapter client (no query-engine binary), but `prisma migrate deploy` still needs the schema engine from `binaries.prisma.sh` once.
