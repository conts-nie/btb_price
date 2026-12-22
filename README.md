# BTB Price Guide (Battambang Price Guide)

A bilingual (**Khmer / English**) community price guide and local tuk-tuk booking platform for **Battambang, Cambodia**. Residents and visitors submit real local prices with optional receipt/menu photos and descriptions, moderators review submissions with automatic outlier and duplicate checks, visitors verify whether a quoted price is **cheap**, **normal**, or **overpriced**, and travelers can book verified local tuk-tuk drivers for Battambang attractions.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.14, Django 6.1.3, Django REST Framework 3.18.3, `django-cors-headers`, `django-environ`, Pillow |
| **Database** | PostgreSQL 18 (`psycopg` 3.3.9) |
| **Frontend** | React 18, Vite 6, React Router 7, Tailwind CSS v4, shadcn/ui (Radix UI), Lucide Icons, React Leaflet, Axios |
| **Driver Mobile App** | Flutter 3 (Dart 3), Material 3, `http`, `shared_preferences`, `image_picker`, `url_launcher` (`TokenAuthentication`) |
| **Internationalization** | `react-i18next` + `i18next` (Khmer `km` default, English `en`, `Noto Sans Khmer`), Django i18n, Flutter `gen-l10n` |
| **Phone Verification** | Telegram Bot 6-digit HMAC-hashed OTP (`accounts.telegram_bot`) |

---

## Features

### Platform Experience

| Feature | Status | Description |
|---|---|---|
| **Bilingual Interface (Khmer & English)** | Live | Full `km` (default) and `en` UI across the React web app, Django backend, and Flutter driver app with instant switching and Noto Sans Khmer typography. |
| **Browse, Search & Filtering** | Live | Filter catalog items by category, Battambang area, specific place, keyword (English or Khmer), and sort order (A–Z, popular, latest, price low/high) with stale-request cancellation. |
| **Fair-Price Checker & Reliability Signals** | Live | Compare any quoted price (KHR or USD) against the 90-day approved median and usual range to get a **Cheap**, **Normal**, or **Overpriced** verdict, alongside report count, freshness age, and stale-data warnings. |
| **Price History, Freshness & Confirmations** | Live | Track recent approved prices per item, freshness badges, and community price confirmations so visitors can judge how current a price is. |
| **Community Engagement (Likes, Comments & Ratings)** | Live | Authenticated users can like reports, post/delete notes in scrollable comment threads, and submit item star ratings. |
| **Price Submission with Photo & Optional Description** | Live | Verified contributors submit prices in KHR or USD, pick or suggest items/places, upload optional receipt/menu photos, and add optional plain-text descriptions (up to 300 chars) shown beside the photo. |
| **Area-Aware Interactive Map Picker** | Live | React Leaflet map with Battambang area-scoped place search, manual pin drag, GPS detection, Street/Satellite layer toggle, Google Maps link paste, outside-area confirmation warnings, and named **View on Map** / coordinate **Directions** links. |
| **Owner Visibility Controls (`/my-prices`)** | Live | Contributors track pending, approved, and rejected submissions (with moderator notes) and can hide or re-show their own approved prices publicly at any time without losing audit history. |
| **2-Step Telegram Phone Verification** | Live | Mandatory Telegram 6-digit OTP verification during registration (and phone changes on `/profile`) with per-phone and per-IP rate limiting. |
| **Battambang Destinations & Tuk-Tuk Booking** | Live | Visitors browse local attractions, inspect real-time driver availability by date/time, submit booking requests, review driver-quoted fares, and confirm or cancel trips on `/my-bookings`. |
| **Driver Companion Mobile App (Flutter)** | Live | Separate Android/iOS/Web Flutter app for tuk-tuk drivers to register, apply with tuk-tuk & ID details, manage availability/routes/blocked slots, quote & manage bookings, and submit new destination requests. |

### Moderator Management

