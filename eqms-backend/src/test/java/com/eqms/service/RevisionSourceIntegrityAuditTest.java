package com.eqms.service;

import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.exception.RevisionLifecycleConflictException;
import com.eqms.util.SourceChecksum;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Real database: the refusal of a changed source file stays in the Audit Trail although the action it stopped is rolled back. */
@SpringBootTest
class RevisionSourceIntegrityAuditTest {

    @Autowired private RevisionSourceIntegrityAuditService listener; // present, so it has registered itself
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private JdbcTemplate jdbc;

    @Test
    void theRefusalIsRecordedWhileTheStoppedActionIsRolledBack() {
        UUID id = UUID.randomUUID();
        DocumentRevisionRecord revision = mock(DocumentRevisionRecord.class);
        when(revision.getId()).thenReturn(id);
        when(revision.getRevisionName()).thenReturn("Integrity test revision");
        when(revision.getRevisionNumber()).thenReturn("1.0.0");
        when(revision.getSourceFileChecksum()).thenReturn("0".repeat(64));
        listener.listen();

        assertThrows(RevisionLifecycleConflictException.class, () -> new TransactionTemplate(transactionManager)
                .executeWithoutResult(status -> SourceChecksum.require(revision, "altered".getBytes(StandardCharsets.UTF_8))));

        Map<String, Object> record = jdbc.queryForMap(
                "select a.action_type, c.field_name, c.old_value, c.new_value from audit_logs a join audit_log_changes c on c.audit_log_id = a.id where a.entity_id = ?", id);
        assertEquals(RevisionSourceIntegrityAuditService.ACTION, record.get("action_type"));
        assertEquals("sourceFileChecksum", record.get("field_name"));
        assertEquals("0".repeat(64), record.get("old_value"), "the recorded checksum");
        assertTrue(String.valueOf(record.get("new_value")).matches("[0-9a-f]{64}"), "the checksum of what is stored");
    }
}
