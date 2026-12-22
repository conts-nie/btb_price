# BTB Price Guide (Battambang Price Guide)

A bilingual (**Khmer / English**) community price guide for **Battambang, Cambodia**. Residents and visitors submit real local prices with optional receipt/menu photos, moderators review submissions with automatic outlier and duplicate checks, and visitors can check whether a quoted price is **cheap**, **normal**, or **overpriced**.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.14, Django 6.1.3, Django REST Framework 3.18.3, `django-cors-headers`, `django-environ`, Pillow |
| **Database** | PostgreSQL 18 (`psycopg` 3.3.9) |
| **Frontend** | React 18, Vite 6, React Router 7, Tailwind CSS v4, shadcn/ui (Radix UI), Lucide Icons, Axios |
| **Driver Mobile App** | Flutter 3 (Dart 3), Material 3, `http`, `shared_preferences`, `image_picker`, `url_launcher` (`TokenAuthentication`) |
| **Internationalization** | `react-i18next` + `i18next` (Khmer `km` default, English `en`, `Noto Sans Khmer`), Django i18n |
| **Phone Verification** | Telegram Bot 6-digit HMAC-hashed OTP (`accounts.telegram_bot`) |

---

## Project Structure

```text
BTB_price/
├── backend/                # Django 6.1 project, REST API, and SPA static host
│   ├── accounts/           # Custom User, Phone/Username auth, Telegram verification, Notifications
│   ├── catalog/            # Categories, Units, Items, Areas, Locations, 90-day queries
│   ├── prices/             # PriceSubmission, Photos, ModerationReview, Likes, Comments, Fair-price engine
│   ├── bookings/           # Tuk-tuk Destination, DriverProfile, DriverDestination, BlockedSlot, Booking APIs
│   ├── web/                # Public/Manage REST APIs, Banner model, SPA & upload tests
│   ├── config/             # settings.py, urls.py (API + Admin + React SPA catch-all)
│   ├── locale/             # Compiled Khmer Django translations
│   ├── media/              # Uploaded receipts, banners, and public driver photos (git-ignored)
│   ├── private_media/      # Private driver ID documents served via authenticated endpoint (git-ignored)
│   ├── manage.py
│   └── requirements.txt
├── frontend/               # React + Vite + shadcn/ui application (visitor website + admin portal)
│   ├── src/
│   │   ├── api/            # Axios client & endpoint modules
│   │   ├── components/     # Navbar, Footer, AppSidebar, NotificationBell, LanguageSwitcher, ui/
│   │   ├── context/        # AuthContext, LanguageContext
│   │   ├── i18n/ & locales/# en & km translation JSON files
│   │   ├── layouts/        # MainLayout (public), ManageLayout (moderator sidebar)
│   │   ├── pages/          # Public, contributor, and moderator pages
│   │   └── routes/         # AppRoutes, ProtectedRoute, ModeratorRoute
│   ├── dist/               # Production Vite build served by Django (git-ignored)
│   └── vite.config.js
├── mobile-driver/          # Separate Flutter app for tuk-tuk drivers (connects to the same backend API)
├── database/               # PostgreSQL backup scripts, dumps (git-ignored), and DB guide
├── docs/                   # System architecture and REST API documentation
│   ├── ARCHITECTURE.md
│   └── API.md
├── .github/workflows/      # CI checks (ESLint, Vitest, Vite build, Django + PostgreSQL tests)
├── .gitignore
└── README.md
```

---

## Quick Start (Windows PowerShell)

### 1. Prerequisites
- **Python 3.14+**
- **Node.js 20+** (tested with Node 24)
- **PostgreSQL 18** with an empty database created (e.g. `battambang_price`)

### 2. Backend Setup
```powershell
cd d:\jcode\BTB_price
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
copy backend\.env.example backend\.env
```

Edit `backend\.env` and fill in your PostgreSQL connection settings (`DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_HOST`, `DB_PORT`) and a random `SECRET_KEY`. For local demo/development, set:
```ini
DEBUG=True
TELEGRAM_DEV_MODE=True
```

Run migrations and seed starter catalog data:
```powershell
cd backend
..\venv\Scripts\python.exe manage.py migrate
..\venv\Scripts\python.exe manage.py createsuperuser
..\venv\Scripts\python.exe manage.py seed_catalog
```

### 3. Build Frontend & Run on One Address (`http://localhost:8000`)
```powershell
cd d:\jcode\BTB_price\frontend
npm install
npm run build

cd d:\jcode\BTB_price\backend
..\venv\Scripts\python.exe manage.py runserver
```

Open **http://localhost:8000/** — Django serves the React frontend, static assets, media uploads, REST API (`/api/`), and Django Admin (`/admin/`) all from a single address.

