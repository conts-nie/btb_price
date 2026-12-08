# REST API Reference — BTB Price Guide

- **Base URL**: `/api` (same-origin on `http://localhost:8000/api` in production builds; `http://127.0.0.1:8000/api` during Vite dev).
- **Authentication**: Send DRF token in the header:
  ```http
  Authorization: Bearer <token>
  ```
- **Pagination**: Paginated endpoints use DRF `PageNumberPagination` (`page_size = 20`) returning `{ "count", "next", "previous", "results": [...] }`.
- **Rate Limits**:
  - `auth` scope: `10/min` (register, login, password change, phone verification).
  - `submit` scope: `30/hour` (price submissions).

---

## 1. Authentication & Profile (`/api/auth/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register/` | Public (`auth`) | Create a contributor account (`username`, `phone`, `password`, optional `email`, `language`). Returns `{ token, user }`. |
| `POST` | `/api/auth/login/` | Public (`auth`) | Authenticate by phone number (with Cambodia `+855` / Khmer digit normalization) or username. Updates `last_login` and returns `{ token, user }`. |
| `POST` | `/api/auth/logout/` | Authenticated | Revokes the current user's auth token (`204 No Content`). |
| `GET` | `/api/auth/me/` | Authenticated | Return current user profile (`id`, `username`, `full_name`, `email`, `phone`, `phone_verified`, `language`, `role`, `points`, `is_active`, `is_moderator`, `can_submit_prices`, `is_superuser`, `date_joined`, `last_login`). |
| `PATCH` / `PUT` | `/api/auth/me/` | Authenticated | Update `full_name`, `username`, `email`, `language`. Protected fields (`role`, `phone`, `phone_verified`, `points`, `is_active`, `is_superuser`) are read-only. |
| `POST` | `/api/auth/change-password/` | Authenticated (`auth`) | Validate `current_password`, `new_password`, `confirm_password`, update password, rotate DRF token, and return `{ detail, token }`. |
| `GET` | `/api/auth/verify-phone/` | Authenticated | Current phone verification state (`phone`, `pending_phone`, `phone_verified`, `bot_ready`, `bot_link`, `has_active_verification`, `code_sent`, `expires_at`, `dev_mode`). |
| `POST` | `/api/auth/verify-phone/start/` | Authenticated (`auth`) | Start Telegram 6-digit verification for initial verification or changing an existing verified phone (`{ phone }`). |
| `POST` | `/api/auth/verify-phone/confirm/` | Authenticated (`auth`) | Verify 6-digit Telegram code (`{ code }`) and mark/update `phone_verified = true`. Returns `{ user }`. |

---

## 2. Notifications (`/api/notifications/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/notifications/unread-count/` | Authenticated | Lightweight single-`.count()` endpoint returning `{ unread_count, badge }` (`badge` is `""` at `0`, exact number `1`–`9`, or `"9+"` above `9` for staff/moderators; `0` / `""` for contributors). Matches the pending Review Queue count. |
| `GET` | `/api/notifications/` | Authenticated | List the authenticated user's notifications (`?limit=20` up to 50, `?unread_only=true`). Does not mark notifications read. |
| `POST` / `PATCH` | `/api/notifications/<id>/read/` | Authenticated | Mark one notification owned by the current user as read. Returns `{ notification, unread_count }`. |
| `POST` | `/api/notifications/read-all/` | Authenticated | Mark all unread notifications for the current user as read. Returns `{ marked_count, unread_count }`. |

---

## 3. Public Homepage & Catalog (`/api/`, `/api/catalog/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/home/` | Public | Homepage aggregate: `stats`, `usd_rate`, active `banners`, `categories` with `item_count`, 6 `latest_prices`, and 6 `popular_items`. |
| `GET` | `/api/banners/` | Public | Active homepage banners ordered by `sort_order`. |
| `GET` | `/api/catalog/categories/` | Public | All categories with active `item_count`. |
| `GET` | `/api/catalog/units/` | Public | All measurement units. |
| `GET` | `/api/catalog/areas/` | Public | All Battambang areas (`city`, `district`, `market_area`). |
| `GET` | `/api/catalog/locations/` | Public | Approved places (`?area=<id>`, `?search=<text>`). |
| `GET` | `/api/catalog/items/` | Public (paginated) | Active items with 90-day min/max/avg prices, report count, and latest photo (`?category=`, `?area=`, `?location=`, `?search=`, `?sort=price_asc\|price_desc\|popular\|latest`). |
| `GET` | `/api/catalog/items/<id>/` | Public | Single active item with 90-day summary, daily price history, and 10 most recent approved prices (`?area=`, `?location=`). |

---

## 4. Prices, Fair-Price Checker, Likes & Comments (`/api/prices/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/prices/submit/` | Verified User / Mod (`submit`) | Submit a price (`multipart/form-data` or JSON). Supports `item` or `category` + `suggested_name`, `location` or `new_place_area` + `new_place_name` + `new_place_latitude`/`new_place_longitude` (+ optional `new_place_address`), `price`, `currency` (`KHR`/`USD`), `price_date`, and optional `photo` (≤ 5 MB, JPG/PNG/WebP). |
| `GET` | `/api/prices/my/` | Authenticated (paginated) | Current user's submissions (`?status=pending\|approved\|rejected`). |
| `GET` | `/api/prices/latest/` | Public | Latest approved, non-flagged prices (`?limit=8`, max `20`). |
| `GET` | `/api/prices/<id>/` | Public | Single approved, non-flagged price detail. |
| `GET` | `/api/prices/summary/` | Public | 90-day statistical summary (`?item=<id>` required, optional `area`, `location`). |
| `GET` | `/api/prices/fair/` | Public | Fair-price verdict (`?item=<id>&price=<amount>&currency=KHR\|USD`, optional `area`, `location`). Returns `cheap`, `normal`, `overpriced`, or `unknown`. |
| `POST` | `/api/prices/<id>/like/` | Authenticated | Toggle a like on an approved price. Returns `{ liked, like_count }`. |
| `GET` | `/api/prices/<id>/comments/` | Public | List comments on an approved price. |
| `POST` | `/api/prices/<id>/comments/` | Authenticated | Add a comment (`{ text }`, max 300 chars) on an approved price. |
| `DELETE` | `/api/prices/<id>/comments/<comment_id>/` | Author / Moderator | Delete a comment (`204 No Content`). |

---

## 5. Moderation & Management (`/api/prices/`, `/api/manage/`)

All endpoints below require `IsModerator` (`is_superuser` or `role == "admin"`).

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/manage/dashboard/` | Dashboard stats, queue breakdown counts, 14-day submission chart series, and 5 latest pending submissions. |
| `GET` | `/api/prices/queue/` | Moderation queue (paginated; `?status=pending\|approved\|rejected`, `?outlier=true`, `?filter=all\|flagged\|item\|place`). |
| `PATCH` | `/api/prices/<id>/edit/` | Edit a pending submission (`item`, `category`, `location`, `price_riel`, `price_date`, or inline `new_item_name_en`, `new_item_name_km`, `new_item_unit`) and re-evaluate flags. |
| `POST` | `/api/prices/<id>/approve/` | Approve a pending submission (`{ "confirm_flagged": true }` required if flagged; returns `409` if unlinked item, flagged without confirmation, or already reviewed). |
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
