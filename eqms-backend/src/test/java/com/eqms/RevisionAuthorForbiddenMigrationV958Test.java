package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V958: the Author of a Revision is a forbidden relation on the global approval policies, nothing else. */
class RevisionAuthorForbiddenMigrationV958Test {

    private static String sql() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V958__")).findFirst().orElseThrow());
        }
    }

    @Test
    void forbidsTheAuthorOnApprovalOnly_notOnReview_andLeavesDocumentTypeRowsAlone() throws IOException {
        String sql = sql();
        assertThat(sql).contains("p.action_code IN ('COMPLETE_APPROVAL', 'REJECT_APPROVAL')");
        assertThat(sql).doesNotContain("COMPLETE_REVIEW").doesNotContain("REJECT_REVIEW\'").doesNotContain("CO_AUTHOR");
        assertThat(sql).contains("p.document_type_id IS NULL").contains("true\nFROM workflow_action_policies p");
        assertThat(sql).contains("NOT EXISTS");
    }
}
