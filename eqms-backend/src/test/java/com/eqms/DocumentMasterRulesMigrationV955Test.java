package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V955 moves the Document Master rules to workflow_action_policies and removes the VIEW rows that no check reads. */
class DocumentMasterRulesMigrationV955Test {

    private static String read(String prefix) throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith(prefix)).findFirst().orElseThrow());
        }
    }

    @Test
    void theRuleTheEngineReadsUntilNowWinsAndANonPlainRuleStopsTheMigration() throws IOException {
        String sql = read("V955__");
        assertThat(sql).contains("RAISE EXCEPTION");
        assertThat(sql).contains("actor_scope <> 'ANY'").contains("status_code IS NULL");
        assertThat(sql).contains("UPDATE workflow_action_policies w").contains("SET required_permission_code = r.required_permission_code");
        assertThat(sql).contains("INSERT INTO workflow_action_policies");
        assertThat(sql).contains("IS NOT DISTINCT FROM r.document_type_id");
        assertThat(sql).contains("DELETE FROM lifecycle_state_policies WHERE object_type = 'DOCUMENT';");
    }

    @Test
    void onlyTheRevisionViewRowsAreRemoved_previewRowsStay() throws IOException {
        String sql = read("V955__");
        assertThat(sql).contains("object_type = 'DOCUMENT_REVISION' AND capability_code = 'VIEW'");
        assertThat(sql).doesNotContain("'PREVIEW'");
    }
}
