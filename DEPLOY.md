# 🚀 $0 Production Deployment Guide — قهوة وسايبر (Ahwa & Cyber Kings)

This guide takes you from zero to a live, production-grade deployment of **قهوة وسايبر (Ahwa & Cyber Kings)** for **$0/month**, including live OTP emails (Brevo), 1-tap InstaPay / Vodafone Cash approvals on your phone (Telegram Bot), unlimited frontend bandwidth (Cloudflare Pages), and a **$0 automated Android APK** built and hosted on GitHub Releases.

---

## ⚡ Fastest Path via GitHub (`seif421/ahwa-cyber-kings`)

This repository ships with two ready-to-run GitHub Actions workflows so you can go live and ship an Android `.apk` with almost zero local tooling:

### 1. Auto-Deploy Backend + Frontend on Every Push (`.github/workflows/ci-deploy.yml`)
1. Complete the one-time Cloudflare setup below: create your D1 database + R2 bucket (Step 2), update `database_id` & `DEV_MODE = "false"` in `worker/wrangler.toml`, and upload your production Worker secrets (Step 5).
2. Choose **either** deployment path:
   - **Option A — Full GitHub Actions Auto-Deploy (Recommended):**
     In GitHub → **Settings → Secrets and variables → Actions**:
     - Add **Repository Secrets**:
       - `CLOUDFLARE_API_TOKEN` (Cloudflare API Token with *Workers Scripts: Edit*, *D1: Edit*, and *Cloudflare Pages: Edit*)
       - `CLOUDFLARE_ACCOUNT_ID` (shown on your Cloudflare Dashboard sidebar)
     - Add **Repository Variable** (under the *Variables* tab):
       - `VITE_API_BASE_URL` = `https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev`
       - *(Optional)* `CLOUDFLARE_PAGES_PROJECT` = `ahwa-cyber-kings`
     - Push to `main` (or click **Actions → CI & Cloudflare Auto-Deploy → Run workflow**). GitHub automatically typechecks, applies remote D1 migrations, deploys the Worker, and publishes `frontend/dist` to Cloudflare Pages!
   - **Option B — Connect Directly in Cloudflare Pages:**
     In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, pick `seif421/ahwa-cyber-kings` with root directory `/`, build command `npm --prefix frontend install && npm run build:frontend`, output directory `frontend/dist`, and env vars `VITE_API_BASE_URL` + `NODE_VERSION=22` (see Step 8B).

### 2. One-Click `$0` Android APK via GitHub Actions (`.github/workflows/build-apk.yml`)
Once your Cloudflare Pages URL is live:
1. Open your GitHub repo → **Actions → Build Android APK & Publish Release → Run workflow**.
2. Enter your live game URL in `live_url` (e.g. `https://ahwa-cyber-kings.pages.dev`) and a release tag (e.g. `v1.0.0`), then click **Run workflow**.
3. In ~3–4 minutes, GitHub builds `ahwa-cyber-kings.apk` from `mobile/` (Capacitor WebView wrapper) and attaches it directly to **GitHub Releases** for **$0**.
4. Share the permanent direct download link everywhere (TikTok/IG bio, WhatsApp, Discord):
   ```text
   https://github.com/seif421/ahwa-cyber-kings/releases/latest/download/ahwa-cyber-kings.apk
   ```
   *(You can also trigger a release automatically by pushing any `v*` git tag after setting the `LIVE_GAME_URL` repository variable.)*

---

## 💰 $0 Free-Tier Stack Overview