---

## Rebuilding After Frontend Changes

Whenever you edit files in `frontend/src/`:
```powershell
cd d:\jcode\BTB_price\frontend
npm run build
```
Then refresh **http://localhost:8000/** in your browser.

### Optional: Hot-Reload Frontend Dev Server
If you want instant hot reload while editing React components, run both terminals:
```powershell
# Terminal 1 — Django API (port 8000)
cd d:\jcode\BTB_price\backend
..\venv\Scripts\python.exe manage.py runserver

# Terminal 2 — Vite Dev Server (port 5173; proxies /api, /media, /i18n to Django on 8000)
cd d:\jcode\BTB_price\frontend
npm run dev
```

---

## Routes Overview

| URL | Access | Description |
|---|---|---|
| `/` | Public | Homepage with hero search, live stats, banners, categories, popular items, and latest prices |
| `/browse` | Public | Filterable catalog by category, area, location, search, and sort |
| `/search` | Public | Search items and filter results |
| `/items/:id` | Public | Item price summary, fair-price checker, recent prices, likes, and comments |
| `/destinations`, `/destinations/:id` | Public | Browse Battambang attractions, check live date/time driver availability, and request a tuk-tuk booking |
| `/my-bookings` | Authenticated | Track booking requests, review driver-quoted fares, confirm or cancel trips |
| `/login`, `/register` | Public | Phone or username sign-in and 2-step contributor registration with mandatory Telegram phone verification |
| `/profile` | Authenticated | Two-column profile settings, Telegram 6-digit phone verification/change, password change |
| `/submit` | Verified User / Mod | Submit a price (KHR/USD), suggest new item/place, attach receipt/menu photo |
| `/my-prices` | Authenticated | Track your pending, approved, and rejected submissions |
| `/manage` | Moderator | Moderator dashboard with 14-day submission chart, stats, and Review Queue link |
| `/manage/review` | Moderator | Review Queue (filter all/flagged/needs-item/new-places, inline edit, approve/reject) |
| `/manage/catalog` | Moderator | CRUD for items, categories, units, areas, and locations |
| `/manage/banners` | Moderator | Manage homepage promotional banners |
| `/manage/users` | Moderator | Inspect contributors, verification status, and active state |
| `/manage/comments` | Moderator | Moderate and delete community comments |
| `/manage/drivers` | Moderator | Verify/approve/reject/suspend driver applications (with private ID review) and view all bookings |
| `/manage/destinations` | Moderator | Create, edit, and deactivate Battambang attractions/destinations |
| `/manage/profile` | Moderator | Profile settings inside the moderator sidebar layout |
| `/admin/` | Superuser / Staff | Django Admin interface |
| `/api/` | Public / Cookie + CSRF | REST API (see [docs/API.md](docs/API.md)) |

---

## Useful Commands

Run backend commands from `d:\jcode\BTB_price\backend`:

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

Run frontend checks from `d:\jcode\BTB_price\frontend`:

| Command | Purpose |
|---|---|
| `npm run lint` | Lint React source files with ESLint |
| `npm test` | Run frontend unit & integration tests with Vitest + React Testing Library |
| `npm run build` | Build production assets into `frontend/dist/` served by Django |

### Driver Mobile App (Flutter)
See [mobile-driver/README.md](mobile-driver/README.md) for setup details. Quick start (with Django running via `manage.py runserver 0.0.0.0:8000` and `DEBUG=True`):
```powershell
cd d:\jcode\BTB_price\mobile-driver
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

- Only **approved**, non-flagged submissions from the **last 90 days** count toward summaries and fair-price checks.
- At least **3 reports** are required for a reliable fair-price verdict (`cheap`, `normal`, or `overpriced`); fewer than 3 shows `unknown`.
- Automatic quality checks flag statistical **outliers** (ratio ≥ 3× median or IQR threshold, with extra/missing-zero hints) and **duplicates** (same user, item, place, and price within ±1 day). Moderators must explicitly confirm flagged reports before approving.
- Contributors verify their phone number via the 6-digit Telegram bot code during sign-up before an account is created (legacy unverified accounts can also verify on `/profile`; moderators can submit directly).
- Rate limits: **30 submissions/hour**, **10 auth requests/minute**, and **60 registration-status checks/minute** via API, plus **5 Telegram verification starts/hour per phone** and **10 registration starts/hour per IP** (10-minute code TTL, max 5 attempts).

---

## Further Documentation

- [System Architecture & Data Model](docs/ARCHITECTURE.md)
- [REST API Reference](docs/API.md)
- [Database Operations & Backups](database/README.md)
