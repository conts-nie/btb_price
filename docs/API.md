# REST API Reference — BTB Price Guide

- **Base URL**: `/api` (same-origin on `http://localhost:8000/api` in production builds and proxied to Django on `http://127.0.0.1:5173/api` during Vite dev).
- **Authentication**: Cookie-based Django sessions (`HttpOnly`, `SameSite=Lax`, `withCredentials: true`) enforced by `CookieSessionAuthentication` (returns `401` when unauthenticated, `403` on CSRF or permission failure).
  - Unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) require the `csrftoken` cookie plus matching `X-CSRFToken` header (bootstrapped via `GET /api/auth/csrf/`):
  ```http
  Cookie: sessionid=<httponly-session>; csrftoken=<token>
  X-CSRFToken: <token>
  ```
- **Pagination**: Paginated endpoints use DRF `PageNumberPagination` (`page_size = 20`) returning `{ "count", "next", "previous", "results": [...] }`.
- **Rate Limits**:
  - `auth` scope: `10/min` (registration start/confirm, login, password change, phone verification).
  - `register_status` scope: `60/min` (polling pending registration status).
  - `submit` scope: `30/hour` (price submissions).
  - `rate` scope: `60/hour` (item star ratings).
  - `confirm` scope: `30/hour` (visitor price confirmations).
  - `booking` scope: `20/hour` (visitor tuk-tuk booking requests).

---

## 1. Authentication & Profile (`/api/auth/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/auth/csrf/` | Public | Set/refresh the `csrftoken` cookie and return `{ csrfToken }`. |
| `POST` | `/api/auth/register/start/` | Public (`auth`, CSRF) | Step 1 of registration: validate `username`, `phone`, `password`, optional `email` & `language` without creating a `User`, create a `PhoneVerification(user=None, purpose="register")` (enforces 5/hour per phone and 10/hour per IP), store pending details with a hashed password in the server session, and return `{ step: "verify", pending_phone, bot_ready, bot_link, has_active_verification, code_sent, expires_at, ttl_minutes, dev_mode }`. |
| `GET` | `/api/auth/register/status/` | Public (`register_status`) | Return the active pending registration verification payload for the current session (never exposing `password_hash`, `username`, or `email`), or `{ step: "details" }` when none is active or expired. |
| `POST` | `/api/auth/register/confirm/` | Public (`auth`, CSRF) | Step 2 of registration: verify `{ code }` with row locking (max 5 attempts, `429` when exhausted), atomically create `User(phone_verified=True, role="contributor")`, log the user in, clear the pending session data, and return `201 { user, csrfToken }`. |
| `POST` | `/api/auth/register/cancel/` | Public (CSRF) | Expire the current session's pending registration verification and clear `pending_registration` from the session (`204 No Content`). |
| `POST` | `/api/auth/register/` | Public (CSRF, Deprecated) | Returns `410 Gone` (`{ detail }`) and creates no user; direct unverified registration has been replaced by the 2-step flow above. |
| `POST` | `/api/auth/login/` | Public (`auth`, CSRF) | Authenticate by phone number (with Cambodia `+855` / Khmer digit normalization) or username, establish an `HttpOnly` session cookie, update `last_login`, and return `{ user, csrfToken }`. |
| `POST` | `/api/auth/logout/` | Authenticated (CSRF) | Flush the server-side session and expire the `sessionid` cookie (`204 No Content`). |
| `POST` | `/api/auth/mobile/login/` | Public (`auth`) | Token-based login for the native driver mobile app (no session cookie or CSRF). Returns `{ token, user, driver_profile }`. |
| `POST` | `/api/auth/mobile/logout/` | Authenticated | Revoke the caller's mobile API token (`204 No Content`). |
| `POST` | `/api/auth/mobile/register/start/` | Public (`auth`) | Step 1 of mobile driver registration using an opaque `registration_key` instead of browser cookies. |
| `GET` | `/api/auth/mobile/register/status/` | Public (`register_status`) | Poll mobile registration status via `?key=<registration_key>`. |
| `POST` | `/api/auth/mobile/register/confirm/` | Public (`auth`) | Step 2 of mobile driver registration (`{ registration_key, code }`). Creates a verified `driver` user and returns `{ token, user, driver_profile }`. |
| `GET` | `/api/auth/me/` | Authenticated | Return current user profile (`id`, `username`, `full_name`, `email`, `phone`, `phone_verified`, `language`, `role`, `points`, `is_active`, `is_moderator`, `can_submit_prices`, `is_superuser`, `date_joined`, `last_login`) and ensure `csrftoken` cookie is set. |
| `PATCH` / `PUT` | `/api/auth/me/` | Authenticated (CSRF) | Update `full_name`, `username`, `email`, `language`. Protected fields (`role`, `phone`, `phone_verified`, `points`, `is_active`, `is_superuser`) are read-only. |
| `POST` | `/api/auth/change-password/` | Authenticated (`auth`, CSRF) | Validate `current_password`, `new_password`, `confirm_password`, update password, call `update_session_auth_hash` (keeps current session valid, invalidates other sessions), and return `{ detail }`. |
| `GET` | `/api/auth/verify-phone/` | Authenticated | Current phone verification state (`phone`, `pending_phone`, `phone_verified`, `bot_ready`, `bot_link`, `has_active_verification`, `code_sent`, `expires_at`, `dev_mode`). |
| `POST` | `/api/auth/verify-phone/start/` | Authenticated (`auth`, CSRF) | Concurrency-safe Telegram 6-digit verification start (`{ phone }`; enforces 5 starts/hour with row locking, returns `429` when exceeded). |
| `POST` | `/api/auth/verify-phone/confirm/` | Authenticated (`auth`, CSRF) | Concurrency-safe 6-digit Telegram code check (`{ code }`; enforces max 5 attempts with row locking, returns `429` when exhausted, marks `phone_verified = true` and returns `{ user }`). |