| Component | Service | Free Tier Allowance | Monthly Cost |
| --- | --- | --- | --- |
| **Backend API** | Cloudflare Workers | 100,000 requests/day | **$0** |
| **Database** | Cloudflare D1 (SQLite) | 5 GB storage, 5M reads/day, 100K writes/day | **$0** |
| **Receipt Images** | Cloudflare R2 | 10 GB storage, 1M writes/mo, 10M reads/mo, $0 egress | **$0** |
| **Frontend + PWA** | Cloudflare Pages | Unlimited requests, **unlimited bandwidth** | **$0** |
| **OTP Emails** | Brevo (Transactional API) | 300 emails/day (no credit card required) | **$0** |
| **Owner Approvals** | Telegram Bot API | Unlimited notifications & 1-tap buttons | **$0** |
| **Android APK Hosting** | GitHub Releases *(optional)* | Unlimited free APK downloads | **$0** |

> **Note on Cloudflare R2:** Enabling R2 in the Cloudflare dashboard asks for a payment method for account verification, but you are **not charged** as long as you stay within the 10 GB / 1M write free tier (~50,000+ compressed receipt images).

---

## Step 1: Create a Free Cloudflare Account & Log In

1. Sign up for a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Install project dependencies (if you haven't already):
   ```bash
   npm run install:all
   ```
3. Authenticate Wrangler from the `worker/` directory:
   ```bash
   cd worker
   npx wrangler login
   ```
   A browser window opens — click **Allow** to connect Wrangler to your Cloudflare account.

---

## Step 2: Create the D1 Database & R2 Receipt Bucket

Still inside `worker/`:

### 2.1 Create the D1 database
```bash
npx wrangler d1 create ahwa-cyber-kings-db
```

Wrangler prints a snippet containing your real `database_id`, for example:
```toml
[[d1_databases]]
binding = "DB"
database_name = "ahwa-cyber-kings-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

Open `worker/wrangler.toml` and replace the placeholder `database_id = "00000000-0000-0000-0000-000000000000"` with your real `database_id`.

### 2.2 Create the R2 buckets
```bash
npx wrangler r2 bucket create ahwa-cyber-kings-receipts
npx wrangler r2 bucket create ahwa-cyber-kings-receipts-preview
```

*(Make sure R2 is enabled once in **Cloudflare Dashboard → R2 Object Storage** before running the command above.)*

---

## Step 3: Set Up Free Brevo (300 OTP Emails/Day)

1. Create a free account at [brevo.com](https://www.brevo.com/) (no credit card needed).
2. **Verify a Sender Email:**
   - Go to **Settings → Senders, Domains & Dedicated IPs → Senders → Add a Sender**.
   - Enter a sender name (e.g., `قهوة وسايبر`) and your email address (your own domain email or even a Gmail address works for getting started), then click the confirmation link sent to your inbox.
3. **Create an API Key:**
   - Go to **Settings → SMTP & API → API Keys → Generate a new API key**.
   - Copy the key (starts with `xkeysib-...`) — you will store it as `BREVO_API_KEY` in Step 5.

*(Alternative: the Worker also supports Resend via `RESEND_API_KEY` if you prefer Resend.)*

---

## Step 4: Create a Free Telegram Bot for 1-Tap Payment Approvals

When a player submits an InstaPay or Vodafone Cash receipt, the Worker sends you the receipt photo on Telegram with **✅ Approve** and **❌ Reject** buttons so you can credit accounts in 1 tap from your phone.

1. Open Telegram and search for **`@BotFather`**.
2. Send `/newbot` and follow the prompts:
   - Display name: e.g. `Ahwa Cyber Payments`
   - Username: e.g. `ahwa_cyber_pay_bot` (must end in `bot`)
3. Copy the **Bot Token** (`123456789:AAH...`) — this is your `TELEGRAM_BOT_TOKEN`.
4. **Get your numeric Owner Chat ID:**
   - Open your newly created bot in Telegram and tap **Start** (`/start`).
   - Either message **`@userinfobot`** to read your numeric `Id`, OR open:
     ```text
     https://api.telegram.org/bot<YOUR_TELEGRAM_BOT_TOKEN>/getUpdates
     ```
     and copy `"chat": { "id": 123456789 }` — this is your `TELEGRAM_OWNER_CHAT_ID`.

---

## Step 5: Configure Production Vars & Secrets on Cloudflare

### 5.1 Switch `DEV_MODE` to `"false"` for production
In `worker/wrangler.toml`, update `[vars]` before deploying to production so dev fallbacks (`devOtp`, local admin secret) are **disabled** and secrets are never stored in plaintext in `wrangler.toml`:

```toml
[vars]
DEV_MODE = "false"
EMAIL_FROM = "your-verified-brevo-sender@example.com"
```

*(Remove the local dev `JWT_SECRET`, `ADMIN_SECRET`, `INSTAPAY_HANDLE`, `VODAFONE_CASH_NUMBER`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_ADMIN_CHAT_ID` entries from `[vars]` once you set them as encrypted Cloudflare Secrets below — or move local-only overrides to a `.dev.vars` file ignored by git.)*

