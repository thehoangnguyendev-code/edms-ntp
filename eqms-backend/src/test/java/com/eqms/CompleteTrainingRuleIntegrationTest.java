package com.eqms;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** V995: the rule "Complete Training" of a revision is the same on a database made from scratch and on DEV. */
@SpringBootTest
class CompleteTrainingRuleIntegrationTest {

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void theRuleAsksForNoPermissionAndLetsTheHoldersOfTheThreeTrainingRightsComplete() {
        assertThat(jdbc.queryForList("select coalesce(required_permission_code, '') from workflow_action_policies where module_key = 'DOCUMENT_CONTROL' and object_type = 'REVISION'"
                + " and action_code = 'COMPLETE_TRAINING' and from_status = 'PENDING_TRAINING'", String.class)).containsExactly("");
        List<String> allowed = jdbc.queryForList("select d.resolver_config ->> 'permissionCode' from workflow_action_policy_relations r join workflow_action_policies p on p.id = r.policy_id"
                + " join authorization_relation_definitions d on d.id = r.relation_definition_id where p.action_code = 'COMPLETE_TRAINING' and p.from_status = 'PENDING_TRAINING'"
                + " and p.module_key = 'DOCUMENT_CONTROL' and r.active", String.class);
        assertThat(allowed).containsExactlyInAnyOrder("documents.training.complete", "documents.training.manage", "training.material.manage");
        assertThat(jdbc.queryForList("select 1 from permissions where code in ('documents.training.complete', 'documents.training.manage', 'training.material.manage')", Integer.class)).hasSize(3);
    }

    @Test
    void savingTheDetailsOfADocumentHasNoDraftRuleOfItsOwnAnyMore() {
        assertThat(jdbc.queryForList("select 1 from workflow_action_policies where object_type = 'DOCUMENT' and action_code = 'UPDATE_METADATA'", Integer.class)).isEmpty();
    }
}
