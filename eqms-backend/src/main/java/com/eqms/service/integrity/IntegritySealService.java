package com.eqms.service.integrity;

import com.eqms.service.integrity.IntegritySealStore.Seal;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.binder.MeterBinder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.security.MessageDigest;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Seals the audit trail and checks the seals (docs/PQC_READINESS_RESEARCH_2026_12_12.md, phase 3).
 *
 * <p>A seal covers every audit row inserted in {@code [previous seal end, now - lag)}: a Merkle root over the rows, chained to
 * the previous seal and signed with ML-DSA-65. It adds evidence; it never alters an audit row or an electronic signature.
 * Checking a seal needs only the public key stored in the database.
 */
@Service
public class IntegritySealService implements MeterBinder {

    private static final Logger log = LoggerFactory.getLogger(IntegritySealService.class);

    /** What one sealing run did. */
    public enum SealOutcome { SEALED, NOTHING_TO_SEAL, DISABLED }

    /**
     * One thing a check found, as a stable machine code plus the numbers it needs; the screen words it in the person's
     * language. {@code sealedRows} and {@code foundRows} are set only for ROWS_COUNT_CHANGED, {@code keyId} only for KEY_UNKNOWN.
     */
    public record Problem(long seq, String code, Long sealedRows, Long foundRows, String keyId) {
        public static final String SEQUENCE_GAP = "SEQUENCE_GAP";
        public static final String CHAIN_BROKEN = "CHAIN_BROKEN";
        public static final String PERIOD_GAP = "PERIOD_GAP";
        public static final String HASH_MISMATCH = "HASH_MISMATCH";
        public static final String KEY_UNKNOWN = "KEY_UNKNOWN";
        public static final String SIGNATURE_INVALID = "SIGNATURE_INVALID";
        public static final String ROWS_COUNT_CHANGED = "ROWS_COUNT_CHANGED";
        public static final String ROWS_CHANGED = "ROWS_CHANGED";

        static Problem of(long seq, String code) {
            return new Problem(seq, code, null, null, null);
        }

        /** English text for the server log only; the screen does not use it. */
        public String describe() {
            return "seal " + seq + ": " + code
                    + (sealedRows == null ? "" : " (sealed " + sealedRows + ", now " + foundRows + ")")
                    + (keyId == null ? "" : " (key " + keyId + ")");
        }
    }

    /** The result of a check. {@code problems} is empty when every checked seal is sound. */
    public record VerificationReport(int sealsChecked, int rowsRecomputedForSeals, List<Problem> problems) {
        public boolean ok() {
            return problems.isEmpty();
        }
    }

    /** One row of the seal list shown to a person. Periods and times are instants; the hashes are lowercase hex. */
    public record SealView(long seq, Instant periodStart, Instant periodEnd, long rowCount, String algorithm, String keyId,
                           String merkleRoot, String sealHash, Instant createdAt) {
    }

    /** The outcome of the last scheduled check, kept in memory: a check reads many rows, so a page view never starts one. */
    public record LastCheck(Instant checkedAt, int sealsChecked, int rowsRecomputedForSeals, List<Problem> problems) {
    }

    /** What the Audit Trail Integrity screen shows. */
    public record Overview(boolean enabled, String algorithm, long totalSeals, long totalRowsSealed, Instant newestSealAt,
                           LastCheck lastCheck, List<SealView> seals) {
    }

    private volatile LastCheck lastCheck;
    private final IntegritySealStore store;
    private final MlDsaSealKeys keys;
    private final boolean enabled;
    private final int lagMinutes;
    private final int recomputeLast;

    private final AtomicLong failures = new AtomicLong(-1);
    private final AtomicLong lastCheckEpoch = new AtomicLong(0);
    private final AtomicLong newestSealAge = new AtomicLong(-1);
    private final AtomicLong keyAvailable = new AtomicLong(1);

    IntegritySealService(IntegritySealStore store, MlDsaSealKeys keys,
                         @Value("${app.integrity-seal.enabled:true}") boolean enabled,
                         @Value("${app.integrity-seal.lag-minutes:10}") int lagMinutes,
                         @Value("${app.integrity-seal.verify-last:30}") int recomputeLast) {
        this.store = store;
        this.keys = keys;
        this.enabled = enabled;
        this.lagMinutes = Math.max(1, lagMinutes);
        this.recomputeLast = Math.max(1, recomputeLast);
    }

    public boolean enabled() {
        return enabled;
    }

    /** Seals everything written since the previous seal, up to the safety lag. Safe to call again at any time. */
    public SealOutcome sealPending() {
        if (!enabled) {
            return SealOutcome.DISABLED;
        }
        MlDsaSealKeys.SigningKey key;
        try {
            key = keys.signingKey();
            keyAvailable.set(1);
        } catch (RuntimeException unusable) {
            keyAvailable.set(0);
            throw unusable;
        }
        store.saveKey(key.keyId(), MlDsaSealKeys.ALGORITHM, key.publicKey());

        Optional<Seal> previous = store.latest();
        long start = previous.map(Seal::periodEndUs).orElse(0L);
        long end = store.periodEndMicros(lagMinutes);
        if (end <= start) {
            return SealOutcome.NOTHING_TO_SEAL;
        }
        List<byte[]> leaves = new ArrayList<>();
        store.streamLeaves(start, end, leaves::add);
        if (leaves.isEmpty()) {
            return SealOutcome.NOTHING_TO_SEAL;
        }
        long seq = previous.map(seal -> seal.seq() + 1).orElse(1L);
        byte[] previousHash = previous.map(Seal::sealHash).orElse(SealCodec.ZERO_HASH);
        byte[] root = SealCodec.merkleRoot(leaves);
        byte[] message = SealCodec.message(seq, previousHash, start, end, leaves.size(), root, key.keyId(), MlDsaSealKeys.ALGORITHM);
        byte[] signature = keys.sign(key, message);
        // A second server racing us writes the same seq: the primary key refuses it, nothing is sealed twice.
        store.insert(new Seal(seq, start, end, leaves.size(), root, previousHash, SealCodec.sha256(message), key.keyId(),
                MlDsaSealKeys.ALGORITHM, signature, Instant.now()));
        log.info("Audit trail seal {} written: {} rows, key {}", seq, leaves.size(), key.keyId());
        return SealOutcome.SEALED;
    }

