package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V972 (owner 2026-12-10): seeing a record is enough to preview its file, so the permissions that only opened a file are gone. */
@SpringBootTest
@Transactional
class FileViewPermissionsRemovedMigrationV972Test {
    private static final String CODES = "('documents.revision.preview','documents.document.preview_published','documents.controlled_copy.view_file',"
            + "'documents.controlled_copy.view_evidence','documents.uncontrolled_copy.view_file','documents.uncontrolled_copy.preview_file')";

    @Autowired JdbcTemplate jdbc;

    @Test
    void thePermissionsNoLongerExist_andNothingStillAsksForThem() {
        assertThat(jdbc.queryForList("select code from permissions where code in " + CODES, String.class)).isEmpty();
        assertThat(jdbc.queryForList("select action_code from workflow_action_policies where required_permission_code in " + CODES, String.class)).isEmpty();
        assertThat(jdbc.queryForObject("select count(*) from report_definitions where access_policy ->> 'permission' in " + CODES, Integer.class)).isZero();
    }

    @Test
    void theControlledCopyPreviewRulesKeepTheirRelations() {
        assertThat(jdbc.queryForList("""
                select p.from_status || ' [' || p.required_permission_code || '] ' || string_agg(d.code, ',' order by d.code)
                from workflow_action_policies p
                join workflow_action_policy_relations r on r.policy_id = p.id and r.active and not r.forbidden
                join authorization_relation_definitions d on d.id = r.relation_definition_id
                where p.object_type = 'CONTROLLED_COPY' and p.action_code = 'PREVIEW_FILE' and p.active
                group by p.id order by p.from_status
                """, String.class)).isEqualTo(List.of(
                "DISTRIBUTED [] OWNER,PERMISSION_DOCUMENTS_WORKSPACE_OPERATE,RECIPIENT",
                "READY_FOR_DISTRIBUTION [] OWNER,PERMISSION_DOCUMENTS_WORKSPACE_OPERATE,RECIPIENT"));
    }
}