| Feature | Status | Description |
|---|---|---|
| **Moderator Dashboard (`/manage`)** | Live | Live overview of pending reviews, flagged submissions, approved totals, active submitters, verified user counts, 14-day submission chart, and one-click queue breakdown filters. |
| **Review Queue & Audit Trail (`/manage/review`)** | Live | Review pending (oldest first) and approved/rejected (newest first) reports with filters (`all`, `flagged`, `outlier`, `duplicate`, `needs item`, `new place`), plain-language outlier/duplicate explanations, **Hidden by user** badges, inline **Edit / Link Item** (including description & map preview), and full reviewer audit history. |
| **Catalog Management (`/manage/catalog`)** | Live | Full CRUD for **Categories**, **Units**, **Items**, **Areas**, and **Locations** using the same area-aware interactive map picker and Google Maps **View on Map** / **Directions** links. |
| **Destination & Request Moderation (`/manage/destinations`)** | Live | Create, edit, activate/deactivate Battambang attractions and review/approve/reject new destination requests submitted by approved drivers. |
| **Driver Verification & Bookings Oversight (`/manage/drivers`)** | Live | Inspect pending driver applications, securely view private ID documents via authenticated endpoints, approve/reject (with reason)/suspend drivers, and monitor all platform bookings. |
| **Homepage Banners (`/manage/banners`)** | Live | Create, edit, reorder, activate/deactivate, and delete homepage promotional banners with images and links. |
| **User Directory (`/manage/users`)** | Live | Inspect contributor accounts, verification status, approved submission counts, and activate/deactivate users. |
| **Comment Moderation (`/manage/comments`)** | Live | Review and remove inappropriate community comments across all price reports. |
| **Real-Time Moderator Notifications** | Live | Unread badge notifications for new pending price submissions and driver destination requests. |

---

## User Experience Journey

