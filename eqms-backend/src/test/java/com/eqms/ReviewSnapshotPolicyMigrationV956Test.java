package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V956 turns the PREVIEW state rows into Revision policies with a FLOW_PARTICIPANT relation; V957 drops the emptied table. */
class ReviewSnapshotPolicyMigrationV956Test {

    private static String read(String prefix) throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith(prefix)).findFirst().orElseThrow());
        }
    }

    @Test
    void v956KeepsTheMeaning_authorOrAnyoneNamedInTheFlow_andStopsOnANonPlainRow() throws IOException {
        String sql = read("V956__");
        assertThat(sql).contains("'PREVIEW_REVIEW_SNAPSHOT'").contains("'FLOW_PARTICIPANT'").contains("'WORKFLOW_PARTICIPANT'");
        assertThat(sql).contains("actor_scope NOT IN ('AUTHOR', 'PARTICIPANT')").contains("RAISE EXCEPTION");
        assertThat(sql).contains("relation_match_rule").contains("'ANY'");
        assertThat(sql).contains("DELETE FROM lifecycle_state_policies WHERE object_type = 'DOCUMENT_REVISION' AND capability_code = 'PREVIEW'");
    }

    @Test
    void v957DropsTheTableOnlyWhenItIsEmpty() throws IOException {
        String sql = read("V957__");
        assertThat(sql).contains("IF EXISTS (SELECT 1 FROM lifecycle_state_policies)").contains("RAISE EXCEPTION");
        assertThat(sql).contains("DROP TABLE lifecycle_state_policies");
    }
}
