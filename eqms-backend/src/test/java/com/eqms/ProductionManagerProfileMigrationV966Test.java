package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

/** V966 on the migrated schema: the 20th standard profile and the trainer permission that no profile had. */
@SpringBootTest
@Transactional
class ProductionManagerProfileMigrationV966Test {
    @Autowired JdbcTemplate jdbc;

    private List<String> codesOfProfile(String profileCode) {
        return jdbc.queryForList("""
                select distinct p.code from roles r join access_profile_permission_sets a on a.access_profile_id = r.id
                join permission_set_items i on i.permission_set_id = a.permission_set_id join permissions p on p.id = i.permission_id
                where r.code = ? order by p.code
                """, String.class, profileCode);
    }

    @Test
    void theProductionManagerReviewsApprovesAndSeesAllOfDocumentControl_butIsNotAnAdministrator() {
        List<String> codes = codesOfProfile("AP_PRODUCTION_MANAGER");
        assertThat(codes).contains("documents.revision.review", "documents.revision.approve", "documents.document.view_all");
        assertThat(codes).noneMatch(c -> c.startsWith("security.") || c.startsWith("settings."));
        assertThat(codes).doesNotContain("documents.revision.publish", "training.scope.view_all");
    }

    @Test
    void trainerQualifiedBelongsToTheTrainerProfile_andEveryPermissionIsNowInSomeProfile() {
        assertThat(codesOfProfile("AP_TR_TRAINER")).contains("training.trainer.qualified");
        List<String> inNoProfile = jdbc.queryForList("""
                select p.code from permissions p where not exists (select 1 from permission_set_items i
                  join access_profile_permission_sets a on a.permission_set_id = i.permission_set_id where i.permission_id = p.id)
                """, String.class);
        assertThat(inNoProfile).isEmpty();
    }
}
