package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Two pairs of permissions still shared a display name after V947: audit.view / audittrail.module.view and training.settings.view /
 * training.admin.properties.view. V948 gives audit.view and training.settings.view their own names (codes do not change). Read as text.
 */
class RenameDuplicatePermissionNamesV948Test {
    private static final Path MIGRATIONS = Paths.get("src/main/resources/db/migration");

    private static String v948() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            Path file = files.filter(p -> p.getFileName().toString().startsWith("V948__")).findFirst().orElseThrow();
            return Files.readString(file);
        }
    }

    @Test
    void auditViewIsRenamedAwayFromTheModulePermission() throws IOException {
        String sql = v948();
        assertThat(sql).contains("name = 'View Audit Trail Records'").contains("WHERE code = 'audit.view'");
    }

    @Test
    void trainingSettingsViewIsRenamedAwayFromTheAdministrationScreenPermission() throws IOException {
        String sql = v948();
        assertThat(sql).contains("name = 'View Training Management Settings'").contains("WHERE code = 'training.settings.view'");
    }

    @Test
    void onlyNamesChange_neverCodes() throws IOException {
        assertThat(v948()).doesNotContain("SET code").doesNotContain("DELETE");
    }
}
