package com.eqms.service.integrity;

import com.eqms.service.integrity.IntegritySealStore.Seal;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class IntegritySealServiceTest {

    /** In-memory stand-in for the database: audit rows keyed by insertion time, seals, public keys. */
    static class FakeStore implements IntegritySealStore {
        final TreeMap<Long, byte[]> rows = new TreeMap<>();
        final List<Seal> seals = new ArrayList<>();
        final Map<String, byte[]> keys = new TreeMap<>();
        long now;

        @Override public List<Seal> all() { return List.copyOf(seals); }
        @Override public Optional<Seal> latest() { return seals.isEmpty() ? Optional.empty() : Optional.of(seals.get(seals.size() - 1)); }
        @Override public long periodEndMicros(int lagMinutes) { return now - lagMinutes * 60_000_000L; }
        @Override public void streamLeaves(long startUs, long endUs, Consumer<byte[]> leaf) {
            rows.subMap(startUs, true, endUs, false).values().forEach(leaf);
        }
        @Override public void insert(Seal seal) {
            if (seals.stream().anyMatch(existing -> existing.seq() == seal.seq())) {
                throw new IllegalStateException("duplicate seq");
            }
            seals.add(seal);
        }
        @Override public Optional<byte[]> publicKey(String keyId) { return Optional.ofNullable(keys.get(keyId)); }
        @Override public void saveKey(String keyId, String algorithm, byte[] publicKey) { keys.putIfAbsent(keyId, publicKey); }

        void audit(long createdUs, String... fields) { rows.put(createdUs, SealCodec.leaf(Arrays.asList(fields))); }
    }

    @TempDir Path keyDir;
    FakeStore store;
    MlDsaSealKeys keys;
    IntegritySealService service;
    static final long MIN = 60_000_000L;

    @BeforeEach
    void setUp() {
        store = new FakeStore();
        keys = new MlDsaSealKeys(keyDir.toString(), true);
        service = new IntegritySealService(store, keys, true, 10, 30);
        store.now = 1_000 * MIN;
        for (int i = 1; i <= 5; i++) {
            store.audit(i * MIN, "row" + i, "UPDATED", "old", "new");
        }
    }

    @Test
    void sealsOnceAndTheSealVerifiesWithOnlyThePublicKey() {
        assertThat(service.sealPending()).isEqualTo(IntegritySealService.SealOutcome.SEALED);
        assertThat(store.seals).hasSize(1);
        Seal seal = store.seals.get(0);
        assertThat(seal.rowCount()).isEqualTo(5);
        assertThat(seal.algorithm()).isEqualTo("ML-DSA-65");
        assertThat(seal.signature().length).isGreaterThan(3000);
        assertThat(service.verify(true).ok()).isTrue();
        // nothing new: a second run does not seal again
        assertThat(service.sealPending()).isEqualTo(IntegritySealService.SealOutcome.NOTHING_TO_SEAL);
        assertThat(store.seals).hasSize(1);
    }

    @Test
    void secondSealContinuesTheChainAndCoversOnlyNewRows() {
        service.sealPending();
        store.now = 2_000 * MIN;
        store.audit(1_500 * MIN, "later", "CREATED", null, "x");
        assertThat(service.sealPending()).isEqualTo(IntegritySealService.SealOutcome.SEALED);
        Seal second = store.seals.get(1);
        assertThat(second.seq()).isEqualTo(2);
        assertThat(second.rowCount()).isEqualTo(1);
        assertThat(second.previousHash()).isEqualTo(store.seals.get(0).sealHash());
        assertThat(second.periodStartUs()).isEqualTo(store.seals.get(0).periodEndUs());
        assertThat(service.verify(true).ok()).isTrue();
    }

    @Test
    void rowsInsideTheSafetyLagAreLeftForTheNextSeal() {
        store.audit(999 * MIN, "too-fresh", "CREATED", null, "x"); // 1 minute old, lag is 10
        service.sealPending();
        assertThat(store.seals.get(0).rowCount()).isEqualTo(5);
    }

    @Test
    void aChangedAuditRowIsDetected() {
        service.sealPending();
        store.audit(3 * MIN, "row3", "UPDATED", "old", "FORGED");
        var report = service.verify(false);
        assertThat(report.ok()).isFalse();
        assertThat(report.problems()).anyMatch(p -> "ROWS_CHANGED".equals(p.code()));
    }

    @Test
    void aRemovedOrAddedAuditRowIsDetected() {
        service.sealPending();
        store.rows.remove(2 * MIN);
        assertThat(service.verify(false).problems()).anyMatch(p -> "ROWS_COUNT_CHANGED".equals(p.code()) && p.sealedRows() == 5 && p.foundRows() == 4);
        store.audit(2 * MIN, "row2", "UPDATED", "old", "new");
        store.audit(2 * MIN + 1, "extra", "UPDATED", "old", "new");
        assertThat(service.verify(false).problems()).anyMatch(p -> "ROWS_COUNT_CHANGED".equals(p.code()) && p.foundRows() == 6);
    }

    @Test
    void aMissingSealAndABrokenChainAreDetected() {
        service.sealPending();
        store.now = 2_000 * MIN;
        store.audit(1_500 * MIN, "a", "CREATED", null, "x");
        service.sealPending();
        store.now = 3_000 * MIN;
        store.audit(2_500 * MIN, "b", "CREATED", null, "x");
        service.sealPending();
        store.seals.remove(1);
        var problems = service.verify(false).problems();
        assertThat(problems).anyMatch(p -> "SEQUENCE_GAP".equals(p.code()));
        assertThat(problems).anyMatch(p -> "CHAIN_BROKEN".equals(p.code()));
    }

    @Test
    void aSignatureFromAnotherKeyIsRejected() {
        service.sealPending();
        Seal real = store.seals.get(0);
        // the attacker re-signs with his own key and stores that key under the original key id
        MlDsaSealKeys other = new MlDsaSealKeys(keyDir.resolve("other").toString(), true);
        var otherKey = other.signingKey();
        byte[] message = SealCodec.message(real.seq(), real.previousHash(), real.periodStartUs(), real.periodEndUs(),
                real.rowCount(), real.merkleRoot(), real.keyId(), real.algorithm());
        store.seals.set(0, new Seal(real.seq(), real.periodStartUs(), real.periodEndUs(), real.rowCount(), real.merkleRoot(),
                real.previousHash(), real.sealHash(), real.keyId(), real.algorithm(), other.sign(otherKey, message), real.createdAt()));
        assertThat(service.verify(false).problems()).anyMatch(p -> "SIGNATURE_INVALID".equals(p.code()));
    }

    @Test
    void aTamperedSealBodyIsRejected() {
        service.sealPending();
        Seal real = store.seals.get(0);
        store.seals.set(0, new Seal(real.seq(), real.periodStartUs(), real.periodEndUs(), real.rowCount() + 1, real.merkleRoot(),
                real.previousHash(), real.sealHash(), real.keyId(), real.algorithm(), real.signature(), real.createdAt()));
        var problems = service.verify(false).problems();
        assertThat(problems).anyMatch(p -> "HASH_MISMATCH".equals(p.code()));
        assertThat(problems).anyMatch(p -> "SIGNATURE_INVALID".equals(p.code()));
    }

    @Test
    void theSigningKeyIsReusedFromDiskAndALostKeyOnlyStartsANewOne() {
        service.sealPending();
        String firstKey = store.seals.get(0).keyId();
        // a restart reads the same key
        new IntegritySealService(store, new MlDsaSealKeys(keyDir.toString(), true), true, 10, 30);
        store.now = 2_000 * MIN;
        store.audit(1_500 * MIN, "a", "CREATED", null, "x");
        new IntegritySealService(store, new MlDsaSealKeys(keyDir.toString(), true), true, 10, 30).sealPending();
        assertThat(store.seals.get(1).keyId()).isEqualTo(firstKey);
        // the key files are lost: a new key signs, and the old seal stays valid with the old public key
        for (var name : keyDir.toFile().listFiles()) {
            name.delete();
        }
        store.now = 3_000 * MIN;
        store.audit(2_500 * MIN, "b", "CREATED", null, "x");
        new IntegritySealService(store, new MlDsaSealKeys(keyDir.toString(), true), true, 10, 30).sealPending();
        assertThat(store.seals.get(2).keyId()).isNotEqualTo(firstKey);
        assertThat(store.keys).hasSize(2);
        assertThat(service.verify(true).ok()).isTrue();
    }

    @Test
    void withoutAKeyAndWithoutPermissionToCreateOneNothingIsSealed() {
        var strict = new IntegritySealService(store, new MlDsaSealKeys(keyDir.resolve("empty").toString(), false), true, 10, 30);
        assertThatThrownBy(strict::sealPending).isInstanceOf(IllegalStateException.class);
        assertThat(store.seals).isEmpty();
    }

    @Test
    void overviewIsNewestFirstPagedAndShowsTheLastCheckOnlyAfterOneRan() {
        service.sealPending();
        store.now = 2_000 * MIN; store.audit(1_500 * MIN, "a", "CREATED", null, "x"); service.sealPending();
        store.now = 3_000 * MIN; store.audit(2_500 * MIN, "b", "CREATED", null, "x"); service.sealPending();
        var first = service.overview(1, 2);
        assertThat(first.totalSeals()).isEqualTo(3);
        assertThat(first.totalRowsSealed()).isEqualTo(7);
        assertThat(first.seals()).extracting(IntegritySealService.SealView::seq).containsExactly(3L, 2L);
        assertThat(service.overview(2, 2).seals()).extracting(IntegritySealService.SealView::seq).containsExactly(1L);
        assertThat(service.overview(99, 2).seals()).isEmpty();
        assertThat(first.lastCheck()).isNull();
        service.verify(false);
        assertThat(service.overview(1, 2).lastCheck().problems()).isEmpty();
        assertThat(service.overview(1, 1000).seals()).hasSize(3);
        assertThat(first.seals().get(0).merkleRoot()).hasSize(64);
    }

    @Test
    void theListCanBeSearchedByNumberOrHashFilteredByCreatedDayAndSortedWhileTheFiguresStayWhole() {
        stored(1, 500, "2026-12-01T18:30:00Z"); // 02/12 in the zone of the site
        stored(2, 20, "2026-12-02T18:30:00Z"); // 03/12
        stored(3, 90, "2026-12-03T18:30:00Z"); // 04/12

        var byHash = service.overview(1, 10, new IntegritySealService.SealQuery("02020202", null, null, "seq", false));
        assertThat(byHash.seals()).extracting(IntegritySealService.SealView::seq).containsExactly(2L);
        assertThat(byHash.matchingSeals()).isEqualTo(1);
        assertThat(byHash.totalSeals()).isEqualTo(3);
        assertThat(byHash.totalRowsSealed()).isEqualTo(610);

        var byNumber = service.overview(1, 10, new IntegritySealService.SealQuery(" 3 ", null, null, "seq", false));
        assertThat(byNumber.seals()).extracting(IntegritySealService.SealView::seq).containsExactly(3L);

        // a short number is a seal number only: nearly every hash holds any one digit
        assertThat(service.overview(1, 10, new IntegritySealService.SealQuery("0", null, null, "seq", false)).seals()).isEmpty();

        var oneDay = java.time.LocalDate.of(2026, 12, 3);
        assertThat(service.overview(1, 10, new IntegritySealService.SealQuery(null, oneDay, oneDay, "seq", false)).seals())
                .extracting(IntegritySealService.SealView::seq).containsExactly(2L);

        var smallestFirst = service.overview(1, 2, new IntegritySealService.SealQuery(null, null, null, "rows", true));
        assertThat(smallestFirst.seals()).extracting(IntegritySealService.SealView::seq).containsExactly(2L, 3L);
        assertThat(smallestFirst.matchingSeals()).isEqualTo(3);
    }

    /** A seal put straight into the store: its hashes are the number repeated, so a search can name one. */
    private void stored(long seq, long rowCount, String createdAt) {
        byte[] bytes = new byte[32];
        Arrays.fill(bytes, (byte) seq);
        store.insert(new Seal(seq, 0, 0, rowCount, bytes, bytes, bytes, "key", "ML-DSA-65", bytes, java.time.Instant.parse(createdAt)));
    }

    @Test
    void whenDisabledNothingHappens() {
        var off = new IntegritySealService(store, keys, false, 10, 30);
        assertThat(off.sealPending()).isEqualTo(IntegritySealService.SealOutcome.DISABLED);
        assertThat(store.seals).isEmpty();
    }

    @Test
    void fieldBoundariesAndNullsCannotCollide() {
        assertThat(SealCodec.leaf(List.of("ab", "c"))).isNotEqualTo(SealCodec.leaf(List.of("a", "bc")));
        assertThat(SealCodec.leaf(Arrays.asList("a", null))).isNotEqualTo(SealCodec.leaf(List.of("a", "")));
        assertThat(SealCodec.merkleRoot(List.of(SealCodec.leaf(List.of("x"))))).hasSize(32);
        var three = List.of(SealCodec.leaf(List.of("1")), SealCodec.leaf(List.of("2")), SealCodec.leaf(List.of("3")));
        assertThat(SealCodec.merkleRoot(three)).isNotEqualTo(SealCodec.merkleRoot(List.of(three.get(0), three.get(1))));
    }
}
