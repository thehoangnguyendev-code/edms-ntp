package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V954 repairs the two V946 rows that name reports.definition.approve_gmp, which V938 merged into reports.definition.approve. */
class SodSeedV954FixTest {

    private static String read(String prefix) throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            return Files.readString(files.filter(f -> f.getFileName().toString().startsWith(prefix)).findFirst().orElseThrow());
        }
    }

    @Test
    void v938RemovedTheOldPermission() throws IOException {
        assertThat(read("V938__")).contains("reports.definition.approve_gmp");
    }

    @Test
    void v954PointsTheTwoSeededRulesAtTheSurvivingPermission() throws IOException {
        String sql = read("V954__");
        assertThat(sql).contains("UPDATE sod_constraints");
        assertThat(sql).contains("permission_code_b = 'reports.definition.approve'");
        assertThat(sql).contains("permission_code_b = 'reports.definition.approve_gmp'");
        assertThat(sql).contains("permission_code_a IN ('security.permission_sets.update', 'security.access_profiles.assign')");
        assertThat(sql).doesNotContain("DELETE FROM").doesNotContain("DROP ");
    }
}