---

## 2. Notifications (`/api/notifications/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/notifications/unread-count/` | Authenticated | Lightweight single-`.count()` endpoint returning `{ unread_count, badge }` (`badge` is `""` at `0`, exact number `1`–`9`, or `"9+"` above `9` for staff/moderators; `0` / `""` for contributors). Matches the pending Review Queue count. |
| `GET` | `/api/notifications/my-unread-count/` | Authenticated | Single-`.count()` endpoint returning `{ unread_count, badge }` for the authenticated user's own unread `Notification` rows (used by visitors and the driver mobile app). |
| `GET` | `/api/notifications/` | Authenticated | List the authenticated user's notifications (`?limit=20` up to 50, `?unread_only=true`). Does not mark notifications read. |
| `POST` / `PATCH` | `/api/notifications/<id>/read/` | Authenticated | Mark one notification owned by the current user as read. Returns `{ notification, unread_count }`. |
| `POST` | `/api/notifications/read-all/` | Authenticated | Mark all unread notifications for the current user as read. Returns `{ marked_count, unread_count }`. |

---

## 3. Public Homepage & Catalog (`/api/`, `/api/catalog/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/home/` | Public | Homepage aggregate: `stats`, `usd_rate`, active `banners`, `categories` with `item_count`, 6 `latest_prices`, 6 `popular_items`, and up to 6 `top_rated_items` (items with `rating_count >= 3` and `rating_avg >= 4.0`; empty list when none qualify). |
| `GET` | `/api/banners/` | Public | Active homepage banners ordered by `sort_order`. |
| `GET` | `/api/catalog/categories/` | Public | All categories with active `item_count`. |
| `GET` | `/api/catalog/units/` | Public | All measurement units. |
| `GET` | `/api/catalog/areas/` | Public | All Battambang areas (`city`, `district`, `market_area`). |
| `GET` | `/api/catalog/locations/` | Public | Approved places (`?area=<id>`, `?search=<text>`). |
| `GET` | `/api/catalog/items/` | Public (paginated) | Active items with 90-day min/max/avg prices, report count, latest photo, and item rating fields (`rating_avg`, `rating_count`, `my_rating`, `is_top_rated`). Supports `?category=`, `?area=`, `?location=`, `?search=`, `?min_rating=<1-5>` (requires `rating_count >= 3`), and `?sort=price_asc\|price_desc\|popular\|latest\|top_rated`. |
| `GET` | `/api/catalog/items/<id>/` | Public | Single active item with 90-day summary, `current_price` / `current_prices` (no 90-day cutoff), daily `price_history`, `price_history_records` & `price_history_count` (all approved `current`/`outdated` records, no 90-day cutoff), 10 most recent approved prices (`?area=`, `?location=`), and rating fields (`rating_avg`, `rating_count`, `my_rating`, `is_top_rated`, `rating_breakdown`). |
| `POST` | `/api/catalog/items/<id>/rate/` | Authenticated (`rate`, CSRF) | Create or update the current user's 1–5 star rating (`{ "stars": 1..5 }`) for an active item. Returns `{ "my_rating", "rating_avg", "rating_count", "is_top_rated" }`. |
| `DELETE` | `/api/catalog/items/<id>/rate/` | Authenticated (`rate`, CSRF) | Remove the current user's rating for an active item and return updated `{ "my_rating": null, "rating_avg", "rating_count", "is_top_rated" }`. |