### 5.2 Generate strong secrets & upload them via `wrangler secret put`

Generate random strings locally if needed:
```bash
openssl rand -hex 32   # use for JWT_SECRET
openssl rand -hex 24   # use for ADMIN_SECRET
openssl rand -hex 24   # use for TELEGRAM_WEBHOOK_SECRET (letters/digits only)
```

Now run each command inside `worker/` and paste the value when prompted:

```bash
cd worker

# 1. Core auth & admin security
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_SECRET

# 2. Your real Egyptian receiving accounts (shown to players in the Shop)
npx wrangler secret put OWNER_INSTAPAY_IPA        # e.g. ahmed.cafe@instapay
npx wrangler secret put OWNER_VF_CASH             # e.g. 01012345678

# 3. Brevo Email OTP delivery
npx wrangler secret put BREVO_API_KEY             # xkeysib-...

# 4. Telegram 1-Tap approval bot
npx wrangler secret put TELEGRAM_BOT_TOKEN        # 123456789:AAH...
npx wrangler secret put TELEGRAM_OWNER_CHAT_ID    # e.g. 987654321
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET   # random alphanumeric secret
```

> **Tip:** `worker/src/env.ts` checks `OWNER_INSTAPAY_IPA`, `OWNER_VF_CASH`, and `TELEGRAM_OWNER_CHAT_ID` first (and falls back to `INSTAPAY_HANDLE`, `VODAFONE_CASH_NUMBER`, `TELEGRAM_ADMIN_CHAT_ID`). Setting the exact 8 secrets above guarantees clean production behavior.

---

## Step 6: Apply Remote D1 Migrations & Deploy the Worker

From `worker/`:

```bash
# 1. Apply schema + seed 10 Egyptian NPC rival cafés to your remote D1 database
npx wrangler d1 migrations apply DB --remote

# 2. Deploy the Worker to Cloudflare's global edge
npx wrangler deploy
```

Wrangler prints your live Worker URL, for example:
```text
https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev
```

Verify the backend is live and in production mode:
```bash
curl https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev/api/health
```
Expected response:
```json
{
  "ok": true,
  "service": "ahwa-cyber-kings-worker",
  "devMode": false,
  "serverTime": "..."
}
```

---

## Step 7: Register the Telegram Webhook

Now connect your Telegram Bot to the live Worker URL using the **exact** `TELEGRAM_WEBHOOK_SECRET` you set in Step 5:

```bash
curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev/api/admin/telegram-webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["callback_query"]
  }'
```

Verify the webhook succeeded:
```bash
curl "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getWebhookInfo"
```
Confirm `"ok": true` and `"url"` matches your Worker endpoint with no `last_error_message`.

> **Security:** Every incoming webhook request is validated against `X-Telegram-Bot-Api-Secret-Token` (constant-time comparison) AND verified to come from `TELEGRAM_OWNER_CHAT_ID`. Unauthorized users cannot trigger approvals.

---

## Step 8: Deploy Frontend to Cloudflare Pages (Unlimited Bandwidth, $0)

The frontend reads `VITE_API_BASE_URL` at build time (`frontend/src/api/client.ts`) to know where your deployed Worker lives.

