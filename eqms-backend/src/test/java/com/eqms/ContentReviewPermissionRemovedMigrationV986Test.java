package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V986 (owner 2026-12-11): the review of training content stopped being a step on 2026-11-23, so its permission, permission set and separation rule are gone too. */
@SpringBootTest
@Transactional
class ContentReviewPermissionRemovedMigrationV986Test {
    @Autowired JdbcTemplate jdbc;

    @Test
    void nothingOffersTheRetiredReviewAnyMore() {
        assertThat(jdbc.queryForList("select code from permissions where code='training.content.review'", String.class)).isEmpty();
        assertThat(jdbc.queryForList("select code from permission_sets where code='TRAINING_CONTENT_REVIEW'", String.class)).isEmpty();
        assertThat(jdbc.queryForList("select name from sod_constraints where 'training.content.review' in (permission_code_a, permission_code_b)", String.class)).isEmpty();
        assertThat(jdbc.queryForList("select action_code from workflow_action_policies where required_permission_code='training.content.review'", String.class)).isEmpty();
    }

    @Test
    void theApprovalOfTheContentAndTheReviewerProfileRemain() {
        assertThat(jdbc.queryForList("select code from permissions where code='training.content.approve'", String.class)).hasSize(1);
        // the sample profile stays; the review of requirements went too (V987)
        assertThat(jdbc.queryForList("""
                select s.code from roles r
                join access_profile_permission_sets l on l.access_profile_id = r.id
                join permission_sets s on s.id = l.permission_set_id
                where r.code = 'TRN_CONTENT_REVIEWER'
                """, String.class)).contains("TRAINING_VIEW").doesNotContain("TRAINING_REQUIREMENT_REVIEW");
    }
}
