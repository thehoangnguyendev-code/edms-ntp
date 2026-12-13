package com.eqms.service.integrity;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

/** Storage behind the integrity seals. An interface so the seal logic can be tested without a database. */
interface IntegritySealStore {

    /** A stored seal. {@code createdAt} is the database time at which it was written. */
    record Seal(long seq, long periodStartUs, long periodEndUs, long rowCount, byte[] merkleRoot, byte[] previousHash,
                byte[] sealHash, String keyId, String algorithm, byte[] signature, Instant createdAt) {
    }

    /** Every seal, oldest first. There is one a day, so this stays small for the whole retention period. */
    List<Seal> all();

    Optional<Seal> latest();

    /** The end of the next period in microseconds since the epoch: database time minus the safety lag. */
    long periodEndMicros(int lagMinutes);

    /** Leaf hashes of the audit rows with {@code startUs <= created_at < endUs}, in the fixed order of the seal. */
    void streamLeaves(long startUs, long endUs, Consumer<byte[]> leaf);

    void insert(Seal seal);

    Optional<byte[]> publicKey(String keyId);

    /** Records a public key (once); the private part never enters the database. */
    void saveKey(String keyId, String algorithm, byte[] publicKey);
}
