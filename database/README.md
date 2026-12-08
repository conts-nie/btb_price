# Database Operations & Backups

BTB Price Guide uses **PostgreSQL** as its database engine. Django migrations remain inside each Django app (`backend/accounts/migrations/`, `backend/catalog/migrations/`, `backend/prices/migrations/`, `backend/web/migrations/`).

This folder holds operational database files:

- `backups/` — Timestamped PostgreSQL dumps (`database.dump`), uploaded media copies, and snapshots (git-ignored).
- `scripts/` — PowerShell helper scripts (`backup.ps1`).
- `seeds/` — Placeholder for standalone SQL/JSON seed fixtures (application seeds currently run via Django management commands below).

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
pg_restore -h localhost -U YOUR_DB_USER -d YOUR_DB_NAME --clean --if-exists database\backups\2026-12-01_1908\database.dump
```

3. Copy `database\backups\<timestamp>\media` into `backend\media`.

## Seed Data Commands

Run these from `backend\` with the virtual environment activated:

```powershell
cd backend
python manage.py seed_catalog       # Starter categories, units, areas, items, and locations
python manage.py seed_test_prices   # Optional demo prices (--clear removes them)
python manage.py recheck_flags      # Re-run outlier and duplicate checks on pending prices
```
