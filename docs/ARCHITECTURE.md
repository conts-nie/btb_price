# System Architecture — BTB Price Guide

## 1. High-Level Architecture

BTB Price Guide uses a decoupled **Django REST Framework + React SPA** architecture served from a single origin (`http://localhost:8000` in demo/production builds, with optional Vite HMR on `:5173` during frontend development).

```mermaid
flowchart LR
    Browser["Browser (Desktop & Mobile)"]
    Django["Django 6.1 Server (backend/)"]
    SPA["React 18 SPA Bundle (frontend/dist/)"]
    API["DRF REST API (/api/*)"]
    Admin["Django Admin (/admin/)"]
    DB[("PostgreSQL 18 (battambang_price)")]
    Media[("Local Media Storage (backend/media/)")]
    Bot["Telegram Bot (run_telegram_bot)"]

    Browser -->|"Non-API routes (/, /browse, /manage)"| Django
    Django -->|"index.html + /static/assets/*"| SPA
    Browser -->|"JSON + HttpOnly Session Cookie & CSRF (/api/*)"| API
    Browser -->|"Staff Admin (/admin/*)"| Admin
    Browser -->|"/media/*"| Media
    API --> DB
    API --> Media
    Admin --> DB
    Bot -->|"6-digit OTP verification"| DB
```

### Routing Boundaries (`backend/config/urls.py`)
1. `/api/auth/`, `/api/notifications/`, `/api/prices/`, `/api/catalog/`, `/api/bookings/`, `/api/` → DRF API endpoints (cookie + CSRF for the browser SPA; `Authorization: Token <key>` for the Flutter driver app).
2. `/admin/` → Django Admin.
3. `/media/` → Uploaded receipt/menu photos and promotional banners.
4. `/static/` → Built Vite JS/CSS/SVG assets from `frontend/dist/` (`STATICFILES_DIRS`) plus Django admin static files.
5. `/i18n/` → Django language endpoint.
6. All other paths (`^(?!api|admin|media|static|i18n).*$`) → `spa_index` returning `frontend/dist/index.html` so React Router handles client-side navigation and direct page refreshes cleanly.

---

## 2. Backend Apps (`backend/`)

| App | Responsibility | Key Modules |
|---|---|---|
| **`accounts`** | Custom `User` model (username with spaces, roles, phone verification, language, points), `CookieSessionAuthentication` (HttpOnly session cookie + CSRF), `PhoneBackend` (Khmer digits + `+855` normalization), mandatory 2-step Telegram 6-digit OTP registration & phone-change flow (`PhoneVerification` with nullable `user`, `purpose`, and `ip_address`), and `Notification` system | `models.py`, `authentication.py`, `serializers.py`, `views.py`, `verification.py`, `notifications.py`, `telegram_bot.py` |
| **`catalog`** | Reference catalog (`Category`, `Unit`, `Item`, `Area`, `Location`), `ItemRating` (1–5 star user ratings), bilingual names (`name_en`, `name_km`), 90-day aggregated item query (`items_with_prices` with correlated subqueries for photos, descriptions, and ratings), starter seeder | `models.py`, `queries.py`, `serializers.py`, `views.py` |
| **`prices`** | Community price reports (`PriceSubmission`, `SubmissionPhoto`), moderation audit trail (`ModerationReview`), quality checks (`outlier_note`, `duplicate_note`), fair-price engine (`approved_prices`, `summarize`, `fair_price`), `PriceLike`, `PriceComment`, `PriceConfirmation` | `models.py`, `services.py`, `freshness.py`, `quality.py`, `stats.py`, `serializers.py`, `views.py` |
| **`bookings`** | Tuk-tuk driver booking system: `Destination`, `DriverProfile` (with private ID documents stored under `PRIVATE_MEDIA_ROOT` and served via owner/moderator-only endpoint), `DriverDestination`, `DriverBlockedSlot`, and `Booking` (7-state lifecycle: `pending`, `accepted`, `rejected`, `confirmed`, `cancelled`, `completed`, `expired`, serialized with `select_for_update()` and lazy expiration) | `models.py`, `services.py`, `serializers.py`, `views.py`, `urls.py`, `admin.py` |
| **`web`** | Aggregate homepage API (`HomeSummaryView`), `Banner` model, moderator dashboard & catalog/user/comment CRUD APIs, SPA tests (`tests_spa.py`), upload serializer tests (`tests_uploads.py`) | `models.py`, `api_views.py`, `api_serializers.py`, `api_urls.py`, `tests_api.py`, `tests_spa.py`, `tests_uploads.py` |
| **`config`** | Environment-driven settings (`django-environ`), CORS, security headers, static/media serving, Windows JS/CSS MIME type enforcement, root URL routing | `settings.py`, `urls.py`, `wsgi.py` |

---

