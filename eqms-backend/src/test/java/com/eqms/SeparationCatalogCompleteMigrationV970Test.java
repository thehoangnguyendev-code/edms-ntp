package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V970: every "not the same person" rule the engine enforces is listed on the Segregation of Duties screen, which is now the only place to change one. */
@SpringBootTest
@Transactional
class SeparationCatalogCompleteMigrationV970Test {
    @Autowired JdbcTemplate jdbc;

    @Test
    void everyForbiddenRelationOfAGlobalPolicyIsInTheCatalog() {
        List<String> missing = jdbc.queryForList("""
                select p.object_type || ' ' || p.action_code || ' !' || d.code
                from workflow_action_policy_relations r
                join workflow_action_policies p on p.id = r.policy_id and p.document_type_id is null
                join authorization_relation_definitions d on d.id = r.relation_definition_id
                where r.forbidden and r.active and not exists (select 1 from separation_rule_catalog c
                      where c.module_key = p.module_key and c.workflow_key = p.workflow_key and c.object_type = p.object_type
                        and c.action_code = p.action_code and c.from_status = p.from_status and c.relation_code = d.code)
                """, String.class);
        assertThat(missing).isEmpty();
    }

    @Test
    void theAuthorCannotApproveTheOwnRevision_andThatRuleIsLocked() {
        assertThat(jdbc.queryForList("select action_code || ' ' || locked from separation_rule_catalog where object_type = 'REVISION' order by action_code", String.class))
                .containsExactly("COMPLETE_APPROVAL true", "REJECT_APPROVAL false");
        assertThat(jdbc.queryForObject("select locked from separation_rule_catalog where object_type = 'TRAINING_ACTIVITY' and action_code = 'CONTENT_APPROVE_FIRST' and relation_code = 'CONTENT_CREATOR'", Boolean.class))
                .isTrue();
    }
}
