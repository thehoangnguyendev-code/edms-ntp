package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V953: step 4 of the authorization plan (owner decisions D1, D2, D10, 2026-12-09). */
class SodStep4MigrationTest {

    private static String v953() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V953__")).findFirst().orElseThrow());
        }
    }

    @Test
    void theTwoDocumentBlockPairsAreDroppedByPairInEitherOrder() throws IOException {
        String sql = v953();
        assertThat(sql).contains("DELETE FROM sod_constraints");
        assertThat(sql).contains("'documents.revision.review'").contains("'documents.revision.submit_review'").contains("'documents.revision.approve'");
        assertThat(sql).contains("permission_code_a").contains("permission_code_b");
        assertThat(sql.split("DELETE FROM sod_constraints", -1)).hasSize(2);
    }

    @Test
    void theTrainingAssessmentPairBecomesWarn() throws IOException {
        String sql = v953();
        assertThat(sql).contains("UPDATE sod_constraints SET severity = 'WARN'");
        assertThat(sql).contains("'training.assessment.record'").contains("'training.assessment.approve'");
    }

    @Test
    void theRemainingSystemBlockRulesAreLocked() throws IOException {
        String sql = v953();
        assertThat(sql).contains("ALTER TABLE sod_constraints ADD COLUMN locked BOOLEAN NOT NULL DEFAULT FALSE");
        assertThat(sql).contains("UPDATE sod_constraints SET locked = TRUE WHERE system = TRUE AND severity = 'BLOCK' AND active = TRUE");
        assertThat(sql).doesNotContain("DROP ");
    }
}
