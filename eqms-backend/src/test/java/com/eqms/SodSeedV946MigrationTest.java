package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V946 seeds the owner decision D8 (2026-12-09): whoever edits Permission Sets or assigns Access Profiles must not also approve GMP records.
 * The rows are seeded INACTIVE until QA confirms the list of approval permissions. Read as text, never run against a database.
 */
class SodSeedV946MigrationTest {
    private static final Path MIGRATIONS = Paths.get("src/main/resources/db/migration");
    private static final Pattern ROW = Pattern.compile("'([a-z_]+(?:\\.[a-z_]+)+)',\\s*'([a-z_]+(?:\\.[a-z_]+)+)',\\s*'(WARN|BLOCK)'");
    private static final Pattern CODE = Pattern.compile("'([a-z_]+(?:\\.[a-z_]+){2,})'");
    private static final Set<String> ADMIN_SIDE = Set.of("security.permission_sets.update", "security.access_profiles.assign");
    private static final Set<String> GMP_APPROVE = Set.of(
            "documents.revision.approve", "training.matrix.approve", "training.content.approve", "reports.definition.approve_gmp");

    private static String v946() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            Path file = files.filter(p -> p.getFileName().toString().startsWith("V946__")).findFirst().orElseThrow();
            return Files.readString(file);
        }
    }

    private static Set<String> permissionCodesSeededElsewhere() throws IOException {
        Set<String> codes = new HashSet<>();
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            for (Path file : files.filter(p -> !p.getFileName().toString().startsWith("V946__")).toList()) {
                Matcher m = CODE.matcher(Files.readString(file));
                while (m.find()) codes.add(m.group(1));
            }
        }
        return codes;
    }

    private record Pair(String a, String b, String severity) {}

    private static List<Pair> pairs(String sql) {
        Matcher m = ROW.matcher(sql);
        List<Pair> rows = new java.util.ArrayList<>();
        while (m.find()) rows.add(new Pair(m.group(1), m.group(2), m.group(3)));
        return rows;
    }

    @Test
    void everyAdminSidePermissionIsPairedWithEveryGmpApprovalPermission() throws IOException {
        List<Pair> rows = pairs(v946());
        assertThat(rows).hasSize(ADMIN_SIDE.size() * GMP_APPROVE.size());
        for (String admin : ADMIN_SIDE) {
            for (String approve : GMP_APPROVE) {
                assertThat(rows).contains(new Pair(admin, approve, "WARN"));
            }
        }
    }

    @Test
    void everyPermissionExistsInTheCatalogue() throws IOException {
        Set<String> known = permissionCodesSeededElsewhere();
        for (Pair row : pairs(v946())) {
            assertThat(known).contains(row.a(), row.b());
            assertThat(row.a()).isNotEqualTo(row.b());
        }
    }

    @Test
    void rowsAreSeededInactiveAndNotAsSystemRulesThatQaCannotSwitchOn() throws IOException {
        String sql = v946();
        assertThat(sql).contains("false, true");
        assertThat(sql).doesNotContain("true, true");
        assertThat(sql).contains("WHERE NOT EXISTS");
    }
}
