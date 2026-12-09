package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V965: only the five group A rules lose the workspace relation, and only when it is their sole relation; Publish, copy cancel and the rest are untouched. */
class WorkspaceOperateGroupAMigrationV965Test {

    private static String sql() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V965__")).findFirst().orElseThrow());
        }
    }

    @Test
    void touchesOnlyTheGroupARules_andOnlyWhenTheRelationIsTheSoleOne() throws IOException {
        String sql = sql();
        assertThat(sql).contains("'CANCEL', 'GENERATE_REVIEW_SNAPSHOT', 'REGENERATE_SNAPSHOT'").contains("p.object_type = 'CONTROLLED_COPY_BATCH' AND p.action_code = 'CANCEL_REQUEST'");
        assertThat(sql).contains("p.document_type_id IS NULL").contains("NOT EXISTS").contains("NOT r.forbidden");
        assertThat(sql).doesNotContain("'PUBLISH'").doesNotContain("'RECALL").doesNotContain("'EXPIRE");
    }
}
