# Free demo hosting plan: Vercel + Render + Neon + Cloudinary

Status: **code ready (step 1 done, 2026-12-01); accounts and configuration next** (plan agreed 2026-11-29). Goal: a free, always-on public link to show Mella before buying a domain, with no paid plans and no card.

| Part | Service | Notes |
| --- | --- | --- |
| Frontend (Next.js) | **Vercel** (Hobby, free) | `*.vercel.app` HTTPS address. Proxies `/api/v1` to the backend, so login cookies stay first-party. |
| Backend (NestJS) | **Render** free web service | Built from `backend/Dockerfile`; runs migrations on start. Sleeps when idle. |
| Database | **Neon** free Postgres | Pooled URL for the app, direct URL for migrations. |
| Auction photos | **Cloudinary** free plan | CDN, resizing, WebP/AVIF. Replaces the local upload disk, which Render free does not keep. |

## 1. Code changes ✅ done (branch `feature/cloud-storage`)

1. **Photo storage layer** (`backend/src/common/storage/image-storage.ts`): the local disk by default, **Cloudinary when `CLOUDINARY_URL` is set**. Each `AuctionImage` row records its store (`storage` column), so photos uploaded before a switch keep working.
   - The backend still validates every upload (magic bytes, size limit) before storing it.
   - **Draft photos stay private.** Photos are uploaded as Cloudinary `authenticated` assets, which cannot be opened by their plain address. The photo URLs the site uses do not change: the API checks access as before (drafts are staff-only), then redirects (302) to a signed address that is resized to 1600 px and served as WebP/AVIF.
2. **Profile pictures are in Postgres** (`UserAvatar` table, kept apart from the profile row so normal reads never load the bytes). They are still served only to their owner.
3. **CSP:** `https://res.cloudinary.com` added to `img-src`.
4. **No migration script.** The public deployment starts with an empty database, so there are no old photos to move. The migration (`20261201120000_cloud_storage`) re-keys existing local photo rows. Profile pictures already on a local disk are not copied; people re-upload them.
5. **Tests:** the storage stores, signed URLs and delivery (unit); photo access rules, storage keys and file deletion (e2e); the `CLOUDINARY_URL` format check.
6. **Safety:** `seed-showcase` refuses to run when `CLOUDINARY_URL` is set (that means a hosted deployment).

## 2. Accounts (you)

Create free accounts on Vercel, Render, Neon and Cloudinary (GitHub sign-in is easiest), and a free uptime pinger (UptimeRobot or cron-job.org).

## 3. Configuration checklist

**Neon**
- Create a project and copy **both** connection strings: pooled (app) and direct (migrations).

**Render (backend)**
- New Web Service from the GitHub repo, root `backend`, Docker.
- `DATABASE_URL` = Neon pooled URL. Migrations need the direct URL: use it for `prisma migrate deploy`, or as `DATABASE_URL` if pooling causes trouble.
- `JWT_ACCESS_SECRET` = new random value (`openssl rand -base64 48`).
- `APP_ORIGIN` and `CORS_ORIGINS` = the Vercel address, e.g. `https://mella.vercel.app`.
- `COOKIE_SECURE=true`.
- `TRUST_PROXY` = number of proxy hops (Vercel, then Render). **Verify after the first deploy** that the API sees real client IPs. Otherwise rate limiting and login lockout treat every visitor as one IP.
- `CLOUDINARY_URL` = the "API environment variable" from the Cloudinary dashboard (`cloudinary://KEY:SECRET@CLOUD`). Keep it secret.

**Vercel (frontend)**
- Import the repo, root `frontend`.
- `BACKEND_INTERNAL_URL` = the Render address (e.g. `https://mella-api.onrender.com`). It is read **at build time**, so set it before the first build.
- `NEXT_PUBLIC_SUPPORT_EMAIL`.

**Uptime pinger**
- Every 10 minutes, `GET https://<render-app>.onrender.com/api/v1/health` keeps the free backend awake. One always-on service fits Render's free monthly hours.

**Security before sharing the link**
- **Do not run `seed-demo`** on the public deployment (its password is published in the repo).
- Create the real super admin with `seed.js` and a private password, then the admin and staff accounts from the admin workspace.
- Publish the Telebirr payment instructions in Settings.

**Telegram Mini App**
- @BotFather → @MellaBidsBot → Bot Settings → Configure Mini App → set the Vercel address (replaces the temporary tunnel address). See [TELEGRAM_MINI_APP.md](TELEGRAM_MINI_APP.md).

## 4. Known limits of the free setup

- When the backend wakes after sleeping, the first load can take up to about a minute and the landing page may briefly show empty sections. The pinger mostly prevents this.
- Free-tier limits change. Re-check each provider's terms when signing up.
- Fine for demos and early testers. Before real-money auctions, move the backend to an always-on paid plan (and consider S3 or R2 for photos).
