package com.eqms;

import com.eqms.entity.ElectronicSignature;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditNotificationEvents;
import com.eqms.service.SecurityChangeSignatureService;
import com.eqms.service.report.ReportTemplateRevisionService;
import com.eqms.service.report.ReportTemplateService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

/** Cancel ends a draft, Obsolete ends an effective template, each with its own permission; what has ended is only read; what waits for approval is not changed. */
@SpringBootTest
@Transactional
class ReportTemplateEndOfLifeIntegrationTest {
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private ReportTemplateService templates;
    @Autowired private ReportTemplateRevisionService revisions;
    @Autowired private EntityManager entities;
    @MockitoBean private SecurityChangeSignatureService signatures;

    @BeforeEach
    void signing() {
        ElectronicSignature signature = new ElectronicSignature();
        signature.setSignatureId("SIG-END-OF-LIFE");
        when(signatures.record(any(), any(), any(), any(), any(), any(), any(), any(), any())).thenReturn(signature);
    }

    private UserAccount person(String... permissions) {
        UUID id = UUID.randomUUID(), profile = UUID.randomUUID(), set = UUID.randomUUID();
        String tag = id.toString().replace("-", "").substring(0, 10);
        jdbc.update("""
                insert into app_users select (jsonb_populate_record(null::app_users, to_jsonb(a) || jsonb_build_object(
                       'id', ?::text, 'username', ?::text, 'email', ?::text, 'employee_code', ?::text, 'full_name', ?::text))).*
                  from app_users a where a.username = 'admin'
                """, id.toString(), "e" + tag, "e" + tag + "@example.test", "E" + tag, "End test " + tag);
        jdbc.update("insert into roles(id, code, name, is_system, is_active, type) values (?,?,?,false,true,'CUSTOM')", profile, "AP_E" + tag, "End test profile " + tag);
        jdbc.update("insert into permission_sets(id, code, name) values (?,?,?)", set, "PS_E" + tag, "End test set " + tag);
        for (String code : permissions) jdbc.update("insert into permission_set_items(permission_set_id, permission_id) select ?, p.id from permissions p where p.code = ?", set, code);
        jdbc.update("insert into access_profile_permission_sets(access_profile_id, permission_set_id, assigned_at) values (?,?,now())", profile, set);
        jdbc.update("insert into user_access_profiles(user_id, access_profile_id, assigned_at) values (?,?,now())", id, profile);
        return users.findById(id).orElseThrow();
    }

    /** A template whose first revision has the given status (DRAFT, PENDING_APPROVAL or EFFECTIVE). */
    private String template(UserAccount owner, String revisionStatus) {
        String code = "END_TEST_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        String approval = "EFFECTIVE".equals(revisionStatus) ? "APPROVED" : revisionStatus;
        jdbc.update("""
                insert into report_definitions select (jsonb_populate_record(null::report_definitions, to_jsonb(d) || jsonb_build_object(
                       'code', ?::text, 'display_name', ?::text, 'deleted_at', null, 'owner_user_id', ?::text, 'active', true,
                       'gmp_use', false, 'approval_status', ?::text, 'definition_version', 1))).*
                  from report_definitions d where d.source_code is not null limit 1
                """, code, "End test " + code, owner.getId().toString(), approval);
        jdbc.update("insert into report_template_revisions(definition_code,revision,status,change_reason,created_by_user_id,last_changed_by_user_id) values(?,1,?,?,?,?)",
                code, revisionStatus, "test", owner.getId(), owner.getId());
        return code;
    }

    private String value(String sql, String code) {
        return jdbc.queryForObject(sql, String.class, code);
    }

    private int audited(String code, String action) {
        entities.flush(); // the audit record is written by JPA; the check reads the table directly
        return jdbc.queryForObject("select count(*) from audit_logs where entity_code=? and action=?", Integer.class, code, action);
    }

