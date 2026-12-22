# BTB Driver — Tuk-Tuk Driver Mobile App

A Flutter companion app for **BTB Price Guide** (`d:\jcode\BTB_price`) used by local tuk-tuk drivers in Battambang. It connects to the **same Django REST API and PostgreSQL database** as the visitor website, authenticating with DRF token auth (`Authorization: Token <key>`).

## Features (v1)
- **Login & 2-step Telegram registration** (`/api/auth/mobile/login/`, `/register/start/`, `/register/status/`, `/register/confirm/`).
- **Driver onboarding & approval gate** — submit tuk-tuk and private ID details for admin verification, view `pending` / `rejected` (with admin reason + resubmit) / `suspended` states.
- **Bookings inbox & detail** — tabs for *Pending*, *Accepted*, *Confirmed*, and *History* (with status filter chips), pull-to-refresh + 20-second polling, expiry countdowns, accept with fare quote (pre-filled with your default route fare), reject, cancel, and mark completed. Passenger phone numbers appear (with a **Call** button) **only** while a booking is `confirmed`.
- **Availability & routes** — pause/resume accepting new bookings, pick which Battambang attractions you serve + optional default fare in KHR, and add/remove blocked time slots.
- **Notifications & profile** — unread badge polling (`/api/notifications/my-unread-count/`), mark read / mark all read, edit public listing details and photos, view private ID info behind an expandable card (loaded with `Authorization: Token`), and log out (revokes token).

## Running Locally

### 1. Start the Django Backend
```powershell
cd d:\jcode\BTB_price\backend
..\venv\Scripts\python.exe manage.py migrate
..\venv\Scripts\python.exe manage.py seed_destinations
..\venv\Scripts\python.exe manage.py runserver 0.0.0.0:8000
```
*(In `backend/.env`, make sure `DEBUG=True` for local testing. To register new accounts, also run `..\venv\Scripts\python.exe manage.py run_telegram_bot` with `TELEGRAM_DEV_MODE=True`.)*

### 2. Install Flutter Packages & Run
```powershell
cd d:\jcode\BTB_price\mobile-driver
flutter pub get
```

Pick your target device:

| Target | Default Backend URL | Command |
|---|---|---|
| **Android Emulator** | `http://10.0.2.2:8000` (auto-allowed when `DEBUG=True`) | `flutter run` |
| **Chrome (quick preview)** | `http://localhost:8000` (localhost CORS auto-allowed when `DEBUG=True`) | `flutter run -d chrome` |
| **Physical Phone (same Wi-Fi)** | Your PC's LAN IP (also add it to `ALLOWED_HOSTS` in `backend/.env`) | `flutter run --dart-define=API_BASE_URL=http://192.168.1.50:8000` |

You can also change the backend URL directly from the **Server:** button at the bottom of the Login screen without rebuilding.

## Checks & Tests
```powershell
cd d:\jcode\BTB_price\mobile-driver
flutter analyze
flutter test
```

## Notes for Production
- v1 stores the auth token using `SharedPreferences` behind the `TokenStorage` interface ([lib/services/token_storage.dart](lib/services/token_storage.dart)) so it builds out of the box across Android, iOS, Web, and Windows. Before publishing to an app store, swap `SharedPreferencesTokenStorage` for `flutter_secure_storage` and run the backend over HTTPS (`USE_HTTPS=True`, `DEBUG=False`).
