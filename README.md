# ☕🎮 قهوة وسايبر — Ahwa & Cyber Kings

<div dir="rtl">

**قهوة وسايبر (Ahwa & Cyber Kings)** هي لعبة إدارة واستراتيجية مصرية (Tycoon + PvP) أونلاين بالكامل ومصممة للموبايل أولاً بواجهة عربية كاملة (RTL). ابني إمبراطوريتك التي تجمع بين **القهوة البلدي** (شاي، شيشة، دومينو، شاشة ماتشات) و**السايبر** (أجهزة جيمنج، بلايستيشن 5، راوتر فايبر، تكييف ومولد كهرباء)، شغّل المعلم حنفي وعبده ولعة وكابتن تامر وبلية، وادخل **تحديات السايبر وحرب المحافظات** على مستوى 14 محافظة في مصر!

</div>

**Ahwa & Cyber Kings** is an always-online, mobile-first Egyptian Café & Esports Cyber Tycoon game built with a server-authoritative Cloudflare backend (`Workers + D1 + R2`), a 2D isometric PixiJS v8 engine, and a zero-fee manual-to-instant **InstaPay / Vodafone Cash** monetization system with **1-tap Telegram Bot approvals**.

---

## ✨ Key Features | المميزات الرئيسية

| Feature | الميزة بالعربي | Details |
| --- | --- | --- |
| **2D Isometric World (PixiJS v8)** | **عالم إيزومتري 2D تفاعلي** | 16×16 grid split into the warm **Ahwa Zone (القهوة البلدي)** and neon **Cyber Zone (السايبر)** with pan, pinch-to-zoom, animated characters, floating coin collection, and 18 lightweight custom `.webp` sprites (~338 KB total). |
| **9 Upgradeable Stations (Lv 1–5)** | **9 محطات قابلة للتطوير (5 مستويات)** | **HQ:** الخزنة الرئيسية (`cafe_hq`) · **Ahwa:** ركن الشاي والقهوة (`tea_bar`), ركن الشيشة (`shisha_station`), ترابيزة الدومينو والطاولة (`domino_table`), شاشة الماتشات (`match_tv`) · **Cyber:** أجهزة جيمنج (`gaming_pc`), بلايستيشن 5 (`ps5_booth`), راوتر فايبر (`fiber_router`), تكييف ومولد كهرباء (`ac_generator`). |
| **10 Egyptian Characters** | **10 شخصيات مصرية أصيلة** | **4 Staff:** المعلم حنفي، عبده ولعة، كابتن تامر، بلية · **6 Customers & VIPs:** عم سيد، كريم فيفا، شادي FPS، أحمد شيشة، ميدو ستريم (VIP)، عم حسني كورة — each with Egyptian catchphrases and spending bonuses. |
| **Server-Authoritative Economy** | **اقتصاد موثّق بالكامل على السيرفر** | Offline cash calculation, timed construction/upgrades, builder slots, gem/token speedups, and interactive Egyptian live events (انقطاع الكهرباء، ماتش قمة، زيارة ستريمر، إلخ) validated on Cloudflare Workers + D1. |
| **PvP & Governorate Clan Wars** | **تحديات السايبر وحرب المحافظات** | Challenge 10 seeded Egyptian rival cafés and real players across **14 governorates** (القاهرة، الإسكندرية، الجيزة، المنصورة، طنطا، أسيوط، بورسعيد، السويس، الشرقية، الدقهلية، القليوبية، سوهاج، الإسماعيلية، أسوان) with 3-round Arabic play-by-play battles, loot steals, shields, and leaderboards. |
| **PWA + Always-Online Guard** | **تطبيق موبايل PWA أونلاين** | Installable on Android & iOS via `vite-plugin-pwa`, strict network-only `/api/*` policy, and a blocking Arabic offline overlay so client state never drifts from the server. |
| **$0 Infra & 0% Payment Fees** | **تشغيل مجاني ودفع بدون عمولات** | Runs within Cloudflare's free tier (Workers + D1 + R2 + Pages), Brevo free email OTP (300/day), and direct **InstaPay / Vodafone Cash** transfers with R2 receipt storage and Telegram 1-tap owner approval. |

