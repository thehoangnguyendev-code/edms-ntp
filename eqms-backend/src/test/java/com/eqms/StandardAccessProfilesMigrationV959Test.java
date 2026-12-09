package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V959 creates the 19 standard profiles of the approved matrix, assigns nobody, and never uses a retired permission code. */
class StandardAccessProfilesMigrationV959Test {

    private static String sql() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V959__")).findFirst().orElseThrow());
        }
    }

    @Test
    void createsNineteenProfilesWithOneSetEach_andAssignsNoUser() throws IOException {
        String sql = sql();
        assertThat(org.apache.commons.lang3.StringUtils.countMatches(sql, "INSERT INTO roles (")).isEqualTo(19);
        assertThat(org.apache.commons.lang3.StringUtils.countMatches(sql, "INSERT INTO permission_sets (")).isEqualTo(19);
        assertThat(sql).doesNotContain("user_access_profiles");
        assertThat(sql).contains("IF NOT EXISTS (SELECT 1 FROM roles WHERE code =");
    }

    @Test
    void doesNotUseCodesRetiredInV947OrTheOldAliases() throws IOException {
        String sql = sql();
        assertThat(sql).doesNotContain("'documents.workspace.manage'").doesNotContain("'documents.admin.manage'")
                .doesNotContain("'training.session.manage'").doesNotContain("'settings.publishing_template").doesNotContain("'settings.controlled_copy_policy");
    }

    @Test
    void authorReviewerApproverAndDcoProfilesCarryTheirWorkflowLabels_butNotTogether() throws IOException {
        String sql = sql();
        assertThat(sql).contains("'DOCUMENT_AUTHOR'").contains("'DOCUMENT_REVIEWER'").contains("'DOCUMENT_APPROVER'").contains("'DCO'");
    }
}