### 1. Visitor Journey (Checking Prices & Booking a Tuk-Tuk)
1. **Land & Explore (`/`):** Visitor lands on the homepage (in Khmer or English), views live stats, banners, popular items, and latest verified price updates, or searches immediately from the hero search bar.
2. **Browse & Filter (`/browse`, `/search`):** Filters items by category, Battambang area, or specific shop/market, seeing price ranges, report counts, freshness age, and photo + description previews.
3. **Check a Fair Price (`/items/:id`):** Enters a quoted price in KHR or USD to immediately see if it is **Cheap**, **Normal**, or **Overpriced** (or if there are too few/stale reports for a dependable verdict).
4. **Inspect Local Proof & Map:** Checks recent approved reports, enlarges receipt photos, reads descriptions, clicks **View on Map** (opens the shop's Google Maps pin) or **Directions** (exact saved coordinates), and reads or posts comments.
5. **Book a Local Tuk-Tuk (`/destinations` → `/my-bookings`):** Picks a Battambang attraction, checks available approved drivers for a chosen date and time, submits a booking request, reviews the driver's fare quote, and confirms the trip.

### 2. Contributor Journey (Sharing Real Local Prices)
1. **Sign Up & Verify (`/register`):** Creates an account and completes the 2-step Telegram bot verification by sharing their phone number and entering the 6-digit OTP code.
2. **Submit a Price (`/submit`):** Selects an existing item (or suggests a new one), chooses an existing shop (or pins a new place on the area-aware interactive map), enters the price (KHR/USD) and date, and optionally attaches a receipt photo and plain-text description (up to 300 chars).
3. **Track & Manage (`/my-prices`):** Monitors submission status (`Pending`, `Approved`, `Rejected` with moderator feedback). Once approved, the contributor can **Hide** an outdated price from public listings or **Show** it again anytime.

### 3. Tuk-Tuk Driver Journey (`mobile-driver` Flutter App + Web)
1. **Register & Apply:** Signs up with Telegram verification in the Flutter app and submits tuk-tuk details, public profile photos, and private ID documents for admin review.
2. **Set Up Routes & Schedule:** Once approved, toggles availability, selects served Battambang destinations with optional default fares (KHR), and blocks off unavailable time slots.
3. **Accept & Complete Bookings:** Receives booking notifications, quotes a fare, sees the passenger's phone number with a one-tap **Call** button once confirmed, and marks completed trips.
4. **Suggest Destinations (`/driver/destination-requests`):** Approved drivers can request new Battambang attractions for moderators to add to the catalog.

### 4. Moderator Journey (`/manage`)
1. **Monitor Health (`/manage`):** Checks daily submission volume, pending backlog, flagged reports, and pending driver/destination requests.
2. **Verify Submissions (`/manage/review`):** Inspects receipt photos, user descriptions, location map pins, and automatic outlier/duplicate flags; links or creates catalog items, edits typos, and approves or rejects with an auditable reason.
3. **Maintain Platform Quality:** Manages catalog items/locations, driver approvals, destinations, homepage banners, comments, and user accounts from one unified sidebar.

---

## Quick Start (Windows PowerShell)

### 1. Prerequisites
- **Git**
- **Python 3.14+**
- **Node.js 20+** (tested with Node 24)
- **PostgreSQL 18** with an empty database created (e.g. `battambang_price`)
- *(Optional, only for the driver mobile app)* **Flutter 3 SDK**

### 2. Clone & Backend Setup
```powershell
git clone https://github.com/conts-nie/btb_price.git
cd btb_price

python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
copy backend\.env.example backend\.env
```

Edit `backend\.env` and set your PostgreSQL credentials (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`), a random `SECRET_KEY`, and `DEBUG=True` for local development.

### 3. Database Setup (Choose Fresh Start OR Exact Copy)

#### Option 1 — Fresh Starter Database
Creates empty tables and loads built-in starter items, places, and Battambang destinations:
```powershell
cd backend
..\venv\Scripts\python.exe manage.py migrate
..\venv\Scripts\python.exe manage.py createsuperuser
..\venv\Scripts\python.exe manage.py seed_catalog
..\venv\Scripts\python.exe manage.py seed_destinations
# Optional demo price submissions:
..\venv\Scripts\python.exe manage.py seed_test_prices
cd ..
```

#### Option 2 — Exact Copy from an Existing PC (Backup & Restore — Recommended for Demos / Teammates)
Because database rows and uploaded photos (`backend/media/`, `backend/private_media/`) are git-ignored for privacy, share one backup folder privately (USB / Google Drive) to clone an existing database 1-to-1:

1. **On the source PC**, export the database + photos:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\database\scripts\backup.ps1
   ```
   This creates `database\backups\<YYYY-MM-DD_HHmm>\` containing `database.dump` and `media\`. *(Also copy `backend\private_media\` into it if you want driver ID test images.)*
2. **On the new PC**, restore into your empty PostgreSQL database (matching `backend\.env`):
   ```powershell
   pg_restore -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME --clean --if-exists database\backups\<YYYY-MM-DD_HHmm>\database.dump
   ```
   Then copy the backup's `media\` folder into `backend\media\` (and `private_media\` into `backend\private_media\` if included), and run `..\venv\Scripts\python.exe manage.py migrate` from `backend\` to ensure any new migrations are applied.

### 4. Configure Frontend Map Tiles & Build
```powershell
cd frontend
copy .env.example .env
```
Open `frontend\.env` and add **at least one** free map tile API key (`VITE_MAPTILER_KEY`, `VITE_STADIA_KEY`, or `VITE_GEOAPIFY_KEY`) so the interactive map loads tiles cleanly without relying on blocked volunteer servers.

Then install dependencies and build the production frontend served by Django:
```powershell
npm install
npm run build
cd ..
```

### 5. Set Up Your Own Telegram Verification Bot
Nothing about the bot is hardcoded — every developer/friend should create their own bot in their own Telegram account (**two PCs cannot poll Telegram with the same bot token at the same time**):

1. Open Telegram, search for **`@BotFather`** (verified blue checkmark), and send `/newbot`.
2. Enter a display name (e.g. `BTB Price Bot`) and a unique username ending in `bot` (e.g. `my_btb_price_bot`).
3. Copy the **bot token** `@BotFather` gives you into `backend\.env`:
   ```ini
   TELEGRAM_BOT_TOKEN=123456789:AAH...
   TELEGRAM_BOT_USERNAME=my_btb_price_bot
   TELEGRAM_DEV_MODE=False
   ```
   - Write `TELEGRAM_BOT_USERNAME` **without** the `@`.
   - Set `TELEGRAM_DEV_MODE=False` to require real phone matching via the *"Share my phone number"* button, or `TELEGRAM_DEV_MODE=True` to receive a 6-digit test code immediately for any phone number.

### 6. Run the Application (`http://localhost:8000`)
Open two PowerShell terminals from the project root:

```powershell
# Terminal 1 — Django Web Server (serves React frontend, API, media, and Admin on one address)
cd backend
..\venv\Scripts\python.exe manage.py runserver

# Terminal 2 — Telegram verification bot (keep open while testing phone sign-up/verification)
cd backend
..\venv\Scripts\python.exe manage.py run_telegram_bot
```

Open **http://localhost:8000/** — Django serves the React app, static assets, uploaded media, REST API (`/api/`), and Django Admin (`/admin/`) from a single address. *(If also testing the Flutter app on an Android emulator or physical phone, start Terminal 1 with `manage.py runserver 0.0.0.0:8000`.)*

---

## Rebuilding After Frontend Changes

Whenever you edit files in `frontend/src/`:
```powershell
cd frontend
npm run build
```
Then refresh **http://localhost:8000/** in your browser.

### Optional: Hot-Reload Frontend Dev Server
For instant hot reload while editing React components, run both servers:
```powershell
# Terminal 1 — Django API (port 8000)
cd backend
..\venv\Scripts\python.exe manage.py runserver

# Terminal 2 — Vite Dev Server (port 5173; proxies /api, /media, /i18n to Django on 8000)
cd frontend
npm run dev
```

---

## Routes Overview

| URL | Access | Description |
|---|---|---|
| `/` | Public | Homepage with hero search, live stats, banners, categories, popular items, and latest prices |
| `/browse` | Public | Filterable catalog by category, area, location, search, and sort |
| `/search` | Public | Search items and filter results |
| `/items/:id` | Public | Item price summary, fair-price checker, ratings, recent prices, photos/descriptions, likes, and comments |
| `/destinations`, `/destinations/:id` | Public | Browse Battambang attractions, check live date/time driver availability, and request a tuk-tuk booking |
| `/my-bookings` | Authenticated | Track booking requests, review driver-quoted fares, confirm or cancel trips |
| `/driver/destination-requests` | Approved Driver | Submit and track requests for new Battambang destinations |
| `/login`, `/register` | Public | Phone or username sign-in and 2-step contributor registration with mandatory Telegram phone verification |
| `/profile` | Authenticated | Two-column profile settings, Telegram 6-digit phone verification/change, password change |
| `/submit` | Verified User / Mod | Submit a price (KHR/USD), suggest new item/place with interactive map, attach receipt photo & optional description |
| `/my-prices` | Authenticated | Track pending, approved, and rejected submissions; hide/show own approved prices publicly |
| `/manage` | Moderator | Moderator dashboard with 14-day submission chart, stats, and Review Queue breakdown |
| `/manage/review` | Moderator | Review Queue (filter all/flagged/outlier/duplicate/item/place, inline edit/link item, approve/reject) |
| `/manage/catalog` | Moderator | CRUD for items, categories, units, areas, and locations (with interactive map picker) |
| `/manage/banners` | Moderator | Manage homepage promotional banners |
| `/manage/users` | Moderator | Inspect contributors, verification status, and active state |
| `/manage/comments` | Moderator | Moderate and delete community comments |
| `/manage/drivers` | Moderator | Verify/approve/reject/suspend driver applications (with private ID review) and view all bookings |
| `/manage/destinations` | Moderator | Create, edit, and deactivate Battambang attractions and review driver destination requests |
| `/manage/profile` | Moderator | Profile settings inside the moderator sidebar layout |
| `/admin/` | Superuser / Staff | Django Admin interface |
| `/api/` | Public / Cookie + CSRF | REST API (see [docs/API.md](docs/API.md)) |

---

## Useful Commands

Run backend commands from `backend/`:

| Command | Purpose |
|---|---|
| `..\venv\Scripts\python.exe manage.py runserver` | Start the web server at `http://localhost:8000` |
| `..\venv\Scripts\python.exe manage.py run_telegram_bot` | Start the Telegram 6-digit verification bot |
| `..\venv\Scripts\python.exe manage.py seed_catalog` | Seed starter categories, units, areas, items, and locations |
| `..\venv\Scripts\python.exe manage.py seed_destinations` | Seed starter Battambang attractions/destinations (idempotent) |
| `..\venv\Scripts\python.exe manage.py expire_bookings` | Expire stale `pending` / `accepted` bookings (also runs lazily on API calls) |
| `..\venv\Scripts\python.exe manage.py seed_test_prices` | Seed demo prices (`--clear` removes them) |
| `..\venv\Scripts\python.exe manage.py recheck_flags` | Re-run outlier and duplicate checks on pending prices |
| `..\venv\Scripts\python.exe manage.py backfill_pending_notifications` | Backfill moderator notifications for pending submissions (idempotent) |
| `..\venv\Scripts\python.exe manage.py cleanup_stale_notifications` | Mark read stale pending notifications for already-reviewed submissions |
| `..\venv\Scripts\python.exe manage.py test --noinput --failfast` | Run the full backend, API, concurrency, upload, and SPA test suite |

Run frontend checks from `frontend/`:

| Command | Purpose |
|---|---|
| `npm run lint` | Lint React source files with ESLint |
| `npm test` | Run frontend unit & integration tests with Vitest + React Testing Library |
| `npm run build` | Build production assets into `frontend/dist/` served by Django |

### Driver Mobile App (Flutter)
See [mobile-driver/README.md](mobile-driver/README.md) for setup details. Quick start (with Django running via `manage.py runserver 0.0.0.0:8000` and `DEBUG=True`):
```powershell
cd mobile-driver
flutter pub get
flutter run            # Android emulator (defaults to http://10.0.2.2:8000)
flutter run -d chrome  # Browser preview (defaults to http://localhost:8000)
```

### Database Backups & Restore
See [database/README.md](database/README.md) for full details. Quick backup from the project root:
```powershell
powershell -ExecutionPolicy Bypass -File .\database\scripts\backup.ps1
```

---

## How Prices Are Judged

- Only **approved**, non-flagged, non-hidden submissions from the **last 90 days** count toward summaries and fair-price checks.
- At least **3 reports** are required for a reliable fair-price verdict (`cheap`, `normal`, or `overpriced`); fewer than 3 or stale data (>30 days old) warns the user instead of presenting a confident verdict.
- Automatic quality checks flag statistical **outliers** (ratio ≥ 3× median or IQR threshold, with extra/missing-zero hints) and **duplicates** (same user, item, place, and price within ±1 day). Moderators must explicitly confirm flagged reports before approving.
- Contributors verify their phone number via the 6-digit Telegram bot code during sign-up before an account is created (legacy unverified accounts can also verify on `/profile`; moderators can submit directly).
- Rate limits: **30 submissions/hour**, **10 auth requests/minute**, and **60 registration-status checks/minute** via API, plus **5 Telegram verification starts/hour per phone** and **10 registration starts/hour per IP** (10-minute code TTL, max 5 attempts).

---

## Further Documentation

- [System Architecture & Data Model](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Database Operations & Backups](database/README.md)
- [Driver Mobile App Guide](mobile-driver/README.md)
