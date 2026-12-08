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
    Browser -->|"JSON + Bearer Token (/api/*)"| API
    Browser -->|"Staff Admin (/admin/*)"| Admin
    Browser -->|"/media/*"| Media
    API --> DB
    API --> Media
    Admin --> DB
    Bot -->|"6-digit OTP verification"| DB
```

### Routing Boundaries (`backend/config/urls.py`)
1. `/api/auth/`, `/api/notifications/`, `/api/prices/`, `/api/catalog/`, `/api/` → DRF API endpoints.
2. `/admin/` → Django Admin.
3. `/media/` → Uploaded receipt/menu photos and promotional banners.
4. `/static/` → Built Vite JS/CSS/SVG assets from `frontend/dist/` (`STATICFILES_DIRS`) plus Django admin static files.
5. `/i18n/` → Django language endpoint.
6. All other paths (`^(?!api|admin|media|static|i18n).*$`) → `spa_index` returning `frontend/dist/index.html` so React Router handles client-side navigation and direct page refreshes cleanly.

---

## 2. Backend Apps (`backend/`)

| App | Responsibility | Key Modules |
|---|---|---|
| **`accounts`** | Custom `User` model (username with spaces, roles, phone verification, language, points), `BearerTokenAuthentication`, `PhoneBackend` (Khmer digits + `+855` normalization), Telegram 6-digit OTP (`PhoneVerification`), and `Notification` system | `models.py`, `serializers.py`, `views.py`, `verification.py`, `notifications.py`, `telegram_bot.py` |
| **`catalog`** | Reference catalog (`Category`, `Unit`, `Item`, `Area`, `Location`), bilingual names (`name_en`, `name_km`), 90-day aggregated item query (`items_with_prices`), starter seeder | `models.py`, `queries.py`, `serializers.py`, `views.py` |
| **`prices`** | Community price reports (`PriceSubmission`, `SubmissionPhoto`), moderation audit trail (`ModerationReview`), quality checks (`outlier_note`, `duplicate_note`), fair-price engine (`approved_prices`, `summarize`, `fair_price`), `PriceLike`, `PriceComment` | `models.py`, `services.py`, `quality.py`, `stats.py`, `serializers.py`, `views.py` |
| **`web`** | Aggregate homepage API (`HomeSummaryView`), `Banner` model, moderator dashboard & catalog/user/comment CRUD APIs, SPA tests (`tests_spa.py`), plus archived legacy Django templates | `models.py`, `api_views.py`, `api_serializers.py`, `api_urls.py`, `tests_api.py`, `tests_spa.py` |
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

    Category ||--o{ Item : "contains"
    Unit ||--o{ Item : "measures"
    Area ||--o{ Location : "groups"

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
- **`accounts_notification`**: Composite index `(recipient_id, is_read, created_at DESC)`.
- **`catalog_item`**: Unique `(category_id, name_en)`; `ON DELETE PROTECT` on `category` and `unit`.
- **`prices_pricesubmission`**:
  - `CHECK (item_id IS NOT NULL OR suggested_name <> '')` (`item_or_suggested_name`).
  - `ON DELETE PROTECT` on `category`, `item`, `location`, and `user`.
  - Composite indexes: `(item_id, location_id, status)`, `(status, -created_at)`, and `(item_id, status, price_date)`.
- **`prices_pricelike`**: Unique `(submission_id, user_id)` (`one_like_per_user`).

---

## 4. Frontend Architecture (`frontend/src/`)

- **Layouts**:
  - `MainLayout` (`layouts/MainLayout.jsx`): Shared `.public-container` (`max-width: 1600px`, responsive padding `16px / 24px / 32px`), sticky `Navbar`, and `Footer`.
  - `ManageLayout` (`layouts/ManageLayout.jsx`): Collapsible shadcn/ui sidebar (`AppSidebar`), topbar breadcrumb, `NotificationBell` (live pending review count capped at `9+`, links directly to `/manage/review`), and `LanguageSwitcher`.
- **State & Auth**:
  - `AuthContext` stores the DRF Bearer token in `localStorage` (`btb_auth_token`), loads `/api/auth/me/`, and handles `401` expiry events (`btb:auth-expired`) and token rotation after password changes.
  - `ProtectedRoute` guards contributor routes (`/profile`, `/submit`, `/my-prices`); `ModeratorRoute` guards `/manage/*`.
- **Internationalization (`i18n/`)**:
  - Defaults to **Khmer (`km`)** with instant switching to **English (`en`)**, persisted in `localStorage` and synced to `document.documentElement.lang` (`Noto Sans Khmer` line-height rules in `index.css`).
  - Translation files live in `frontend/src/locales/km/translation.json` and `frontend/src/locales/en/translation.json` (591 leaf keys each, 100% key parity).

---

## 5. Price Submission & Moderation Pipeline

1. **Submission (`prices.services.create_submission`)**:
   - Verifies `user.can_submit_prices` (`phone_verified` or `is_moderator`).
   - Reuses or creates a pending `Location` (`is_approved=False`) if the user suggested a new place.
   - Saves `PriceSubmission` (`status="pending"`) and optional `SubmissionPhoto` (≤ 5 MB, JPG/PNG/WebP).
   - Runs `evaluate_flags()` (`outlier_note` + `duplicate_note`) and `notify_new_submission()` for active staff/moderators.
2. **Moderation (`prices.services.review_submission`)**:
   - Executes inside `transaction.atomic()` with `select_for_update()` to prevent double-review races.
   - Approving requires an `item` linked, approves any newly suggested place, and requires explicit `confirm_flagged=True` for flagged prices.
   - Records `ModerationReview`, marks pending staff notifications read for all staff (`mark_submission_notifications_read`), and notifies the submitter (`notify_submission_reviewed`).
