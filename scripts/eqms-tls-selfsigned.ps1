<#
 Makes a SELF-SIGNED certificate pair for a TEST edge (nginx/nginx.tls.conf): fullchain.pem and privkey.pem in -OutDir.
 ECDSA P-256 (the certificate stays classical; the post-quantum part is the key exchange, see
 docs/PQC_READINESS_RESEARCH_2026_12_12.md). NOT for PROD: PROD uses the certificate of the approved CA.

   scripts/eqms-tls-selfsigned.ps1 -OutDir D:\eqms-test-tls -HostName eqms-test.local
#>
param(
  [Parameter(Mandatory = $true)][string]$OutDir,
  [string]$HostName = "localhost",
  [int]$Days = 365
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$full = (Resolve-Path $OutDir).Path
if ((Test-Path (Join-Path $full "privkey.pem")) -and -not $env:EQMS_TLS_OVERWRITE) {
  throw "privkey.pem already exists in $full. Set `$env:EQMS_TLS_OVERWRITE='1' to replace it."
}
# OpenSSL runs in a throw-away container, so the host needs nothing installed.
$cmd = "apk add -q --no-cache openssl >/dev/null && openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days $Days -subj /CN=$HostName -addext subjectAltName=DNS:$HostName,DNS:localhost,IP:127.0.0.1 -keyout /out/privkey.pem -out /out/fullchain.pem"
# openssl prints its progress on stderr; that is not a failure, the exit code is.
$ErrorActionPreference = "Continue"
docker run --rm -v "${full}:/out" alpine:3.22 sh -c $cmd 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw "openssl failed" }
Write-Host "Written: $full\fullchain.pem and $full\privkey.pem. Set TLS_CERT_DIR=$full in the TEST env file."