    /**
     * Checks every seal (signature, chain, gaps, key) and recomputes the Merkle root of the newest {@code recomputeLast} seals
     * from the audit rows themselves. {@code recomputeAll} recomputes all of them (slow; use before an inspection).
     */
    public VerificationReport verify(boolean recomputeAll) {
        List<Seal> seals = store.all();
        List<Problem> problems = new ArrayList<>();
        int recomputed = 0;
        Seal before = null;
        for (int i = 0; i < seals.size(); i++) {
            Seal seal = seals.get(i);
            long n = seal.seq();
            if (before == null ? seal.seq() != 1 : seal.seq() != before.seq() + 1) {
                problems.add(Problem.of(n, Problem.SEQUENCE_GAP));
            }
            byte[] expectedPrevious = before == null ? SealCodec.ZERO_HASH : before.sealHash();
            if (!MessageDigest.isEqual(expectedPrevious, seal.previousHash())) {
                problems.add(Problem.of(n, Problem.CHAIN_BROKEN));
            }
            if (before != null && seal.periodStartUs() != before.periodEndUs()) {
                problems.add(Problem.of(n, Problem.PERIOD_GAP));
            }
            byte[] message = SealCodec.message(seal.seq(), seal.previousHash(), seal.periodStartUs(), seal.periodEndUs(),
                    seal.rowCount(), seal.merkleRoot(), seal.keyId(), seal.algorithm());
            if (!MessageDigest.isEqual(SealCodec.sha256(message), seal.sealHash())) {
                problems.add(Problem.of(n, Problem.HASH_MISMATCH));
            }
            Optional<byte[]> publicKey = store.publicKey(seal.keyId());
            if (publicKey.isEmpty()) {
                problems.add(new Problem(n, Problem.KEY_UNKNOWN, null, null, seal.keyId()));
            } else if (!keys.verify(publicKey.get(), message, seal.signature())) {
                problems.add(Problem.of(n, Problem.SIGNATURE_INVALID));
            }
            if (recomputeAll || i >= seals.size() - recomputeLast) {
                recomputed++;
                List<byte[]> leaves = new ArrayList<>();
                store.streamLeaves(seal.periodStartUs(), seal.periodEndUs(), leaves::add);
                if (leaves.size() != seal.rowCount()) {
                    problems.add(new Problem(n, Problem.ROWS_COUNT_CHANGED, seal.rowCount(), (long) leaves.size(), null));
                } else if (!leaves.isEmpty() && !MessageDigest.isEqual(SealCodec.merkleRoot(leaves), seal.merkleRoot())) {
                    problems.add(Problem.of(n, Problem.ROWS_CHANGED));
                }
            }
            before = seal;
        }
        record(seals, problems.size());
        VerificationReport report = new VerificationReport(seals.size(), recomputed, List.copyOf(problems));
        lastCheck = new LastCheck(Instant.now(), seals.size(), recomputed, report.problems());
        return report;
    }

    /** Newest first. {@code page} counts from 1. Read-only; never signs, verifies or reads audit rows. */
    public Overview overview(int page, int limit) {
        List<Seal> seals = store.all();
        int size = Math.max(1, Math.min(limit, 100));
        int from = (int) Math.min((long) Math.max(1, page) - 1, Integer.MAX_VALUE / size) * size;
        List<SealView> view = new ArrayList<>();
        for (int i = seals.size() - 1 - from; i >= 0 && view.size() < size; i--) {
            Seal seal = seals.get(i);
            view.add(new SealView(seal.seq(), Instant.ofEpochSecond(0, seal.periodStartUs() * 1000), Instant.ofEpochSecond(0, seal.periodEndUs() * 1000),
                    seal.rowCount(), seal.algorithm(), seal.keyId(), SealCodec.hex(seal.merkleRoot()), SealCodec.hex(seal.sealHash()), seal.createdAt()));
        }
        long rows = seals.stream().mapToLong(Seal::rowCount).sum();
        Instant newest = seals.isEmpty() ? null : seals.get(seals.size() - 1).createdAt();
        return new Overview(enabled, MlDsaSealKeys.ALGORITHM, seals.size(), rows, newest, lastCheck, List.copyOf(view));
    }

    private void record(List<Seal> seals, int problemCount) {
        failures.set(problemCount);
        lastCheckEpoch.set(Instant.now().getEpochSecond());
        newestSealAge.set(seals.isEmpty() ? -1 : Duration.between(seals.get(seals.size() - 1).createdAt(), Instant.now()).toSeconds());
    }

    @Override
    public void bindTo(MeterRegistry registry) {
        Gauge.builder("eqms.integrity.seal.enabled", () -> enabled ? 1 : 0).register(registry);
        Gauge.builder("eqms.integrity.seal.key.available", keyAvailable, AtomicLong::get).register(registry);
        Gauge.builder("eqms.integrity.seal.failures", failures, AtomicLong::get).register(registry);
        Gauge.builder("eqms.integrity.seal.newest.age.seconds", newestSealAge, AtomicLong::get).register(registry);
        Gauge.builder("eqms.integrity.seal.last.check.epoch.seconds", lastCheckEpoch, AtomicLong::get).register(registry);
    }
}