## 3. Database Entity-Relationship Model

```mermaid
erDiagram
    User ||--o{ PhoneVerification : "verifies via"
    User ||--o{ Notification : "receives"
    User ||--o{ PriceSubmission : "submits"
    User ||--o{ ModerationReview : "reviews"
    User ||--o{ PriceLike : "likes"
    User ||--o{ PriceComment : "comments"
    User ||--o{ ItemRating : "rates"

    Category ||--o{ Item : "contains"
    Unit ||--o{ Item : "measures"
    Area ||--o{ Location : "groups"

    Item ||--o{ ItemRating : "rated by"
    Item ||--o{ PriceSubmission : "priced in"
    Category ||--o{ PriceSubmission : "categorizes"
    Location ||--o{ PriceSubmission : "reported at"

    PriceSubmission ||--o{ SubmissionPhoto : "has proof"
    PriceSubmission ||--o{ ModerationReview : "audited by"
    PriceSubmission ||--o{ PriceLike : "liked by"
    PriceSubmission ||--o{ PriceComment : "discussed in"
```

### Key Constraints & Indexes
- **`accounts_user`**: Partial unique index `unique_verified_phone` on `(phone)` where `phone_verified = true AND phone <> ''`; unique `username` and `telegram_user_id`.
- **`accounts_phoneverification`**:
  - Nullable `user` FK (`null=True, blank=True, on_delete=CASCADE`), `purpose` (`"register"` or `"change"`), and `ip_address` (`GenericIPAddressField`, nullable) for pre-account registration verification and abuse rate limits (5 starts/hour per phone, 10/hour per IP).
  - `CHECK (purpose = 'register' OR user_id IS NOT NULL)` (`phone_verification_register_or_user`) and composite index on `(phone, created_at)`.
- **`accounts_notification`**: Composite index `(recipient_id, is_read, created_at DESC)`.
- **`catalog_item`**: Unique `(category_id, name_en)`; `ON DELETE PROTECT` on `category` and `unit`.
- **`catalog_itemrating`**:
  - Unique `(item_id, user_id)` (`one_rating_per_user_item`) and `CHECK (stars >= 1 AND stars <= 5)` (`item_rating_stars_1_to_5`).
  - Index on `(item_id)`.
  - **"Top rated" rule**: Items qualify as `is_top_rated` (and pass `min_rating` filtering / appear in `home.top_rated_items`) when `rating_count >= MIN_RATINGS_FOR_TOP` (`3`) and `rating_avg >= TOP_RATED_MIN_AVG` (`4.0`). `items_with_prices()` computes rating aggregates using correlated `Subquery`s instead of joining `ratings` alongside `submissions` so reverse-relation joins never multiply rows or inflate price report counts.
- **`prices_pricesubmission`**:
  - `CHECK (item_id IS NOT NULL OR suggested_name <> '')` (`item_or_suggested_name`).
  - Partial unique index `one_current_price_per_item_location` on `(item_id, location_id)` where `price_status = 'current' AND item_id IS NOT NULL`.
  - Lifecycle & verification columns: `price_status` (`pending`, `current`, `outdated`, `rejected`), `verified_by` (nullable FK to `User`, `ON DELETE PROTECT`), and `verified_at` (nullable timestamp). Existing `status` (`pending`/`approved`/`rejected`) stays intact for backwards compatibility and 90-day community statistics.
  - **Freshness tiers** (`prices/freshness.py`, based on `verified_at`): `0–30` days (`recently_verified`), `31–90` days (`getting_old`), `91–180` days (`needs_rechecking`), `>180` days (`possibly_outdated`). Old prices are never deleted or overwritten automatically; Django Admin also prevents deleting approved rows.
  - `ON DELETE PROTECT` on `category`, `item`, `location`, and `user`.
  - Composite indexes: `(item_id, location_id, status)`, `(status, -created_at)`, `(item_id, status, price_date)`, and `(price_status, verified_at)`.
- **`prices_priceconfirmation`**: Unique `(submission_id, user_id)` (`one_confirmation_per_user_price`) and indexes `(submission_id, -confirmed_at)`, `(user_id, -confirmed_at)`. Records visitor *"still correct"* confirmations without altering the stored price.
- **`prices_pricelike`**: Unique `(submission_id, user_id)` (`one_like_per_user`).

---

## 4. Frontend Architecture (`frontend/src/`)

- **Layouts**:
  - `MainLayout` (`layouts/MainLayout.jsx`): Shared `.public-container` (`max-width: 1600px`, responsive padding `16px / 24px / 32px`), sticky `Navbar`, and `Footer`.
  - `ManageLayout` (`layouts/ManageLayout.jsx`): Collapsible shadcn/ui sidebar (`AppSidebar`), topbar breadcrumb, `NotificationBell` (live pending review count capped at `9+`, links directly to `/manage/review`), and `LanguageSwitcher`.
