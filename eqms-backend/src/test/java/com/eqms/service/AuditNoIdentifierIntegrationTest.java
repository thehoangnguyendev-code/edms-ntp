package com.eqms.service;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.audittrail.AuditTrailDetailResponse;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.report.AuditTrailReportMetadataProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/**
 * AUDIT-NUMBER-2026-12-14 (owner): a person reads an audit record by names and codes, never by an internal identifier, and cites one record by its audit number
 * (AUD.000123). The identifiers stay in the database. Stored audit rows are never rewritten.
 */
@SpringBootTest
@Transactional
class AuditNoIdentifierIntegrationTest {

    private static final String UUID_TEXT = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

    @Autowired private AuditTrailService audit;
    @Autowired private UserAccountRepository users;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private jakarta.persistence.EntityManager entities;
    @Autowired private AuditTrailReportMetadataProvider report;

    @MockitoBean private CurrentUserService currentUser;
    @MockitoBean private PermissionEvaluationService permissions;

    private UserAccount admin;

    @BeforeEach
    void signedIn() {
        admin = users.findByUsername("admin").orElseThrow();
        when(currentUser.requireCurrentUser()).thenReturn(admin);
        when(permissions.hasAnyPermission(any(), any(String[].class))).thenReturn(true);
    }

    private UUID written(String type, String name, UUID entityId, String action, String from, String to, String comment) {
        audit.logAs(admin, type, name, entityId, action, from, to, comment);
        entities.flush();
        return jdbc.queryForObject("select id from audit_logs where entity_id = ? and action_type = ?", UUID.class, entityId, action);
    }

    private AuditTrailDetailResponse read(UUID id) {
        return audit.getById(id);
    }

    private static String shownText(AuditTrailDetailResponse r) {
        return String.join(" ~ ", String.valueOf(r.entityName()), String.valueOf(r.entityLabel()), String.valueOf(r.objectCode()), String.valueOf(r.description()),
                String.valueOf(r.reason()), String.valueOf(r.fromStatus()), String.valueOf(r.toStatus()), String.valueOf(r.changes()),
                String.valueOf(r.metadata().get("objectCodeLabel")), String.valueOf(r.metadata().get("entityName")), String.valueOf(r.metadata().get("entityLabel")));
    }

    @Test
    void everyNewRecordGetsItsOwnAuditNumberAndIsFoundByIt() {
        UUID first = written("SETTINGS", "Numbering check one", UUID.randomUUID(), "UPDATE", null, null, "first");
        UUID second = written("SETTINGS", "Numbering check two", UUID.randomUUID(), "UPDATE", null, null, "second");

        String one = (String) read(first).metadata().get("auditNumber");
        String two = (String) read(second).metadata().get("auditNumber");

        assertThat(one).matches("AUD\\.\\d{6,}");
        assertThat(two).matches("AUD\\.\\d{6,}").isNotEqualTo(one);
        assertThat(Long.parseLong(two.substring(4))).isGreaterThan(Long.parseLong(one.substring(4)));
        var found = audit.list(two, "All", "All", null, "All", null, null, null, null, null, null, null, "timestamp", "desc", 1, 10);
        assertThat(found.data()).extracting(row -> row.id()).containsExactly(second.toString());
        assertThat(found.data().get(0).metadata().get("auditNumber")).isEqualTo(two);
    }

    @Test
    void anAuditNumberIsFoundWhateverDateRangeTheScreenHolds() {
        UUID id = written("SETTINGS", "Older than the filter", UUID.randomUUID(), "UPDATE", null, null, "x");
        String number = (String) read(id).metadata().get("auditNumber");

        var found = audit.list(number, "All", "All", null, "All", null, null, null, null, null, "01/01/2040 00:00:00", "31/01/2040 23:59:59", "timestamp", "desc", 1, 10);

        assertThat(found.data()).extracting(row -> row.id()).containsExactly(id.toString());
    }

