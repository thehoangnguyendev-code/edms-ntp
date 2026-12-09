package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V963: only the Publish rule loses the workspace relation; the Permission Set / profile-assignment rules become active warnings, never blocks. */
class PublishAndPermissionSetSodMigrationV963Test {

    private static String sql() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V963__")).findFirst().orElseThrow());
        }
    }

    @Test
    void dropsTheRelationOnPublishOnly() throws IOException {
        String sql = sql();
        assertThat(sql).contains("p.action_code = 'PUBLISH'").contains("p.document_type_id IS NULL").contains("PERMISSION_DOCUMENTS_WORKSPACE_OPERATE");
        assertThat(sql).doesNotContain("'CANCEL'").doesNotContain("SNAPSHOT");
    }

    @Test
    void switchesOnWarningsOnly_neverBlock() throws IOException {
        String sql = sql();
        assertThat(sql).contains("severity = 'WARN'").contains("active = true").doesNotContain("'BLOCK'");
    }
}