---

## 🏗️ Architecture | البنية المعمارية

```text
ahwa-cyber-kings/
├── shared/                     # @ahwa/shared — Single source of truth for Frontend & Worker
│   ├── types.ts                # API contracts, DB/DTO models, sprite manifest types
│   ├── gameConfig.ts           # 9 stations (Lv 1–5), 10 characters, 14 governorates, 4 EGP SKUs, formulas
│   └── index.ts
├── frontend/                   # Vite 6 + React 19 + TS + PixiJS v8 + Zustand 5 + Tailwind + PWA
│   ├── public/assets/          # manifest.json + 18 WebP sprites + PWA icons
│   └── src/
│       ├── api/client.ts       # Typed JWT API client + network status hooks
│       ├── game/               # Isometric PixiJS v8 canvas, sprites, camera, characters
│       ├── store/              # Zustand store with 1s live coin ticker & server sync
│       └── components/         # Arabic RTL HUD, AuthScreen, Shop, PvP, Leaderboard, AdminModal
├── worker/                     # Cloudflare Worker (Hono 4) + D1 (SQLite) + R2 (Receipts)
│   ├── migrations/0001_init.sql# Full schema + 10 seeded Egyptian rival cafés (86 stations)
│   ├── wrangler.toml           # D1 binding (DB), R2 binding (RECEIPTS), dev vars
│   └── src/
│       ├── routes/             # auth.ts, game.ts, pvp.ts, payments.ts, admin.ts
│       ├── lib/                # crypto.ts (JWT/SHA-256), email.ts, telegram.ts, gameState.ts, payments.ts
│       └── middleware/auth.ts  # requireAuth (HS256 JWT) & requireAdmin (X-Admin-Secret)
├── scripts/process_assets.py   # Sprite background removal & WebP packing pipeline
├── start-dev.sh                # One-command local dev launcher (D1 migrate + Worker + Vite)
└── DEPLOY.md                   # Complete $0 production deployment & Android APK guide
```

### API Surface (`worker/src/index.ts`)

| Group | Endpoints | Auth |
| --- | --- | --- |
| **Health** | `GET /api/health` | Public |
| **Auth** | `POST /api/auth/request-otp`, `POST /api/auth/verify-otp` | Public |
| **Game Engine** | `GET /api/game/sync`, `POST /api/game/collect`, `POST /api/game/build`, `POST /api/game/upgrade`, `POST /api/game/finish-upgrade`, `POST /api/game/move`, `POST /api/game/event-resolve` | Bearer JWT |
| **PvP & Ranks** | `GET /api/pvp/targets`, `POST /api/pvp/raid`, `GET /api/leaderboard` | Bearer JWT (Leaderboard optional) |
| **Payments** | `POST /api/payments/create`, `POST /api/payments/submit`, `GET /api/payments/my-orders` | Bearer JWT |
| **Admin & Bot** | `GET /api/admin/orders`, `GET /api/admin/receipts/:orderId`, `POST /api/admin/orders/:id/review`, `POST /api/admin/telegram-webhook` | `X-Admin-Secret` / Telegram Secret |

---

## 🚀 Running Locally | التشغيل المحلي

### Prerequisites
- **Node.js 20+** and **npm**
- Zero Cloudflare account or API keys required for local development (`DEV_MODE="true"` works out of the box with local D1 + local R2 + mock OTP).

### Quick Start (Recommended)

```bash
# 1. Install dependencies (frontend + worker)
npm run install:all

# 2. Apply local D1 migrations & start Worker (8787) + Frontend (5173)
./start-dev.sh
```

Then open:
- **Game UI (Arabic RTL):** `http://localhost:5173`
- **Worker API Health:** `http://localhost:8787/api/health`

*(Vite automatically proxies `/api/*` requests to `http://127.0.0.1:8787`.)*

### Useful Commands