    @Test
    void anAuditNumberCannotBeChangedOrRemoved() {
        UUID id = written("SETTINGS", "Numbering is fixed", UUID.randomUUID(), "UPDATE", null, null, "x");

        assertThatThrownBy(() -> jdbc.update("update audit_log_numbers set audit_no = audit_no + 1000000 where audit_log_id = ?", id))
                .hasMessageContaining("immutable");
    }

    @Test
    void aSessionIsNamedByWhoSignedInAndWhenInsteadOfItsIdentifier() {
        UUID session = UUID.randomUUID();
        AuditTrailDetailResponse r = read(written("SESSION", "Authentication Session", session, "LOGIN", null, null, "Login successful"));

        assertThat(r.objectCode()).startsWith("admin · ").matches("admin · \\d{2}/\\d{2}/\\d{4} \\d{2}:\\d{2}:\\d{2}");
        assertThat(r.metadata().get("objectCodeLabel")).isEqualTo(r.objectCode());
        assertThat(shownText(r)).doesNotContainPattern(UUID_TEXT);
    }

    @Test
    void aRecordKnownOnlyByAnIdentifierShowsNoneOfIt() {
        UUID entity = UUID.randomUUID();
        AuditTrailDetailResponse r = read(written("BACKUP_ALERT", entity.toString(), entity, "ALERT_ACKNOWLEDGED", null, null, "Acknowledged backup alert " + entity));

        assertThat(shownText(r)).doesNotContainPattern(UUID_TEXT);
        assertThat(r.entityLabel()).isNotBlank();
    }

    @Test
    void aStatusThatHoldsAPersonsIdentifierShowsTheName() {
        UUID id = written("TRAINING_ACTIVITY", "TRN-CHECK-0001", UUID.randomUUID(), "TRAINING_APPROVER_REASSIGNED",
                admin.getId().toString(), UUID.randomUUID().toString(), "handover");

        AuditTrailDetailResponse r = read(id);

        // the two identifiers were never statuses: the change is one row, the approver, and no status line stands beside it
        assertThat(r.fromStatus()).isNull();
        assertThat(r.toStatus()).isNull();
        assertThat(r.changes()).hasSize(1);
        assertThat(r.changes()).anySatisfy(change -> {
            assertThat(change.field()).isEqualTo("Approver");
            assertThat(change.oldValue()).isEqualTo(admin.getFullName());
        });
        assertThat(shownText(r)).doesNotContainPattern(UUID_TEXT);
    }

    @Test
    void aStoredFileIsNamedByItsFileName() {
        String path = "minio://bucket/templates/" + UUID.randomUUID() + "/v1/header/source.docx?versionId=" + UUID.randomUUID();
        AuditTrailDetailResponse r = read(written("STORAGE_OBJECT", path, UUID.randomUUID(), "DELETE_BLOCKED_BY_RETENTION", null, null, "kept"));

        assertThat(r.entityName()).isEqualTo("source.docx");
        assertThat(shownText(r)).doesNotContainPattern(UUID_TEXT);
    }

    /** Records written before 2026-11-17 hold whole pictures as text: longer than a person can read and than an Excel cell can hold (32,767 characters). */
    @Test
    void anOldValueHoldingAWholePictureIsShownByItsSizeAndFingerprint() {
        String picture = "data:image/png;base64," + "iVBORw0KGgo".repeat(6000);
        String setting = "{\"systemDisplayName\":\"EQMS\",\"systemLogo\":\"" + picture + "\"}";
        UUID entity = UUID.randomUUID();
        audit.logAs(admin, "SYSTEM_CONFIGURATION", "System Configuration", entity, "SYSTEM_CONFIGURATION_UPDATED", null, null, "Updated system configuration",
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("General Configuration", setting, setting.replace("EQMS", "QMS"))));
        entities.flush();
        UUID id = jdbc.queryForObject("select id from audit_logs where entity_id = ?", UUID.class, entity);

        AuditTrailDetailResponse r = read(id);