---

## 4. Prices, Fair-Price Checker, Likes & Comments (`/api/prices/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/prices/submit/` | Verified User / Mod (`submit`) | Submit a price (`multipart/form-data` or JSON). Supports `item` or `category` + `suggested_name`, `location` or `new_place_area` + `new_place_name` + `new_place_latitude`/`new_place_longitude` (+ optional `new_place_address`), `price`, `currency` (`KHR`/`USD`), `price_date`, and optional `photo` (≤ 5 MB, JPG/PNG/WebP). |
| `GET` | `/api/prices/my/` | Authenticated (paginated) | Current user's submissions (`?status=pending\|approved\|rejected`). |
| `GET` | `/api/prices/latest/` | Public | Latest approved, non-flagged prices (`?limit=8`, max `20`). |
| `GET` | `/api/prices/<id>/` | Public | Single approved, non-flagged price detail. |
| `GET` | `/api/prices/summary/` | Public | 90-day statistical summary (`?item=<id>` required, optional `area`, `location`), including `count`, `latest_price_date`, `days_since_latest`, `is_stale`, and `reliable` (`count >= 3` and not stale). |
| `GET` | `/api/prices/fair/` | Public | Fair-price verdict (`?item=<id>&price=<amount>&currency=KHR\|USD`, optional `area`, `location`). Returns `cheap`, `normal`, `overpriced`, or `unknown` (automatically returns `unknown` with `reliable: false` when reports are fewer than 3 or older than 30 days). |
| `POST` | `/api/prices/<id>/confirm/` | Authenticated (`confirm`, CSRF) | Confirm that a visible `current` approved price is still correct (once per user per record; `409 Conflict` on duplicate). Never modifies the price amount or admin verification date. Returns `{ confirmed, confirmed_by_me, confirmation_count, last_confirmed_at }`. |
| `POST` | `/api/prices/<id>/like/` | Authenticated | Toggle a like on an approved price. Returns `{ liked, like_count }`. |
| `GET` | `/api/prices/<id>/comments/` | Public | List comments on an approved price. |
| `POST` | `/api/prices/<id>/comments/` | Authenticated | Add a comment (`{ text }`, max 300 chars) on an approved price. |
| `DELETE` | `/api/prices/<id>/comments/<comment_id>/` | Author / Moderator | Delete a comment (`204 No Content`). |

---

## 5. Moderation & Management (`/api/prices/`, `/api/manage/`)