### Option A: Direct CLI Deploy (Fastest — 2 Commands)

From the **repository root** (`ahwa-cyber-kings/`):

```bash
VITE_API_BASE_URL="https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev" \
  npm run build:frontend

npx wrangler pages deploy frontend/dist --project-name=ahwa-cyber-kings
```

Your live game URL will be:
```text
https://ahwa-cyber-kings.pages.dev
```

### Option B: Automatic Git Deploys via Cloudflare Pages Dashboard

1. Push the repository to GitHub.
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select your repo.
3. Configure build settings (**keep Root directory at repo root `/` so `frontend/` can import `../shared`**):
   - **Root directory:** *(leave blank / `/`)*
   - **Build command:** `npm --prefix frontend install && npm run build:frontend`
   - **Build output directory:** `frontend/dist`
4. Under **Environment variables (Production)**, add:
   - `VITE_API_BASE_URL` = `https://ahwa-cyber-kings-worker.<your-subdomain>.workers.dev`
   - `NODE_VERSION` = `22`
5. Click **Save and Deploy**. Every `git push` now automatically builds and deploys the PWA globally with **unlimited free bandwidth**.

*(Optional: connect a custom domain like `ahwacyber.com` in **Pages → Custom domains**, and add a custom route like `api.ahwacyber.com` to your Worker.)*

---

## Step 9 (Optional): Wrap Live URL in a ~4 MB Android APK (Capacitor + GitHub Releases)

Players can already install the game directly from Chrome/Safari as a PWA, **or** you can give Egyptian Android users a tiny **~4 MB `.apk`** they can install and share via WhatsApp/Telegram — with zero Play Store fees and instant over-the-air updates (because the WebView loads your live Cloudflare Pages HTTPS URL).

### Option A: Zero-Setup Cloud Build via GitHub Actions (Recommended)
The `mobile/` Capacitor shell (`appId: com.seif421.ahwacyberkings`, `appName: قهوة وسايبر`) and `.github/workflows/build-apk.yml` are already wired up in this repo:
1. Open **Actions → Build Android APK & Publish Release → Run workflow**.
2. Pass your live `https://...pages.dev` URL in `live_url` and choose a tag (e.g. `v1.0.0`).
3. GitHub Actions builds `ahwa-cyber-kings.apk` on JDK 21 + Android SDK and publishes it directly to **GitHub Releases** at:
   ```text
   https://github.com/seif421/ahwa-cyber-kings/releases/latest/download/ahwa-cyber-kings.apk
   ```
   *(Optional signing for `build_type: release`: add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in GitHub Secrets.)*

### Option B: Local Build from `mobile/`
Requires JDK 21 and Android SDK installed locally:
```bash
cd mobile
npm install
LIVE_GAME_URL="https://ahwa-cyber-kings.pages.dev" npx cap add android
LIVE_GAME_URL="https://ahwa-cyber-kings.pages.dev" npx cap sync android
cd android && ./gradlew assembleDebug
# Output: mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

---

## ✅ Production Verification Checklist

- [ ] `GET /api/health` returns `{"ok": true, "devMode": false}`.
- [ ] Registering a new player sends a real Arabic OTP email via Brevo (no `devOtp` returned).
- [ ] Registering a second account with the same Egyptian phone or email returns `409`.
- [ ] Building, upgrading, collecting coins, and PvP raids persist across page reloads.
- [ ] Creating an InstaPay or Vodafone Cash order shows your real `OWNER_INSTAPAY_IPA` / `OWNER_VF_CASH`.
- [ ] Uploading a receipt saves it to R2 and immediately pops up in your Telegram Bot with `✅ Approve` / `❌ Reject`.
- [ ] Tapping **✅ Approve** on Telegram credits Gems/VIP immediately and disables the buttons to prevent double-crediting.
- [ ] Opening the in-app Admin Panel with your production `ADMIN_SECRET` loads pending orders and receipt images cleanly.