    @Test
    void aDraftIsCancelledByItsOwnerWithThePermissionAndThenOnlyRead() {
        UserAccount owner = person("reports.definition.cancel", "reports.definition.manage", "reports.definition.view", "reports.definition.set_enabled", "reports.definition.transfer_owner");
        UserAccount author = person("reports.definition.manage", "reports.definition.view");
        UserAccount other = person("reports.definition.cancel", "reports.definition.view");
        String code = template(owner, "DRAFT");

        assertThat(templates.capabilities(owner, code).actions().get("cancel").allowed()).isTrue();
        assertThat(templates.capabilities(owner, code).actions().get("obsolete").allowed()).isFalse();
        assertThat(templates.capabilities(author, code).actions().get("cancel").allowed()).isFalse();
        assertThatThrownBy(() -> templates.cancel(author, code, 1, "no permission", "t")).hasMessageContaining("REPORT_SCOPE_DENIED");
        assertThatThrownBy(() -> templates.cancel(other, code, 1, "not mine", "t")).hasMessageContaining("REPORT_NOT_OWNER");
        assertThatThrownBy(() -> templates.cancel(owner, code, 1, " ", "t")).hasMessageContaining("REPORT_CHANGE_REASON_REQUIRED");
        assertThatThrownBy(() -> templates.cancel(owner, code, 7, "old page", "t")).hasMessageContaining("REPORT_TEMPLATE_VERSION_CHANGED");

        var result = templates.cancel(owner, code, 1, "no longer needed", "t");

        assertThat(result.get("lifecycleStatus")).isEqualTo("CANCELLED");
        assertThat(value("select retired_status from report_definitions where code=?", code)).isEqualTo("CANCELLED");
        assertThat(value("select active::text from report_definitions where code=?", code)).isEqualTo("false");
        assertThat(value("select status from report_template_revisions where definition_code=?", code)).isEqualTo("DISCARDED");
        assertThat(audited(code, "REPORT_TEMPLATE_CANCELLED")).isEqualTo(1);

        List<Runnable> attempts = List.of(
                () -> templates.setEnabled(owner, code, true, "again"),
                () -> templates.submitForApproval(owner, code, 2, "x"),
                () -> templates.delete(owner, code, 2, "x"),
                () -> templates.transferOwner(owner, code, author.getId(), "x"),
                () -> templates.cancel(owner, code, 2, "twice", "t"));
        attempts.forEach(attempt -> assertThatThrownBy(attempt::run).hasMessageContaining("REPORT_TEMPLATE_RETIRED"));
        templates.capabilities(owner, code).actions().forEach((action, decision) -> {
            if (!action.startsWith("view")) assertThat(decision.allowed()).as(action).isFalse();
        });
    }

    @Test
    void anEffectiveTemplateIsMadeObsoleteWithItsOwnPermissionOnceNoRevisionIsOpen() {
        UserAccount owner = person("reports.definition.cancel", "reports.definition.manage", "reports.definition.view");
        UserAccount approver = person("reports.definition.obsolete", "reports.definition.view");
        String code = template(owner, "EFFECTIVE");

        assertThatThrownBy(() -> templates.cancel(owner, code, 1, "x", "t")).hasMessageContaining("REPORT_ALREADY_EFFECTIVE");
        assertThatThrownBy(() -> templates.obsolete(owner, code, 1, "no permission", "t")).hasMessageContaining("REPORT_SCOPE_DENIED");

        jdbc.update("insert into report_template_revisions(definition_code,revision,status,change_reason,created_by_user_id,last_changed_by_user_id) values(?,2,'DRAFT','next',?,?)",
                code, owner.getId(), owner.getId());
        assertThat(templates.capabilities(approver, code).actions().get("obsolete").allowed()).isFalse();
        assertThatThrownBy(() -> templates.obsolete(approver, code, 1, "x", "t")).hasMessageContaining("REPORT_REVISION_ALREADY_OPEN");
        jdbc.update("delete from report_template_revisions where definition_code=? and revision=2", code);

        assertThat(templates.capabilities(approver, code).actions().get("obsolete").allowed()).isTrue();
        var result = templates.obsolete(approver, code, 1, "replaced by another report", "t");

        assertThat(result.get("lifecycleStatus")).isEqualTo("OBSOLETE");
        assertThat(value("select status from report_template_revisions where definition_code=?", code)).isEqualTo("OBSOLETE");
        assertThat(audited(code, "REPORT_TEMPLATE_OBSOLETED")).isEqualTo(1);
        @SuppressWarnings("unchecked")
        List<Map<String, String>> records = (List<Map<String, String>>) revisions.detail(approver, code, 1, Map.of()).get("signatureRecords");
        assertThat(records).filteredOn(record -> record.get("actionBy").equals("Obsoleted By")).extracting(record -> record.get("actionByName"))
                .containsExactly(approver.getFullName());
    }

    @Test
    void whatWaitsForApprovalIsNeitherEditedNorCancelled() {
        UserAccount owner = person("reports.definition.cancel", "reports.definition.manage", "reports.definition.view");
        String code = template(owner, "PENDING_APPROVAL");

        var edit = templates.capabilities(owner, code).actions().get("edit");
        assertThat(edit.allowed()).isFalse();
        assertThat(edit.reasonCode()).isEqualTo("REPORT_PENDING_APPROVAL");
        assertThatThrownBy(() -> templates.cancel(owner, code, 1, "x", "t")).hasMessageContaining("REPORT_PENDING_APPROVAL");
    }

    @Test
    void theEndOfATemplateIsToldToItsOwner() {
        UserAccount owner = person("reports.definition.cancel", "reports.definition.view");
        String code = template(owner, "DRAFT");
        templates.cancel(owner, code, 1, "told", "t");
        entities.flush();
        UUID entity = UUID.nameUUIDFromBytes(code.getBytes(StandardCharsets.UTF_8));

        for (String action : List.of("REPORT_TEMPLATE_CANCELLED", "REPORT_TEMPLATE_OBSOLETED")) {
            var events = AuditNotificationEvents.forAction("REPORT_DEFINITION", action);
            assertThat(events).hasSize(1);
            var sql = events.getFirst().contextSql();
            assertThat(jdbc.queryForList(sql, UUID.class, entity, entity)).containsExactly(owner.getId());
            assertThat(jdbc.queryForObject("select count(*) from notification_policies where event_code=? and enabled_channels='IN_APP,EMAIL'", Integer.class,
                    events.getFirst().code())).isEqualTo(1);
        }
    }
}
