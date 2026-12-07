# Windows helper for a NATIVE PostgreSQL install (no Docker).
# Reads POSTGRES_PASSWORD from backend/.env and creates role workops_user + databases workops / workops_test.
# psql will prompt for the *postgres superuser* password; it is never written to disk.
param(
  [string]$Psql = "C:\Program Files\PostgreSQL\19\bin\psql.exe",
  [string]$SuperUser = "postgres",
  [string]$DbHost = "127.0.0.1",
  [int]$Port = 5432
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root "backend\.env"
if (-not (Test-Path $envFile)) { throw "backend/.env not found. Copy backend/.env.example to backend/.env first." }
$line = Get-Content $envFile | Where-Object { $_ -match '^POSTGRES_PASSWORD=' } | Select-Object -First 1
$appPassword = $line -replace '^POSTGRES_PASSWORD=', ''
if (-not $appPassword -or $appPassword -match 'replace_with') { throw "Set POSTGRES_PASSWORD in backend/.env first." }
& $Psql -h $DbHost -p $Port -U $SuperUser -d postgres -v "app_password=$appPassword" -f (Join-Path $PSScriptRoot "setup-local-postgres.sql")
if ($LASTEXITCODE -ne 0) { throw "psql failed with exit code $LASTEXITCODE" }
Write-Host "Done. Next: cd backend; npm run db:migrate:deploy; npm run db:seed; npm test"
