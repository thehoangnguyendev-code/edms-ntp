package com.eqms;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.report.ReportTemplateService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Only the owner of a report template changes it; ownership is handed over by someone holding the transfer permission, with a reason, and audited. */
@SpringBootTest
@Transactional
class ReportTemplateOwnerIntegrationTest {
    @Autowired private JdbcTemplate jdbc;
    @Autowired private UserAccountRepository users;
    @Autowired private ReportTemplateService templates;
    @Autowired private EntityManager entities;

    private UserAccount person(String... permissions) {
        UUID id = UUID.randomUUID(), profile = UUID.randomUUID(), set = UUID.randomUUID();
        String tag = id.toString().replace("-", "").substring(0, 10);
        jdbc.update("""
                insert into app_users select (jsonb_populate_record(null::app_users, to_jsonb(a) || jsonb_build_object(
                       'id', ?::text, 'username', ?::text, 'email', ?::text, 'employee_code', ?::text, 'full_name', ?::text))).*
                  from app_users a where a.username = 'admin'
                """, id.toString(), "o" + tag, "o" + tag + "@example.test", "E" + tag, "Owner test " + tag);
        jdbc.update("insert into roles(id, code, name, is_system, is_active, type) values (?,?,?,false,true,'CUSTOM')", profile, "AP_O" + tag, "Owner test profile " + tag);
        jdbc.update("insert into permission_sets(id, code, name) values (?,?,?)", set, "PS_O" + tag, "Owner test set " + tag);
        for (String code : permissions) jdbc.update("insert into permission_set_items(permission_set_id, permission_id) select ?, p.id from permissions p where p.code = ?", set, code);
        jdbc.update("insert into access_profile_permission_sets(access_profile_id, permission_set_id, assigned_at) values (?,?,now())", profile, set);
        jdbc.update("insert into user_access_profiles(user_id, access_profile_id, assigned_at) values (?,?,now())", id, profile);
        return users.findById(id).orElseThrow();
    }

    private String templateOf(UserAccount owner) {
        String code = "OWNER_TEST_" + UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        jdbc.update("""
                insert into report_definitions select (jsonb_populate_record(null::report_definitions, to_jsonb(d) || jsonb_build_object(
                       'code', ?::text, 'display_name', ?::text, 'deleted_at', null, 'owner_user_id', ?::text))).*
                  from report_definitions d limit 1
                """, code, "Owner test " + code, owner.getId().toString());
        return code;
    }

    private Object ownerOf(String code) {
        return jdbc.queryForObject("select owner_user_id from report_definitions where code=?", UUID.class, code);
    }

    @Test
    void anotherAuthorCannotSubmitUpgradeDiscardOrDelete() {
        UserAccount owner = person("reports.definition.manage", "reports.definition.view");
        UserAccount other = person("reports.definition.manage", "reports.definition.view", "reports.definition.upgrade", "reports.definition.discard_revision");
        String code = templateOf(owner);
        List<Runnable> attempts = List.of(
                () -> templates.submitForApproval(other, code, 1, "x"),
                () -> templates.upgrade(other, code, 1, "x"),
                () -> templates.discardRevision(other, code, 1, "x"),
                () -> templates.delete(other, code, 1, "x"));
        attempts.forEach(attempt -> assertThatThrownBy(attempt::run)
                .isInstanceOf(ResponseStatusException.class).hasMessageContaining("REPORT_NOT_OWNER"));
    }

    @Test
    void ownershipMovesOnlyWithThePermissionAReasonAndAnEligiblePerson() {
        UserAccount owner = person("reports.definition.manage", "reports.definition.view");
        UserAccount next = person("reports.definition.manage", "reports.definition.view");
        UserAccount reader = person("reports.definition.view");
        UserAccount admin = person("reports.definition.transfer_owner", "reports.definition.view");
        String code = templateOf(owner);

        @SuppressWarnings("unchecked")
        List<Map<String, Object>> found = (List<Map<String, Object>>) templates.eligibleOwners(admin, code, "owner test").get("data");
        assertThat(found).extracting(row -> row.get("id")).contains(next.getId()).doesNotContain(owner.getId(), reader.getId());

        assertThatThrownBy(() -> templates.transferOwner(next, code, next.getId(), "take it")).hasMessageContaining("REPORT_SCOPE_DENIED");
        assertThatThrownBy(() -> templates.transferOwner(admin, code, next.getId(), " ")).hasMessageContaining("REPORT_CHANGE_REASON_REQUIRED");
        assertThatThrownBy(() -> templates.transferOwner(admin, code, reader.getId(), "no permission")).hasMessageContaining("REPORT_OWNER_NOT_ELIGIBLE");
        assertThat(ownerOf(code)).isEqualTo(owner.getId());

        templates.transferOwner(admin, code, next.getId(), "the author left");
        assertThat(ownerOf(code)).isEqualTo(next.getId());
        entities.flush(); // the audit record is written by JPA; the check below reads the table directly
        assertThat(jdbc.queryForObject("select count(*) from audit_logs where entity_code=? and action='REPORT_TEMPLATE_OWNER_CHANGED'", Integer.class, code)).isEqualTo(1);
    }
}
