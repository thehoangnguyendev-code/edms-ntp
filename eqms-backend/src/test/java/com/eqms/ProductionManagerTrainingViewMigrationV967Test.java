package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V967 and V969: the Production Manager reads Training of the whole plant (owner 2026-12-10), read only. */
@SpringBootTest
@Transactional
class ProductionManagerTrainingViewMigrationV967Test {
    @Autowired JdbcTemplate jdbc;

    @Test
    void theProductionManagerReadsTrainingOfTheWholePlant_withoutActing() {
        List<String> training = jdbc.queryForList("""
                select distinct p.code from roles r join access_profile_permission_sets a on a.access_profile_id = r.id
                join permission_set_items i on i.permission_set_id = a.permission_set_id join permissions p on p.id = i.permission_id
                where r.code = 'AP_PRODUCTION_MANAGER' and p.code like 'training.%' order by p.code
                """, String.class);
        assertThat(training).containsExactly("training.activity.view", "training.compliance.view", "training.job_assignment.view",
                "training.matrix.view", "training.record.view", "training.requirement.view", "training.scope.view_all");
    }
}