        assertThat(r.changes()).hasSize(1);
        assertThat(r.changes().get(0).oldValue()).contains("\"systemDisplayName\":\"EQMS\"")
                .contains("[image/png, " + picture.length() + " characters, sha256:").doesNotContain("iVBORw0KGgo");
        assertThat(r.changes().get(0).newValue()).contains("\"systemDisplayName\":\"QMS\"").doesNotContain("iVBORw0KGgo");
        assertThat(shownText(r)).hasSizeLessThan(32_767);
        // the stored row keeps the picture: only what a person reads is shortened
        assertThat(jdbc.queryForObject("select length(old_value) from audit_log_changes where audit_log_id = ?", Integer.class, id)).isGreaterThan(picture.length());
    }

    @Test
    void aSignedRecordSaysWhatTheSignatureMeansWhoSignedAndWhen() {
        com.eqms.entity.ElectronicSignature signature = new com.eqms.entity.ElectronicSignature();
        signature.setUser(admin);
        signature.setUsername(admin.getUsername());
        signature.setFullName("Signer As Signed");
        signature.setMeaning("APPROVED");
        signature.setReason("Typed by the signer");
        signature.setSignedAt(java.time.Instant.parse("2026-12-14T03:42:07Z"));
        signature.setTimezone("Asia/Ho_Chi_Minh");
        signature.setAuthenticationMethod("PASSWORD");
        signature.setSignatureId("ESIG-TEST-000001");
        signature.setVerificationId(UUID.randomUUID().toString());
        entities.persist(signature);
        UUID entity = UUID.randomUUID();
        audit.logAsWithUserReason(admin, "SETTINGS", "Signature check", entity, "APPROVE", null, null, "approved", "checked", List.of(), signature.getId());
        entities.flush();
        UUID id = jdbc.queryForObject("select id from audit_logs where entity_id = ?", UUID.class, entity);

        var metadata = read(id).metadata();

        String meaning = jdbc.queryForList("select display_name from electronic_signature_meanings where upper(code) = 'APPROVED'", String.class)
                .stream().findFirst().orElse("Approved");
        assertThat(metadata.get("signatureMeaning")).isEqualTo(meaning);
        assertThat(metadata.get("signatureSignerName")).isEqualTo("Signer As Signed");
        assertThat((String) metadata.get("signatureSignedAt")).startsWith("14/12/2026 10:42:07");
        assertThat(metadata.get("signatureCode")).isEqualTo("ESIG-TEST-000001");
        assertThat(metadata.get("signatureReason")).isEqualTo("Typed by the signer");
        assertThat(metadata.get("actorType")).isEqualTo("USER");
    }

    @Test
    void aRecordSaysWhetherAPersonOrTheSystemDidIt() {
        UUID bySystem = UUID.randomUUID();
        audit.logSystem("SETTINGS", "Automatic step", bySystem, "UPDATE", null, null, "scheduled");
        UUID byOutsider = UUID.randomUUID();
        audit.logExternal("someone@example.com", "SETTINGS", "Outside step", byOutsider, "VIEW", null, null, "opened");
        entities.flush();

        assertThat(read(jdbc.queryForObject("select id from audit_logs where entity_id = ?", UUID.class, bySystem)).metadata().get("actorType")).isEqualTo("SYSTEM");
        assertThat(read(jdbc.queryForObject("select id from audit_logs where entity_id = ?", UUID.class, byOutsider)).metadata().get("actorType")).isEqualTo("EXTERNAL");
    }

    @Test
    void theReportShowsTheAuditNumberAndNoIdentifierInItsTexts() {
        UUID entity = UUID.randomUUID();
        UUID id = written("DOCUMENT", "Report check " + entity, entity, "ACTIVATE", null, null,
                "Document activated (Revision " + UUID.randomUUID() + ") by A (" + UUID.randomUUID() + ")");

        for (String column : List.of("record", "description", "reason")) {
            String value = jdbc.queryForObject("select " + report.columns().get(column) + " from audit_logs al left join app_users u on u.id = al.acted_by_user_id where al.id = ?",
                    String.class, id);
            assertThat(String.valueOf(value)).as(column).doesNotContainPattern(UUID_TEXT);
        }
        String number = jdbc.queryForObject("select " + report.columns().get("auditNumber") + " from audit_logs al where al.id = ?", String.class, id);
        assertThat(number).isEqualTo(read(id).metadata().get("auditNumber"));
    }
}
