# Daily encrypted mysqldump backup to external drive (FR-L2)
param(
  [string]$BackupDir = "E:\backups",
  [string]$Passphrase = $env:BACKUP_PASSPHRASE,
  [string]$MysqlBin = "C:\Program Files\MySQL\MySQL Server 8.0\bin"
)

New-Item -ItemType Directory -Force $BackupDir | Out-Null
$stamp = Get-Date -Format "yyyy-MM-dd"
$mysqldump = Join-Path $MysqlBin "mysqldump.exe"
if (-not (Test-Path $mysqldump)) { $mysqldump = "mysqldump" }

foreach ($co in @("SYSTEM", "ANGALAMMAN", "BHAGAVATHI")) {
  $url = [Environment]::GetEnvironmentVariable("DATABASE_URL_$co")
  if (-not $url) { continue }
  $u = [System.Uri]$url
  $userInfo = $u.UserInfo.Split(":")
  $user = $userInfo[0]
  $pass = if ($userInfo.Length -gt 1) { $userInfo[1] } else { "" }
  $dbName = $u.AbsolutePath.TrimStart("/")
  $sql = Join-Path $BackupDir "$($co.ToLower())-$stamp.sql"
  $env:MYSQL_PWD = $pass
  & $mysqldump -h $u.Host -P $u.Port -u $user --single-transaction --routines --triggers $dbName --result-file=$sql
  $env:MYSQL_PWD = ""
  if ($LASTEXITCODE -ne 0) { throw "mysqldump failed for $co" }
  if ($Passphrase) {
    if (-not (Get-Command gpg -ErrorAction SilentlyContinue)) {
      throw "gpg is required when Passphrase is provided; refusing to leave unencrypted SQL dump at $sql"
    }
    $Passphrase | gpg --batch --yes --passphrase-fd 0 -c $sql
    if ($LASTEXITCODE -ne 0) { throw "gpg encryption failed for $co" }
    Remove-Item $sql
  }
}
Write-Host "Backup completed to $BackupDir"
