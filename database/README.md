# Database Operations & Backups

BTB Price Guide uses **PostgreSQL 18** (`UTF8`) as its database engine. Django migrations live inside each app:

- `backend/accounts/migrations/` (5 migrations: custom `User`, `PhoneVerification`, `Notification`)
- `backend/catalog/migrations/` (1 migration: `Category`, `Unit`, `Item`, `Area`, `Location`)
- `backend/prices/migrations/` (5 migrations: `PriceSubmission`, `SubmissionPhoto`, `ModerationReview`, `PriceLike`, `PriceComment`, composite query indexes & category sync)
- `backend/web/migrations/` (1 migration: `Banner`)

This folder holds operational database files:

- `backups/` — Timestamped PostgreSQL dumps (`database.dump`), uploaded media copies, and snapshots (git-ignored).
- `scripts/` — PowerShell helper scripts (`backup.ps1`).
- `seeds/` — Placeholder for standalone SQL/JSON seed fixtures (application seeds run via Django management commands below).

## Create a Backup

Run from the project root in PowerShell:

```powershell
powershell -ExecutionPolicy Bypass -File .\database\scripts\backup.ps1
```

This reads PostgreSQL connection values from `backend\.env` and writes `database.dump` plus `backend\media` into `database\backups\YYYY-MM-DD_HHmm\`. Your `backend\.env` file is intentionally excluded.

## Restore a Backup

1. Ensure PostgreSQL is running and an empty target database exists matching `backend\.env`.
2. Restore the dump (replace the folder name with the backup you want):

```powershell
pg_restore -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME --clean --if-exists database\backups\2026-12-08_1344\database.dump
```

3. Copy `database\backups\<timestamp>\media` into `backend\media`.

## Seed & Maintenance Commands

Run these from `backend\` using the project virtual environment:

```powershell
cd d:\jcode\BTB_price\backend
..\venv\Scripts\python.exe manage.py seed_catalog                     # Starter categories, units, areas, items, and locations
..\venv\Scripts\python.exe manage.py seed_test_prices                 # Optional demo prices (--clear removes them)
..\venv\Scripts\python.exe manage.py recheck_flags                    # Re-run outlier and duplicate checks on pending prices
..\venv\Scripts\python.exe manage.py backfill_pending_notifications   # Create missing staff notifications for pending submissions (idempotent)
..\venv\Scripts\python.exe manage.py cleanup_stale_notifications      # Mark read stale pending notifications for reviewed submissions (idempotent)
```