All endpoints below require `IsModerator` (`is_superuser` or `role == "admin"`).

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/manage/dashboard/` | Dashboard stats, queue breakdown counts, 14-day submission chart series, 5 latest pending submissions, `freshness_counts` (`recently_verified`, `getting_old`, `needs_rechecking`, `possibly_outdated`), `confirmations_total`, `confirmations_7d`, `needs_rechecking`, `possibly_outdated`, and `recent_confirmations`. |
| `GET` | `/api/manage/price-history/` | Paginated full price history (`?item=`, `?location=`, `?price_status=pending\|current\|outdated\|rejected`, `?freshness=recently_verified\|getting_old\|needs_rechecking\|possibly_outdated`, `?q=`) including `submitted_by`, `verified_by`, `verified_at`, `price_status`, and `freshness`. |
| `GET` | `/api/manage/confirmations/` | Paginated recent visitor price confirmations (`?item=`, `?submission=`). |
| `POST` | `/api/prices/<id>/reverify/` | Refresh `verified_at` and `verified_by` on an active `current` approved price (and append a `ModerationReview` entry) without altering the stored price amount (`409` if not `current`). |
| `GET` | `/api/prices/queue/` | Moderation queue (paginated; `?status=pending\|approved\|rejected`, `?outlier=true`, `?filter=all\|flagged\|outlier\|duplicate\|item\|place`). Orders `pending` oldest first and `approved`/`rejected` latest reviewed first; includes `reviewed_by` and `reviewed_at` audit metadata. |
| `PATCH` | `/api/prices/<id>/edit/` | Edit a pending submission (`item`, `category`, `location`, `price_riel`, `price_date`, or inline `new_item_name_en`, `new_item_name_km`, `new_item_unit`) and re-evaluate flags. |
| `POST` | `/api/prices/<id>/approve/` | Approve a pending submission (`{ "confirm_flagged": true }` required if flagged, plus optional `"reason"` for the audit log; returns `409` if unlinked item, flagged without confirmation, or already reviewed). |
| `POST` | `/api/prices/<id>/reject/` | Reject a pending submission (`{ "reason": "..." }`). |
| `GET` / `POST` | `/api/manage/categories/`, `/api/manage/units/`, `/api/manage/areas/` | List or create catalog lookup records. |
| `GET` / `PATCH` / `DELETE` | `/api/manage/categories/<id>/`, `/api/manage/units/<id>/`, `/api/manage/areas/<id>/` | Retrieve, update, or delete (returns `409 Conflict` if protected by existing items/locations/prices). |
| `GET` / `POST` | `/api/manage/items/` | List (paginated; `?q=`, `?category=`, `?active=true\|false`) or create items. |
| `GET` / `PATCH` / `DELETE` | `/api/manage/items/<id>/` | Retrieve, update, or delete an item (`409` if referenced by prices). |
| `GET` / `POST` | `/api/manage/locations/` | List (paginated; `?q=`, `?approved=true\|false`) or create locations. |
| `GET` / `PATCH` / `DELETE` | `/api/manage/locations/<id>/` | Retrieve, update, approve, or delete a location (`409` if referenced by prices). |
| `GET` / `POST` | `/api/manage/banners/` | List or create homepage banners (`multipart/form-data`). |
| `GET` / `PATCH` / `DELETE` | `/api/manage/banners/<id>/` | Update, reorder, toggle, or delete a banner (removes replaced/deleted image file). |
| `GET` | `/api/manage/users/` | List users with submission counts (paginated; `?filter=all\|verified\|unverified\|moderators`, `?q=`). |
| `POST` | `/api/manage/users/<id>/toggle-active/` | Activate/deactivate a user (blocks self-deactivation, superuser deactivation, and non-superuser changing another moderator). |
| `GET` | `/api/manage/comments/` | List recent comments across all prices (paginated; `?q=`). |
| `DELETE` | `/api/manage/comments/<id>/` | Remove a comment (`204 No Content`). |
| `GET` | `/api/manage/drivers/` | List driver applications (`?approval_status=pending\|approved\|rejected\|suspended`). |
| `POST` | `/api/manage/drivers/<id>/approve/` | Approve a driver profile so it appears on the visitor website. |
| `POST` | `/api/manage/drivers/<id>/reject/` | Reject a driver application (`{ reason }` required). |
| `POST` | `/api/manage/drivers/<id>/suspend/` | Suspend an approved driver (`{ reason }` required). |
| `GET` / `POST` / `PATCH` / `DELETE` | `/api/manage/destinations/`, `/api/manage/destinations/<id>/` | Manage Battambang attractions/destinations (`409` if referenced by existing bookings). |
| `GET` | `/api/manage/bookings/` | Read-only paginated list of all bookings (`?status=`). |

---

## 6. Tuk-Tuk Driver Bookings (`/api/bookings/`)

Both the visitor website (cookie + CSRF) and the driver mobile app (`Authorization: Token <key>`) share these endpoints. Phone numbers (`driver_phone`, `visitor_phone`) are hidden until `status == "confirmed"`.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/bookings/destinations/` | Public | List active Battambang attractions (`?area=`, `?search=`). |
| `GET` | `/api/bookings/destinations/<id>/` | Public | Single attraction detail. |
| `GET` | `/api/bookings/destinations/<id>/drivers/` | Public | Approved drivers serving an attraction. Pass `?date=YYYY-MM-DD&time=HH:MM[&duration=120]` for live `is_available` and `busy_reason` (`booked` / `blocked`). |
| `GET` | `/api/bookings/drivers/<id>/` | Public | Public driver profile (never exposes phone, email, or ID/license numbers). |
| `GET` | `/api/bookings/drivers/<id>/document/` | Owner Driver / Moderator | Stream private driver ID document stored outside `MEDIA_ROOT`. |
| `POST` | `/api/bookings/` | Phone-verified User (`booking`) | Create a `pending` booking request (30-min temporary hold; `409` if overlapping). |
| `GET` | `/api/bookings/my/` | Authenticated | Visitor's own bookings (`?status=`). |
| `GET` | `/api/bookings/<id>/` | Visitor / Driver / Moderator | Booking detail (auto-expires stale `pending`/`accepted` rows). |
| `POST` | `/api/bookings/<id>/confirm/` | Booking Visitor | Confirm an `accepted` booking and lock in `agreed_fare_riel` (`409` if expired/overlapping). |
| `POST` | `/api/bookings/<id>/cancel/` | Visitor / Driver / Moderator | Cancel a `pending`, `accepted`, or `confirmed` booking (`{ reason }`). |
| `GET` / `PATCH` | `/api/bookings/driver/profile/` | Driver | View or update the caller's own driver profile (cannot modify `approval_status`). |
| `POST` | `/api/bookings/driver/apply/` | Phone-verified User | Submit (or resubmit after rejection) a driver verification application (`multipart/form-data`). |
| `PUT` | `/api/bookings/driver/destinations/` | Driver | Replace the destinations served (`{ destinations: [{ destination, default_fare_riel }] }`). |
| `GET` / `POST` / `DELETE` | `/api/bookings/driver/blocked-slots/` | Driver | Manage personal blocked date/time intervals. |
| `GET` | `/api/bookings/driver/bookings/` | Approved Driver | List bookings assigned to the driver (`?status=`). |
| `POST` | `/api/bookings/<id>/accept/` | Assigned Approved Driver | Accept a `pending` booking with `{ quoted_fare_riel, driver_note }` (30-min hold for visitor confirmation). |
| `POST` | `/api/bookings/<id>/reject/` | Assigned Approved Driver | Reject a `pending` booking with `{ reason }`. |
| `POST` | `/api/bookings/<id>/complete/` | Assigned Approved Driver | Mark a `confirmed` booking as `completed`. |
