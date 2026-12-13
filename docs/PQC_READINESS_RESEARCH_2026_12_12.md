# Post-quantum cryptography (PQC) readiness – research and roadmap

Date: 2026-12-12. Status: **research only, no code changed.** Evidence labels follow
`eqms-backend/docs/system/00_EVIDENCE_CONVENTIONS.md` (source-confirmed = seen in this repo;
external = from standards/vendor documentation, to be re-checked before a decision).

## 1. Why this matters for EQMS (the real threat)

- **Harvest-now, decrypt-later (HNDL):** traffic recorded today can be decrypted once a
  cryptographically relevant quantum computer exists. This hits *key exchange* (TLS), not AES data.
- **Long-retention signatures:** GMP records are kept for decades. A signature made with RSA/ECDSA
  today may be forgeable before the retention period ends. This hits *signatures/evidence*.
- Symmetric crypto (AES-256, SHA-256/384, HMAC-SHA-256) is **not** broken by quantum computers
  (Grover halves the effective strength; AES-256 stays adequate). It needs no replacement.
- External: NIST standards published Aug 2024 – FIPS 203 (ML-KEM, key exchange), FIPS 204 (ML-DSA,
  signatures), FIPS 205 (SLH-DSA, hash-based signatures); FN-DSA (FIPS 206) and HQC were still in
  draft/selection. NIST IR 8547 plans to deprecate RSA/ECC-112-bit by 2030 and disallow by 2035.

## 2. Cryptography inventory (source-confirmed unless noted)

| Area | What the repo does | Quantum exposure | Action |
|---|---|---|---|
| Browser ↔ site transport | `nginx/nginx.conf` listens on **port 80 only**; a comment marks where `listen 443 ssl` goes "once certificates are available". No TLS terminator in this repo's compose. | **High, if production TLS is terminated by something outside this repo** (HNDL). Today on DEV: no TLS at all. | Decide the production TLS terminator, then enable hybrid key exchange there (Phase 1). |
| Service ↔ service (backend ↔ Postgres/Redis/MinIO/OnlyOffice/Graph) | Inside the Docker network; JDBC URL has no `sslmode`. | Low on one host; medium if services are split across hosts. | Out of scope until deployment topology is fixed. |
| Access tokens | JJWT, HMAC key from a secret (`TokenService`, `Keys.hmacShaKeyFor`) → HS256/384/512. | **None** (symmetric). | Keep. Ensure secret ≥ 256 bits. |
| Passwords | `PasswordEncoder` in `AuthBeansConfig` (BCrypt-style). | None (hash). | Keep. |
| TOTP/MFA | `HmacSHA1` per RFC 6238. | None for quantum; SHA-1 is only the standard's choice. | Keep. |
| At-rest secrets | `AiKeyCipher`, `NotificationEmailCipher`: AES-256-GCM, key from HMAC/master. | None. | Keep; document key custody. |
| Preview grants / share links | HMAC-SHA-256 (`ControlledCopyPreviewGrantService`, `KnowledgeShareLinkService`). | None. | Keep. |
| File integrity | SHA-256 checksums (`FileStorageService`, `MinioObjectStorageService`). | None. | Keep. |
| Electronic signature | Server-issued `signatureToken`, single use, bound to the transaction (not a public-key signature). | **Not a PKI signature**, so no RSA/ECC to replace. Evidence strength comes from the audit record, not from asymmetric crypto. | See Phase 3 (optional notarisation). |
| Audit trail | Rows in Postgres. No per-row or chained signature/hash was found by search (**suspected**: verify before relying on it). | Tamper evidence relies on DB access control, not cryptography. | Phase 3 candidate. |
| Backups / WORM | MinIO object lock, backup checksums. TLS to MinIO not enforced inside the network. | Low. | Include in transport decision. |
| Outbound (SMTP, Microsoft Graph, AI providers, NAS) | Java default TLS from the JVM. Runs on Java 25 LTS (Temurin 25.0.5.1) since 2026-12-13. | **Measured:** this JVM negotiates X25519MLKEM768 by default (Java 21 did not). The remote server must offer it too; not checked per provider. | Keep the image on the latest 25 update; `eqms.pqc.jvm.hybrid.tls.supported` must stay 1. |

**Headline finding:** the application itself holds almost no asymmetric cryptography that quantum
computers break. The exposures are (a) transport encryption at the edge and (b) the long-term
integrity evidence of records. Both are cheaper to fix than a full "replace RSA everywhere" project.

## 3. Platform facts that decide the options (external, re-check versions)

- **Browsers** (current Chrome/Edge/Firefox) already offer the hybrid group **X25519MLKEM768** by
  default; the server only has to support it.