```bash
npm run dev:worker        # Start Cloudflare Worker locally on port 8787
npm run dev:frontend      # Start Vite React frontend on port 5173
npm run typecheck         # Type-check shared, frontend, and worker
npm run build:frontend    # Production build + PWA service worker (frontend/dist)
npm --prefix worker run db:migrate:local   # Apply local D1 migrations manually
```

---

## 🔐 Email OTP, InstaPay / Vodafone Cash & Admin System

### 1. Strict 1-Account Auth + Email OTP
- Every account requires a unique **email**, a unique **Egyptian mobile number** (`^01[0125][0-9]{8}$`), a café/player **username**, and a **governorate**. Duplicate email or phone registrations are rejected with `409 Conflict`.
- `POST /api/auth/request-otp` generates a 6-digit OTP, stores only its SHA-256 hash in `otp_codes` (10-minute TTL), and delivers it via:
  1. **Brevo API** (`BREVO_API_KEY`, free 300 emails/day) — primary production transport.
  2. **Resend API** (`RESEND_API_KEY`) — optional fallback.
  3. **Local Dev Mock** — when no email key is configured (`DEV_MODE="true"`), the OTP is logged in the Worker terminal and returned as `devOtp` so the Auth screen offers 1-click auto-fill.
- `POST /api/auth/verify-otp` verifies the OTP, creates the player + 4 starter stations atomically on registration, and returns an **HS256 JWT**.

### 2. InstaPay & Vodafone Cash Flow (EGP — 0% Fees)

Available in-game packs (`shared/gameConfig.ts`):

| SKU | الباقة | Price (EGP) | Rewards |
| --- | --- | --- | --- |
| `pack_fakka` | كارت فكة | 15 EGP | 150 Gems + 1 Instant Upgrade Speedup |
| `pack_builder2` | الفني التاني | 25 EGP | Permanent 2nd Builder Slot + 100 Gems *(one-time)* |
| `pack_gold_pass` | السيزون باس الذهبي | 35 EGP | 80 Gems + 30-day VIP (-20% build time, +30% offline cash, Neon theme) |
| `pack_emperor` | باقة المعلم الكبير | 50 EGP | 650 Gems + Gold VIP Badge + 14-day VIP |

**End-to-end payment lifecycle:**
1. **Create Order (`POST /api/payments/create`):** Player selects a pack and channel (`instapay` or `vodafone_cash`). The server creates a `pending_payment` order with a unique reference code (`EG-XXXX`) and returns the owner's configured `OWNER_INSTAPAY_IPA` or `OWNER_VF_CASH`.
2. **Transfer & Upload Receipt (`POST /api/payments/submit`):** Player transfers externally, enters their transfer reference, and uploads a receipt screenshot. The frontend compresses the image to `< 200 KB` (server cap: `1 MB`), uploads it to **Cloudflare R2** (`receipts/{orderId}.*`), marks the order `submitted`, and notifies the owner via Telegram.
3. **Owner Verification (Two Ways):**
   - **Option A — Telegram 1-Tap (Phone):** The bot sends the receipt photo + order details directly to your Telegram with `✅ Approve (اعتماد)` and `❌ Reject (رفض)` inline buttons (`POST /api/admin/telegram-webhook`).
   - **Option B — Built-in Web Admin Panel:** Open the Admin panel from the HUD, enter `ADMIN_SECRET` (local dev accepts `ahwa-admin-local-secret` or `dev-admin-secret`), zoom the R2 receipt image, and tap Approve or Reject (`POST /api/admin/orders/:id/review`).
4. **Atomic, Double-Credit-Proof Fulfillment:** Approval runs inside a single D1 `db.batch()` guarded by `WHERE id = ? AND status = 'submitted'` and a unique `credit_tx_id`. Rewards (Gems, 2nd Builder, VIP days, speedups) appear immediately on the player's next sync — and repeated clicks safely return `409 Conflict` without double-crediting.

---

## 🌍 Production Deployment ($0/month)

Ready to launch live for free on Cloudflare Workers, D1, R2, Cloudflare Pages, Brevo, and Telegram (plus an optional ~4 MB Android APK)?

👉 Follow the step-by-step guide in **[`DEPLOY.md`](./DEPLOY.md)**.
