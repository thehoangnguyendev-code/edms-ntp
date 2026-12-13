# PQC-2026-12-12

Decision: DEC-PQC-2026-12-12-01. Plan and inventory: docs/PQC_READINESS_RESEARCH_2026_12_12.md. Not committed, not deployed to DEV.

## Invariants
No audit record, electronic signature, signature meaning, permission or lifecycle changes. Seals only ADD evidence; the existing append-only trigger on audit_logs is untouched.

## Changes
- Transport: `nginx/nginx.tls.conf` (TLS 1.3 only, `X25519MLKEM768:X25519:secp384r1`, HSTS, HTTP->HTTPS redirect), shared `nginx/snippets/`, `docker-compose.gmp.yml` (nginx 1.29-alpine / OpenSSL 3.5, `TLS_CERT_DIR` mandatory, port 443), env examples, `scripts/eqms-tls-selfsigned.ps1`, `scripts/eqms-pqc-tls-check.ps1`. `nginx.conf` stays plain HTTP (DEV).
- Evidence: V997 (`integrity_seals`, `integrity_seal_keys`, append-only triggers), package `com.eqms.service.integrity` (ML-DSA-65 via Bouncy Castle 1.80, Merkle root, hash chain, daily job 01:30 with Redis lease, verification), volume `eqms_integrity_seal`, properties `app.integrity-seal.*`, three Prometheus alerts.

## Evidence run
- Unit: IntegritySealServiceTest 12/12 (seal, chain, lag, changed/removed/added row, missing seal, foreign-key signature, tampered body, key reuse/loss, disabled, no key, field-boundary collisions).
- TLS edge (self-signed, real nginx 1.29 container): eqms-pqc-tls-check 4/4 PASS: X25519MLKEM768 negotiated on TLS 1.3; X25519-only client connects; TLS 1.2 refused; HTTP redirects. Site served through it (200, HSTS header).
- Clone of DEV DB (eqms_pq, removed afterwards): V997 applied; first seal covered 109,340 rows in ~2.6 s, signature 3,309 bytes; the verification run after it reported no problem; after the first audit row was changed with the trigger disabled, the next run logged "seal 1: the audit rows no longer match the sealed root". With the trigger enabled the UPDATE is refused, also with app.allow_audit_purge.

## Follow-up 2026-12-13 (three open points of the first record)
- Document editor: `nginx.tls.conf` has a second TLS server block (port 8443 inside, `ONLYOFFICE_HTTPS_PORT` outside) in front of the Document Server, websocket headers included; `VITE_ONLYOFFICE_URL` becomes https. MinIO is never reached by a browser (no pre-signed URLs found). Evidence: hybrid/classical/TLS 1.2 checks 3/3 on that port; `api.js` and `/healthcheck` served; socket.io polling 200; a bare websocket request answers 400 both direct and through the edge (no valid editor session), so a real editing session over TLS is NOT yet tested.
- Backend runtime: Dockerfile, compose and CI move to Java 25 LTS (language level stays 21). **Measured, correcting an earlier assumption of this record: the Temurin 25.0.5.1 JVM offers and negotiates the hybrid group X25519MLKEM768 by default** (a Java client in that image against the TLS edge: nginx logged `curve=X25519MLKEM768`; the same client on Java 21.0.13: `curve=X25519`; a client that offers only the hybrid group connects). So the backend's calls to other servers (SMTP, Graph, AI providers, storage) are post-quantum protected on the JVM side after this change, **where the other server also offers the group**; whether each of them does was not checked. `PqcRuntimeProbe` reports the JVM side (`eqms.pqc.jvm.hybrid.tls.supported`, 1 on DEV, startup log line). The first version of this record and of the inventory said Java 25 had no hybrid TLS (JEP 527 is a JDK 27 feature); the Temurin update 25.0.5.1 evidently has it, so a build on an older 25.0.x may not: the probe and the Dockerfile tag `25-jre-jammy` (latest 25 update) are the safeguard.
- Screen: Audit Trail > Integrity Seals (`/audit-trail/integrity`), read-only: figures, last scheduled check result, problems, paged list of seals newest first. Visible with `audittrail.module.view` / `audit.view` (**proposal, no new permission**). It never starts a check (a check reads many rows). Evidence: IntegritySealServiceTest 13/13, IntegritySealControllerTest 2/2 (refusal without permission, paging bounds), PqcRuntimeProbeTest 2/2, frontend AuditTrailIntegrityView tests 4/4, settings index rebuilt.

## Open / not done (first record, still true unless named above)
- Not tested: restart of a backend with a volume key on PROD hardware; the alert rules were not loaded into a running Prometheus; hybrid TLS for the OnlyOffice and MinIO browser URLs (VITE_ONLYOFFICE_URL) and for backend outbound calls (Java 21).
- Authorised permanent document deletion removes audit rows: a seal covering them reports "rows removed" (by design, see message); a policy for re-sealing is not decided.
- No screen shows the seals; verification is the daily job, its log and the metrics. Full backend suite and full vitest were not re-run after this change.
- Key custody, HSM/KMS, retention of seals, DEV/TEST/PROD rollout: owner/QA decisions listed in DEC-PQC-2026-12-12-01.