- **OpenSSL 3.5 (Apr 2025, LTS)** includes ML-KEM, ML-DSA, SLH-DSA and prefers the hybrid group by
  default → an nginx/HAProxy build on OpenSSL ≥ 3.5 gives hybrid TLS with no application change.
  Go ≥ 1.24 (MinIO, Caddy, Traefik) also negotiates X25519MLKEM768 by default.
- **Java:** JDK 24 added ML-KEM (JEP 496) and ML-DSA (JEP 497) to the JCA. **This project targets
  Java 21** (`pom.xml`), so it has neither; Bouncy Castle (1.79+) supplies ML-KEM/ML-DSA/SLH-DSA
  for Java 21. Hybrid TLS inside the JVM arrives with later JDKs, not 21.
- **Certificates:** PQC certificate chains (ML-DSA) are not yet accepted by public CAs/browsers.
  Keep ECDSA/RSA *certificates* for now; the quantum-safe part today is the **key exchange**.

## 4. Options

| Option | Protects | Effort | Risk |
|---|---|---|---|
| A. Hybrid TLS at the reverse proxy (X25519MLKEM768) | Browser↔server HNDL | Low – config + image with OpenSSL ≥ 3.5 | Low; falls back to classical when a client lacks support |
| B. ML-DSA/SLH-DSA notarisation of audit/records | Long-term integrity of GMP evidence | Medium–high – key custody, verification, retention, QA meaning | Medium; needs a Decision Log entry |
| C. Crypto-agility layer (algorithm registry, versioned key IDs, admin inventory screen) | Future switches without code rewrites | Medium | Low; but only valuable alongside A/B |
| D. Do nothing until JDK/standards settle | – | None | HNDL window stays open |

## 5. Recommended roadmap

**Phase 0 – decisions (owner/QA, before any code)**
1. Where is production TLS terminated (this nginx, a load balancer, an external WAF)? PQC work
   targets that component.
2. Retention horizon of GMP records and whether the audit trail must stay verifiable for that long
   (if ≤ 10 years the urgency of Phase 3 is lower).
3. Is a Decision Log entry needed for any change in what an electronic signature "means"? (Yes if
   Phase 3 is chosen; no for Phase 1.)

**Phase 1 – hybrid TLS at the edge (recommended first, low risk)**
- 1a. Terminate TLS on nginx built with OpenSSL ≥ 3.5 (or an equivalent proxy); set
  `ssl_ecdh_curve X25519MLKEM768:X25519:secp384r1;`, TLS 1.3 only.
- 1b. Plan the JDK move 21 → 25 LTS (or newer) so outbound TLS and JCA gain ML-KEM/ML-DSA natively;
  treat it as its own change with the full regression suite (it is a platform upgrade, not a
  feature).
- Evidence: `openssl s_client -groups X25519MLKEM768` handshake log; browser security panel; a
  fallback test with a client that lacks the group.

**Phase 2 – inventory and agility (small, enabling)**
- Put the table in §2 into the SDS as a controlled cryptographic inventory and review it per release.
- Record algorithm + key-version in every place we later sign or encrypt (`alg`, `kid` fields) so
  a switch is data, not code.

**Phase 3 – quantum-safe integrity of long-lived records (only after Phase 0 decisions)**
- Periodically (e.g. daily) compute a SHA-256 Merkle root over new audit rows and finalised
  record checksums, sign it with **ML-DSA-65** (Bouncy Castle) in addition to the current evidence,
  and store the signature + public-key id. Verification tool + failure alert.
- Keys: held outside the application DB (HSM/KMS or sealed file), rotated, with a documented
  recovery. This is the hard part, not the algorithm.
- Do **not** replace existing evidence; add to it (dual evidence), so retention and inspection
  rules stay intact.
- Required validation evidence: negative tests (tampered row detected, wrong key rejected),
  restore-from-backup verification, key-rotation test, and one change record per
  `08_ONE_CHANGE_RECORD_TEMPLATE.md`.

## 6. What we deliberately do **not** recommend now

- Replacing HS256 JWT, BCrypt, AES-GCM, HMAC or SHA-256: they are not the quantum-vulnerable parts.
- PQC certificates for the site: not supported by public trust stores yet.
- A custom "PQC admin switch" before Phases 0–1 exist: it would configure nothing real.

## 7. Open points to verify before acting

1. Confirm there is no hash chain/signature on audit rows (source search only, not exhaustive).
2. Confirm the production reverse proxy and its OpenSSL version.
3. Re-check library/JDK versions and NIST status (FN-DSA, HQC) at decision time; this document
   reflects knowledge to mid-2026 and external facts are not runtime-confirmed here.
