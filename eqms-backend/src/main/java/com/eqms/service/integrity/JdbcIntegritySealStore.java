package com.eqms.service.integrity;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Consumer;

@Repository
class JdbcIntegritySealStore implements IntegritySealStore {

    /**
     * The fields of an audit row that carry its meaning, in a fixed order. The microsecond epoch values come from the database,
     * so no time-zone or double conversion can change a byte between the day of the seal and the day of the check.
     */
    private static final String ROW_SQL = """
            select a.id::text, a.entity_type, a.entity_id::text,
                   (extract(epoch from a.event_time) * 1000000)::bigint::text,
                   (extract(epoch from a.created_at) * 1000000)::bigint::text,
                   a.username, a.action, a.action_type, a.old_value, a.new_value, a.reason, a.user_reason,
                   a.signature_id::text, a.electronic_signature_applied::text, a.entity_code, a.from_status, a.to_status,
                   a.comment, a.ip_address,
                   (select string_agg(c.field_name || '=' || coalesce(c.old_value, '') || '>' || coalesce(c.new_value, ''),
                                      chr(10) order by c.change_order, c.id)
                      from audit_log_changes c where c.audit_log_id = a.id)
              from audit_logs a
             where a.created_at >= timestamptz 'epoch' + (? * interval '1 microsecond')
               and a.created_at <  timestamptz 'epoch' + (? * interval '1 microsecond')
             order by a.created_at, a.id
            """;
    private static final int FIELD_COUNT = 20;

    private final JdbcTemplate jdbc;
    /** Own template: a fetch size set on the shared one would change every other query of the application. */
    private final JdbcTemplate streamingJdbc;

    JdbcIntegritySealStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
        this.streamingJdbc = new JdbcTemplate(jdbc.getDataSource());
        this.streamingJdbc.setFetchSize(2000);
    }

    @Override
    public List<Seal> all() {
        return jdbc.query("select * from integrity_seals order by seq", (rs, i) -> map(rs));
    }

    @Override
    public Optional<Seal> latest() {
        return jdbc.query("select * from integrity_seals order by seq desc limit 1", (rs, i) -> map(rs)).stream().findFirst();
    }

    @Override
    public long periodEndMicros(int lagMinutes) {
        Long value = jdbc.queryForObject(
                "select (extract(epoch from now() - make_interval(mins => ?)) * 1000000)::bigint", Long.class, lagMinutes);
        return value == null ? 0 : value;
    }

    /** Read-only transaction: the PostgreSQL driver only streams in batches (fetch size) inside one. */
    @Override
    @Transactional(readOnly = true)
    public void streamLeaves(long startUs, long endUs, Consumer<byte[]> leaf) {
        streamingJdbc.query(ROW_SQL, rs -> {
            List<String> fields = new ArrayList<>(FIELD_COUNT);
            for (int column = 1; column <= FIELD_COUNT; column++) {
                fields.add(rs.getString(column));
            }
            leaf.accept(SealCodec.leaf(fields));
        }, startUs, endUs);
    }

    @Override
    public void insert(Seal seal) {
        jdbc.update("""
                insert into integrity_seals (seq, period_start_us, period_end_us, row_count, merkle_root, previous_hash,
                                             seal_hash, key_id, algorithm, signature)
                values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, seal.seq(), seal.periodStartUs(), seal.periodEndUs(), seal.rowCount(), seal.merkleRoot(),
                seal.previousHash(), seal.sealHash(), seal.keyId(), seal.algorithm(), seal.signature());
    }

    @Override
    public Optional<byte[]> publicKey(String keyId) {
        return jdbc.query("select public_key from integrity_seal_keys where key_id = ?", (rs, i) -> rs.getBytes(1), keyId)
                .stream().findFirst();
    }

    @Override
    public void saveKey(String keyId, String algorithm, byte[] publicKey) {
        jdbc.update("insert into integrity_seal_keys (key_id, algorithm, public_key) values (?, ?, ?) on conflict (key_id) do nothing",
                keyId, algorithm, publicKey);
    }

    private static Seal map(ResultSet rs) throws SQLException {
        return new Seal(rs.getLong("seq"), rs.getLong("period_start_us"), rs.getLong("period_end_us"), rs.getLong("row_count"),
                rs.getBytes("merkle_root"), rs.getBytes("previous_hash"), rs.getBytes("seal_hash"), rs.getString("key_id"),
                rs.getString("algorithm"), rs.getBytes("signature"), rs.getTimestamp("created_at").toInstant());
    }
}
