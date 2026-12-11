package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/**
 * V971 (owner 2026-12-10): the author and the people named in the flow open the review snapshot because of who they are on the revision, with no
 * permission of their own. A blank permission is how a relation-only rule is written (the engine asks for none); the relations stay.
 */
@SpringBootTest
@Transactional
class ReviewSnapshotNeedsNoPermissionMigrationV971Test {
    @Autowired JdbcTemplate jdbc;

    @Test
    void thePreviewRulesAskForNoPermission_andStillOnlyForTheAuthorOrAnyoneNamedInTheFlow() {
        assertThat(jdbc.queryForList("""
                select p.from_status || ' [' || p.required_permission_code || '] ' || p.relation_match_rule || ' '
                       || string_agg(d.code, ',' order by d.code)
                from workflow_action_policies p
                join workflow_action_policy_relations r on r.policy_id = p.id and r.active and not r.forbidden
                join authorization_relation_definitions d on d.id = r.relation_definition_id
                where p.object_type = 'REVISION' and p.action_code = 'PREVIEW_REVIEW_SNAPSHOT' and p.active
                group by p.id order by p.from_status
                """, String.class)).containsExactly(
                "PENDING_APPROVAL [] ANY AUTHOR,FLOW_PARTICIPANT",
                "PENDING_REVIEW [] ANY AUTHOR,FLOW_PARTICIPANT",
                "PENDING_TRAINING [] ANY AUTHOR,FLOW_PARTICIPANT",
                "READY_FOR_PUBLISHING [] ANY AUTHOR,FLOW_PARTICIPANT");
    }
}
