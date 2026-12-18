# Installs the Unified Billing & Inventory Node.js server as a Windows Service via NSSM.
# Run as Administrator in PowerShell.
param(
  [string]$ServiceName = "UBI-Server",
  [string]$AppDir = "E:\unified-billing-inventory\apps\api",
  [string]$NodePath = (Get-Command node).Source
)

$nssm = Get-Command nssm -ErrorAction SilentlyContinue
if (-not $nssm) {
  Write-Error "NSSM not found on PATH. Download from https://nssm.cc/ and add to PATH."
  exit 1
}

& nssm install $ServiceName $NodePath "$AppDir\dist\server.js"
& nssm set $ServiceName AppDirectory $AppDir
& nssm set $ServiceName DisplayName "Unified Billing & Inventory Server"
& nssm set $ServiceName Start SERVICE_AUTO_START
& nssm set $ServiceName AppStdout "$AppDir\logs\service-out.log"
& nssm set $ServiceName AppStderr "$AppDir\logs\service-err.log"
& nssm set $ServiceName AppRotateFiles 1
& nssm set $ServiceName AppRotateBytes 5242880

New-Item -ItemType Directory -Force "$AppDir\logs" | Out-Null
& nssm start $ServiceName
Write-Host "Service '$ServiceName' installed and started."
