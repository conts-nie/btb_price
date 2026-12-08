# Backs up the database and uploaded photos into database\backups\YYYY-MM-DD_HHmm
$ErrorActionPreference = "Stop"
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $repoRoot

# Read database settings from backend\.env (they stay on this PC)
$envFile = Join-Path "backend" ".env"
if (-not (Test-Path $envFile)) {
    throw "Could not find $envFile."
}
$settings = @{}
foreach ($line in Get-Content $envFile) {
    $text = $line.Trim()
    if ($text -eq "" -or $text.StartsWith("#")) { continue }
    $parts = $text -split "=", 2
    if ($parts.Count -eq 2) {
        $settings[$parts[0].Trim()] = $parts[1].Trim().Trim('"').Trim("'")
    }
}

# Find pg_dump
$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
if (-not $pgDump) {
    $pgDump = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\pg_dump.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $pgDump) {
    throw "pg_dump was not found. Install the PostgreSQL command line tools or add them to PATH."
}

$stamp = Get-Date -Format "yyyy-MM-dd_HHmm"
$target = Join-Path (Join-Path "database" "backups") $stamp
New-Item -ItemType Directory -Force -Path $target | Out-Null

# Database
$env:PGPASSWORD = $settings["DB_PASSWORD"]
try {
    & $pgDump -h $settings["DB_HOST"] -p $settings["DB_PORT"] -U $settings["DB_USER"] `
        -F c -f (Join-Path $target "database.dump") $settings["DB_NAME"]
    if ($LASTEXITCODE -ne 0) { throw "pg_dump failed (exit code $LASTEXITCODE)." }
}
finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}

# Uploaded photos (receipts, menus, banners)
$mediaDir = Join-Path "backend" "media"
if (Test-Path $mediaDir) {
    Copy-Item $mediaDir (Join-Path $target "media") -Recurse
}

$size = (Get-ChildItem $target -Recurse -File | Measure-Object Length -Sum).Sum / 1MB
Write-Host ("Backup saved to {0} ({1:N1} MB)" -f $target, $size)
Write-Host "Your backend\.env file is not included. Keep a private copy of it yourself."