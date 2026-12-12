# Telegram Mini App

Mella opens inside Telegram as a **Mini App** of the bot **[@MellaBidsBot](https://t.me/MellaBidsBot)**.
It is the normal website: people sign in with their email or phone and password, exactly as on the web.
The bot sends alerts and reset codes, and answers **Start** (used by "Connect Telegram" on the website, below).

| | |
|---|---|
| Supported (tested) | Telegram for Android and iOS |
| Known issue | **Telegram Desktop for Windows:** the site opens and the password is accepted, but its built-in browser does not keep the sign-in cookie, so the login page just stays. The cookie headers are identical to a normal browser and the page is not framed; the exact cause still needs inspecting inside Telegram Desktop (Settings → Advanced → Experimental → Enable webview inspecting). macOS and Linux desktop are untested. |
| Not supported yet | Telegram Web (web.telegram.org) shows Mini Apps inside a frame, which the site refuses (`frame-ancestors 'none'`), and sign-in cookies would not be sent there |

## What changes inside Telegram

`components/telegram/telegram-mini-app.tsx` (helpers in `lib/telegram.ts`) runs only when the site was opened from Telegram.
Telegram adds `#tgWebAppData=…` to the address it opens; that is the signal. On an ordinary browser it does nothing and loads nothing.

- Loads Telegram's script (`https://telegram.org/js/telegram-web-app.js`, allowed in the CSP) and calls `ready()` / `expand()`, so the app fills the screen.
- Turns off "swipe down to close" so long pages scroll normally, and paints Telegram's header in the brand navy.
- Shows **Telegram's back button** on every page except the home pages (`/`, `/login`, `/register`, `/dashboard`, `/admin`). It goes back, or to the area's home if there is no earlier page.
- **Links:** other websites open in the phone's browser (`openLink`). Mella links that ask for a new tab stay in the Mini App.
- Removes Telegram's launch data from the address, since nothing uses it.
- **Share** (auction pages, `components/telegram/share-auction-button.tsx`):
  - Inside Telegram it opens Telegram's share screen with `https://t.me/MellaBidsBot?startapp=auction_<id>`. Tapping that link opens the Mini App **on that auction**. Only well-formed `auction_<uuid>` start parameters are followed, and only at launch.
  - In a browser it uses the phone's share menu, or copies the web link.
- **Haptics:** a short vibration when a bid is placed (success), refused or too low (error), and on taps of the review and share buttons (`lib/telegram-runtime.ts`).
- **Add to home screen:** a button in the dashboard sidebar. It shows only inside Telegram 8.0+, and only while the shortcut is missing.

The bot username comes from `NEXT_PUBLIC_TELEGRAM_BOT` (default `MellaBidsBot`).

## Connect Telegram from the website (phones first)

Most customers sign up in their phone's browser. Right after sign-up they see **Get your alerts on Telegram** (`/dashboard/connect-telegram`, with **Later**). Customers who skip it see a dashboard banner until they connect or tap **Not now**, and **Settings → Telegram** has the same button.

1. **Connect Telegram** asks the API for a one-time link (`POST /api/v1/profile/telegram/connect`) and shows **Open Telegram**: `https://t.me/MellaBidsBot?start=c_<token>`. Phones open the Telegram app straight into the bot chat.
2. They tap **Start**. Telegram sends `/start c_<token>` to our webhook (`POST /api/v1/telegram/webhook`) with their Telegram id. The bot answers "Almost done! Go back to Mella…".
3. The website, which checks every few seconds and again as soon as they come back to it, shows **Is this your Telegram account? @name** with **Yes, that's me** / **No, cancel**. Only **Yes** links it (`…/connect/:id/confirm`). The bot then says "Connected ✅", and the account gets a security notification and an email.

**How it stays safe** (`backend/src/profile/telegram-connect.service.ts`)
- The link is created only for a signed-in user. It is random (62 characters), works **once**, for **10 minutes**, and a new one cancels the old. Only its hash is stored.
- The Telegram id comes from Telegram itself: the webhook refuses any call without the secret header Telegram got from us when the webhook was set (derived from the bot token).
- The first Telegram account to press Start keeps the link; anyone else is told it has expired.
- Nothing is linked until the **owner approves it on their own signed-in screen**, so a leaked or screenshotted link links nothing. Declining tells the Telegram account that nothing was connected.
- A Telegram account already linked to another Mella account is refused (and the owner is told why).
- Pressing Start also lets the bot message them, so alerts and Telegram reset codes work from then on.

**Setup (production):** set `TELEGRAM_WEBHOOK_URL=https://<api host>/api/v1/telegram/webhook` (Render → mella-api → Environment). The API registers it with Telegram on start (`setWebhook`). **Leave it unset locally**: a dev machine using the live bot token would otherwise take the bot's messages away from the real site.

## Linking Telegram and one-tap sign-in

People never type a Telegram username: anyone could type anyone else's. Instead:

1. Inside the Mini App, a customer signs in once with their email or phone and password.
2. The dashboard asks **"Link this Telegram account (@name)?"**. One tap sends Telegram's **signed launch data** (`initData`) to `POST /api/v1/profile/telegram`.
3. From then on, the login page inside Telegram shows **"Continue as <name> with Telegram"** (`POST /api/v1/auth/telegram`): no password needed.
4. **Settings → Telegram** shows the link and can **unlink** it (`DELETE /api/v1/profile/telegram`).

**New to Mella in Telegram?** When "Continue with Telegram" finds no account, it does not stop at an error. It offers **Create my Mella account**: the normal sign-up form, in Telegram mode.
- **Name:** filled in from Telegram.
- **Note:** says the account will be linked.
- **"Use my Telegram phone number":** `WebApp.requestContact`, Bot API 6.9+. Telegram signs the shared contact like init data. When the number is submitted unchanged and the contact belongs to the same Telegram user, the API marks the phone **verified** (`phoneVerifiedAt`), with no SMS needed. A number that was typed or edited is accepted, but not verified.

`POST /api/v1/auth/register` takes the optional `telegramInitData` and `telegramContact`, and links the new account in the same step. Email and password are still required: they are needed to sign in on the web and to recover the account.

**How it stays safe** (`backend/src/auth/telegram-init-data.ts`)
- **Signature.** Telegram signs `initData` with a key derived from the bot token (HMAC-SHA256, "WebAppData"). The API recomputes it, so forged or edited data is refused (`TELEGRAM_INVALID`).
- **Freshness.** One-tap sign-in refuses data older than 15 minutes, linking and sign-up older than 1 hour (`TELEGRAM_EXPIRED`), so a copied note cannot be replayed later.
- **Permanent key.** Accounts are keyed by the **numeric Telegram id**, never by the username (usernames change and can be taken by someone else). The username is only a display copy, refreshed on every sign-in.
- **One account each.** One Telegram account links to one Mella account (`TELEGRAM_ALREADY_LINKED`).
- **Link requires a password sign-in first.** Nobody can attach their Telegram to someone else's account.
- **Customers only.** Staff and admins always sign in with their password (`TELEGRAM_SIGNIN_CUSTOMERS_ONLY`). Suspended accounts are refused.
- **What we receive:** Telegram id, name, username and language. Never their password, messages, contacts or phone.
- A notification and an activity entry record every link, unlink and Telegram sign-in.

**Setup:** add the bot token from @BotFather as `TELEGRAM_BOT_TOKEN`:
- in **Render** → mella-api → Environment;
- locally, in the project's `.env`.

Without it, the Telegram buttons answer "Telegram sign-in is not set up yet". **Keep the token secret**: whoever has it could forge sign-in data. If it leaks, revoke it in @BotFather (`/revoke`) and update Render.

Typed usernames from before this change were cleared (migration `20261202120000_telegram_link`), because they were never verified.

## Bot profile (set in @BotFather, no code)

`/mybots` → **@MellaBidsBot**, then:

| Setting | Where | Value |
|---|---|---|
| Name | Edit Bot → Edit Name | `Mella Auctions` |
| Profile picture | Edit Bot → Edit Botpic | The Mella logo, square (at least 512×512 PNG/JPG) |
| About (max 120 characters, shown on the profile) | Edit Bot → Edit About | See below |
| Description (max 512, shown in the empty chat before Start) | Edit Bot → Edit Description | See below |
| Description picture (optional, 640×360) | Edit Bot → Edit Description Picture | A banner with a few lots |
| Menu button | — | Nothing to do: the API sets **Open App** (beside the text box) when it starts |
| Main Mini App | Bot Settings → Configure Mini App | URL = the live site; add screenshots or a short video if BotFather offers media previews |
| Commands | — | Leave empty: nothing would answer them until bot features are built |

**About**

```
Ethiopia’s online auction house. Bid on real items, pay the entry fee with Telebirr, and win.
```

**Description**

```
Welcome to Mella, Ethiopia’s online auction house.

🔨 Browse live and upcoming auctions: phones, laptops, home appliances and more
💳 Register for a lot and pay the entry fee with Telebirr
✅ Our team checks every payment by hand, then you can bid
🏆 Bid live, watch the countdown and win at a fair price

Tap “Open App” below to start.
```

Shareable link to the app: `https://t.me/MellaBidsBot?startapp`.

## Test it on your phone (local stack)

Telegram only opens public `https://` addresses, so the local site needs a temporary tunnel.

1. Start the app as usual: `docker compose up -d`.
2. Install Cloudflare's tunnel once: `winget install Cloudflare.cloudflared`.
3. From the project folder, run:
   ```powershell
   .\scripts\telegram-tunnel.ps1
   ```
   It prints an address like `https://random-words.trycloudflare.com`. It also restarts the backend so the API accepts that address (`TUNNEL_ORIGIN` in `docker-compose.yml`).
4. In Telegram, open **@BotFather**:
   1. Send `/mybots` and choose **@MellaBidsBot**.
   2. Tap **Bot Settings → Configure Mini App → Enable Mini App** (or **Edit Mini App URL**).
   3. Paste the address.
5. Open **@MellaBidsBot** and tap **Open** (or the menu button). Sign in with a test account.
6. Press **Ctrl+C** in the script window to stop. The tunnel closes and the API goes back to localhost only.

The quick-tunnel address **changes on every run**, so paste the new one into BotFather each time.
A fixed address needs a named Cloudflare tunnel (free account + your own domain) or the hosted site.

## Going live

Point the Mini App at the real site: BotFather → Configure Mini App → `https://<your domain>`. No code changes.
The hosted site must be served over HTTPS with `APP_ORIGIN` and `COOKIE_SECURE=true` set as usual.

## Things to know

- **The bot token** that BotFather gave you is not used by the Mini App. Keep it private. When bot features (notifications, commands) are added, it goes in `.env` only.
- **Sign-in may not always last.** Telegram occasionally clears its in-app browser storage, so people may need to sign in again. "Remember me" helps.
- **Rate limits during tunnel tests:** every request through the tunnel reaches the API from the same address, so several testers share the sign-in limit (10 per minute).
- **Later, if wanted:**
  - "Sign in with Telegram": verify the signed `initData` that Telegram sends and link it to an account.
  - Bot notifications and commands.
  - Telegram Web support: allow `frame-ancestors https://web.telegram.org` and use `SameSite=None` cookies.

## Forgot password by Telegram

`/forgot-password` sends a 6-digit code from the bot to the customer's linked Telegram account (`backend/src/auth/password-reset.service.ts`). A successful reset signs out every device.

- Customers with linked Telegram only. Staff, suspended and unlinked accounts get no code, and the page answers the same for everyone.
- A code works once, for 10 minutes, with 5 guesses. Each account gets one code a minute and 5 a day; only the newest works.
- Telegram delivers only if the person allowed the bot to write to them. The Mini App asks once, after linking, sign-up or one-tap sign-in. Pressing **Start** in @MellaBidsBot also works.

## Alerts

Customers with a linked Telegram get their auction, payment and refund notifications from the bot too, with a button to the right page. This includes "bidding is open" and a reminder about 15 minutes before closing.

- When an auction is published, every one of these customers gets a card: photo, short description, starting bid, entry fee and a **Register to bid** button.
- They can turn alerts off in **Settings → Telegram**. Staff accounts never get them.
- The bot can only write to people who pressed **Start** or allowed messages.
- The button opens the first address in `CORS_ORIGINS`, so list the public `https://` address first. Without https, alerts arrive without a button.
- Each alert is sent at most once, and only within 10 minutes of the event. Everything stays in the app's notifications.
