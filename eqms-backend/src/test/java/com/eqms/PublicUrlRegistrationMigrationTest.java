package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V890 / V930: a table whose rows can appear in a browser address registers a public identifier, or the address shows the UUID. A migration after V930 that creates a
 * table with a UUID primary key calls eqms_register_public_url_table for it.
 */
class PublicUrlRegistrationMigrationTest {
    private static final Pattern VERSION = Pattern.compile("^V(\\d+)__.*\\.sql$");
    private static final Pattern TABLE = Pattern.compile("(?is)create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?([a-z_][a-z0-9_]*)\\s*\\((?:(?!;).)*?\\buuid\\b[^,;]*primary\\s+key");

    @Test
    void everyNewTableWithAUuidKeyRegistersItsPublicIdentifier() throws IOException {
        List<String> missing = new ArrayList<>();
        try (var files = Files.list(Path.of("src/main/resources/db/migration"))) {
            for (Path file : files.toList()) {
                Matcher version = VERSION.matcher(file.getFileName().toString());
                if (!version.matches() || Integer.parseInt(version.group(1)) <= 930) continue;
                String sql = Files.readString(file);
                Matcher table = TABLE.matcher(sql);
                while (table.find()) {
                    if (!sql.matches("(?is).*eqms_register_public_url_table\\s*\\(\\s*'" + table.group(1) + "'.*")) missing.add(file.getFileName() + ": " + table.group(1));
                }
            }
        }
        assertThat(missing).isEmpty();
    }
}
