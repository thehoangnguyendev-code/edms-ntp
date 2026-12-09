package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V947 removes six permissions that no server or screen check reads (owner decision D6, 2026-12-09; evidence in
 * docs/validation/evidence/authz_step1_2026_12_09/permission_usage.md). Read as text, never run against a database. The danger it guards against is
 * deleting a permission that is still used, so the list is pinned exactly and the screen catalogue must not offer the codes any more.
 */
class RemoveUnusedPermissionsV947Test {
    private static final Path MIGRATIONS = Paths.get("src/main/resources/db/migration");
    private static final Path CATALOGUE = Paths.get("../eqms/src/config/permissions.ts");
    private static final Pattern CODE = Pattern.compile("'([a-z_]+(?:\\.[a-z_]+){2,})'");
    private static final Set<String> REMOVED = Set.of(
            "settings.publishing_template.view",
            "settings.publishing_template.manage",
            "settings.controlled_copy_policy.view",
            "settings.controlled_copy_policy.manage",
            "documents.admin.manage",
            "training.session.manage");

    private static String v947() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            Path file = files.filter(p -> p.getFileName().toString().startsWith("V947__")).findFirst().orElseThrow();
            return Files.readString(file);
        }
    }

    @Test
    void migrationNamesExactlyTheSixRemovedPermissions() throws IOException {
        Set<String> named = new HashSet<>();
        Matcher m = CODE.matcher(v947());
        while (m.find()) named.add(m.group(1));
        assertThat(named).isEqualTo(REMOVED);
    }

    @Test
    void migrationRemovesPermissionSetItemsBeforeThePermissions() throws IOException {
        String sql = v947();
        int items = sql.indexOf("DELETE FROM permission_set_items");
        int permissions = sql.indexOf("DELETE FROM permissions");
        assertThat(items).isGreaterThanOrEqualTo(0);
        assertThat(permissions).isGreaterThan(items);
    }

    @Test
    void screenCatalogueNoLongerOffersTheRemovedCodes() throws IOException {
        String catalogue = Files.readString(CATALOGUE);
        for (String code : REMOVED) {
            assertThat(catalogue).doesNotContain("code: \"" + code + "\"");
        }
    }
}
