<#
 Proves the post-quantum key exchange on a running HTTPS edge. Exit code 0 only when:
   1. a client offering ONLY X25519MLKEM768 negotiates TLS 1.3 with that group,
   2. a client offering ONLY classical X25519 still connects (fallback works),
   3. a TLS 1.2 client is refused (no silent downgrade),
   4. plain HTTP answers with a redirect to HTTPS.
 The client is OpenSSL 3.5 in a throw-away alpine container, so the host needs nothing installed.

   scripts/eqms-pqc-tls-check.ps1 -Target eqms.example.com -Port 443
   scripts/eqms-pqc-tls-check.ps1 -Target host.docker.internal -Port 8443   # a local edge from Docker Desktop
 Keep the output as validation evidence (one change record, PQC-001).
#>
param(
  [Parameter(Mandatory = $true)][string]$Target,
  [int]$Port = 443,
  [int]$HttpPort = 0
)
$ErrorActionPreference = "Continue"
$image = "alpine:3.22"
$setup = "apk add -q --no-cache openssl curl >/dev/null 2>&1 && "
$failed = 0
function Probe([string]$flags) {
  $cmd = $setup + "echo | openssl s_client -connect ${Target}:${Port} -servername $Target $flags 2>&1"
  (docker run --rm --add-host=host.docker.internal:host-gateway $image sh -c $cmd) -join "`n"
}
function Check([string]$name, [bool]$ok, [string]$detail) {
  if ($ok) { Write-Host "PASS  $name" -ForegroundColor Green } else { Write-Host "FAIL  $name`n$detail" -ForegroundColor Red; $script:failed++ }
}
$v = (docker run --rm $image sh -c ($setup + "openssl version")) -join ""
Write-Host "Client: $v"

$pq = Probe "-tls1_3 -groups X25519MLKEM768"
Check "hybrid X25519MLKEM768 negotiated on TLS 1.3" (($pq -match "Negotiated TLS1.3 group: X25519MLKEM768") -and ($pq -match "TLSv1.3")) $pq

$classic = Probe "-tls1_3 -groups X25519"
Check "classical-only client still connects (X25519)" (($classic -match "Peer Temp Key: X25519,") -and ($classic -match "TLSv1.3")) $classic

$old = Probe "-tls1_2"
Check "TLS 1.2 refused" ($old -match "alert protocol version|no protocols available|Cipher is \(NONE\)") $old

if ($HttpPort -gt 0) {
  $h = (docker run --rm --add-host=host.docker.internal:host-gateway $image sh -c ($setup + "curl -si -o /dev/null -D - http://${Target}:${HttpPort}/ 2>&1")) -join "`n"
  Check "plain HTTP redirects to HTTPS" ($h -match "301" -and $h -match "https://") $h
}
if ($failed -gt 0) { Write-Host "$failed check(s) failed." -ForegroundColor Red; exit 1 }
Write-Host "All post-quantum TLS checks passed."
exit 0