- **State & Auth**:
  - Authentication uses Django's `HttpOnly` `sessionid` cookie (`SameSite=Lax`, 12-hour max age, expires on browser close; `Secure` when `USE_HTTPS=True`) paired with CSRF protection (`csrftoken` cookie + `X-CSRFToken` header on `POST`/`PUT`/`PATCH`/`DELETE`). No auth secrets are stored in `localStorage`.
  - In Vite dev (`:5173`), `vite.config.js` proxies `/api`, `/media`, and `/i18n` to Django (`:8000`) so dev and production share identical same-origin cookie behavior.
  - `AuthContext` bootstraps the session via `GET /api/auth/me/`, ensures CSRF tokens via `GET /api/auth/csrf/`, and clears client state on `401` expiry events (`btb:auth-expired`).
  - `ProtectedRoute` guards contributor routes (`/profile`, `/submit`, `/my-prices`); `ModeratorRoute` guards `/manage/*`.
- **Internationalization (`i18n/`)**:
  - Defaults to **Khmer (`km`)** with instant switching to **English (`en`)**, persisted in `localStorage` and synced to `document.documentElement.lang` (`Noto Sans Khmer` line-height rules in `index.css`).
  - Translation files live in `frontend/src/locales/km/translation.json` and `frontend/src/locales/en/translation.json` (904 leaf keys each, 100% key parity).
- **Driver Mobile App (`mobile-driver/`)**:
  - Separate Flutter 3 companion app for local tuk-tuk drivers sharing the same Django API and PostgreSQL database via DRF `TokenAuthentication` (`/api/auth/mobile/*`) and `GET /api/notifications/my-unread-count/`.
  - Covers login, 2-step Telegram registration (backed by a server-side `SessionStore` key instead of cookies), driver application/approval gating, bookings inbox & detail (revealing passenger phone numbers only while `confirmed`), routes & blocked time slots, notifications, and profile editing.

---

## 5. Price Submission & Moderation Pipeline

1. **Submission (`prices.services.create_submission`)**:
   - Verifies `user.can_submit_prices` (`phone_verified` or `is_moderator`).
   - Reuses or creates a pending `Location` (`is_approved=False`) if the user suggested a new place.
   - Saves `PriceSubmission` (`status="pending"`) and optional `SubmissionPhoto` (≤ 5 MB, JPG/PNG/WebP).
   - Runs `evaluate_flags()` (`outlier_note` + `duplicate_note`) and `notify_new_submission()` for active staff/moderators.
2. **Moderation (`prices.services.review_submission`)**:
   - Executes inside `transaction.atomic()` with `select_for_update()` (locking the parent `Item` before `PriceSubmission` on approval) to prevent double-review races and guarantee at most one `current` price per `(item, location)`.
   - Approving demotes any prior `current` row at the same `(item, location)` to `outdated`, marks the newly approved row `current` with `verified_by` and `verified_at`, approves any newly suggested place, and requires explicit `confirm_flagged=True` for flagged prices. Rejecting sets `price_status="rejected"` without affecting the current price.
   - Records `ModerationReview`, marks pending staff notifications read for all staff (`mark_submission_notifications_read`), and notifies the submitter (`notify_submission_reviewed`).

---

## 6. Mandatory 2-Step Registration Flow

No `User` row is created until the applicant proves ownership of their phone number through Telegram. Pending registration details (with the password hashed via Django's `make_password`) stay exclusively in the server-side Django session.

```mermaid
sequenceDiagram
    participant Browser as Browser (/register)
    participant API as Django API (/api/auth/register/*)
    participant DB as PostgreSQL (Session & PhoneVerification)
    participant Bot as Telegram Bot (run_telegram_bot)

    Browser->>API: POST /api/auth/register/start/ (details + password)
    API->>DB: Validate fields & create PhoneVerification(user=None, purpose="register")
    API->>DB: Store pending_registration (password_hash) in server session
    API-->>Browser: 201 { step: "verify", bot_link, pending_phone, expires_at }

    Browser->>Bot: Open bot_link (/start <token>) & share Telegram contact
    Bot->>DB: Match contact phone, bind telegram_user_id, store HMAC code_hash
    Bot-->>Browser: Send 6-digit code in Telegram chat

    loop Poll while code_sent=false & tab visible
        Browser->>API: GET /api/auth/register/status/
        API-->>Browser: { step: "verify", code_sent: true, ... }
    end

    Browser->>API: POST /api/auth/register/confirm/ ({ code })
    API->>DB: Row-lock verification, verify HMAC code, re-check uniqueness
    API->>DB: Atomically create User(phone_verified=True) & link verification
    API->>DB: Clear pending_registration & create authenticated session
    API-->>Browser: 201 { user, csrfToken }
```
