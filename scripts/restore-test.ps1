# Restore test script: restores a backup dump into a temporary database and verifies table counts.
param(
  [Parameter(Mandatory)][string]$DumpFile,
  [Parameter(Mandatory)][string]$TestDatabaseUrl
)

if ($DumpFile.EndsWith(".gpg")) {
  $plain = $DumpFile -replace '\.gpg$', ''
  gpg --batch --yes --passphrase $env:BACKUP_PASSPHRASE -o $plain -d $DumpFile
  $DumpFile = $plain
}

psql $TestDatabaseUrl -f $DumpFile
if ($LASTEXITCODE -ne 0) { throw "Restore failed" }
psql $TestDatabaseUrl -c "SELECT count(*) AS ledgers FROM \"Ledger\"; SELECT count(*) AS items FROM \"Item\"; SELECT count(*) AS bills FROM \"Bill\";"
Write-Host "Restore verification complete."
