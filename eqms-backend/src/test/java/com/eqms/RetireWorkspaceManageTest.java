package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V952 retires documents.workspace.manage; no source file may still name it. */
class RetireWorkspaceManageTest {

    private static final String OLD = "documents.workspace.manage";

    private static String v952() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith("V952__")).findFirst().orElseThrow());
        }
    }

    @Test
    void theMigrationRemovesOnlyThatPermissionItsSetItemsAndItsUnusedRelationDefinitions() throws IOException {
        String sql = v952();
        assertThat(sql).contains("DELETE FROM permission_set_items");
        assertThat(sql).contains("DELETE FROM permissions WHERE code = 'documents.workspace.manage'");
        assertThat(sql).contains("DELETE FROM authorization_relation_definitions");
        assertThat(sql).contains("code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'");
        assertThat(sql).contains("NOT EXISTS");
        assertThat(sql).doesNotContain("DROP ");
        assertThat(sql.split("DELETE FROM permissions", -1)).hasSize(2);
    }

    @Test
    void noJavaSourceNamesTheRetiredPermission() throws IOException {
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            List<String> hits = files.filter(f -> f.toString().endsWith(".java"))
                    .filter(f -> read(f).contains(OLD)).map(Path::toString).collect(Collectors.toList());
            assertThat(hits).isEmpty();
        }
    }

    @Test
    void theFrontendCatalogueNoLongerListsIt() throws IOException {
        assertThat(Files.readString(Path.of("../eqms/src/config/permissions.ts"))).doesNotContain(OLD);
    }

    private static String read(Path p) {
        try { return Files.readString(p); } catch (IOException e) { throw new IllegalStateException(e); }
    }
}
