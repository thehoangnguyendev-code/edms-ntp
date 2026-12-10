package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V968 (owner 2026-12-10): only a Draft revision is cancelled, by its Author, a Co-Author or Document Control, each also holding documents.revision.cancel. */
@SpringBootTest
@Transactional
class DraftRevisionCancelMigrationV968Test {
    @Autowired JdbcTemplate jdbc;

    @Test
    void onlyTheDraftHasACancelRule_andItNamesAuthorCoAuthorOrDocumentControl() {
        assertThat(jdbc.queryForList("select from_status from workflow_action_policies where object_type = 'REVISION' and action_code = 'CANCEL' and active", String.class))
                .containsExactly("DRAFT");
        assertThat(jdbc.queryForList("""
                select d.code from workflow_action_policies p join workflow_action_policy_relations r on r.policy_id = p.id and r.active and not r.forbidden
                join authorization_relation_definitions d on d.id = r.relation_definition_id
                where p.object_type = 'REVISION' and p.action_code = 'CANCEL' and p.active order by d.code
                """, String.class)).containsExactly("AUTHOR", "CO_AUTHOR", "PERMISSION_DOCUMENTS_WORKSPACE_OPERATE");
        assertThat(jdbc.queryForObject("select required_permission_code || ' ' || relation_match_rule from workflow_action_policies where object_type = 'REVISION' and action_code = 'CANCEL' and active", String.class))
                .isEqualTo("documents.revision.cancel ANY");
    }

    @Test
    void theStandardDcoProfileCountsAsDocumentControl() {
        List<String> codes = jdbc.queryForList("""
                select p.code from roles r join access_profile_permission_sets a on a.access_profile_id = r.id
                join permission_set_items i on i.permission_set_id = a.permission_set_id join permissions p on p.id = i.permission_id
                where r.code = 'AP_DC_DCO'
                """, String.class);
        assertThat(codes).contains("documents.revision.cancel", "documents.workspace.operate");
    }
}
