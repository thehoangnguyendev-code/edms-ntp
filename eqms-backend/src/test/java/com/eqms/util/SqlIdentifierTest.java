package com.eqms.util;

import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SqlIdentifierTest {
    private static final Map<String, String> ALLOWED = Map.of(
            "name", "d.name",
            "updatedAt", "d.updated_at");

    @Test
    void mapsOnlyTheKeysTheCodeLists() {
        assertThat(SqlIdentifier.allowed("name", ALLOWED)).isEqualTo("d.name");
        assertThat(SqlIdentifier.allowed("updatedAt", ALLOWED)).isEqualTo("d.updated_at");
        assertThat(SqlIdentifier.allowed("d.name; DROP TABLE documents", ALLOWED)).isNull();
        assertThat(SqlIdentifier.allowed(null, ALLOWED)).isNull();
    }

    @Test
    void fallsBackToTheDefaultInsteadOfReachingSql() {
        assertThat(SqlIdentifier.orDefault("name", ALLOWED, "d.created_at")).isEqualTo("d.name");
        assertThat(SqlIdentifier.orDefault("unknown", ALLOWED, "d.created_at")).isEqualTo("d.created_at");
        assertThat(SqlIdentifier.orDefault(null, ALLOWED, "d.created_at")).isEqualTo("d.created_at");
    }

    @Test
    void refusesAnUnknownKeyWhereTheCallerRequiresAChoice() {
        assertThatThrownBy(() -> SqlIdentifier.requireAllowed("unknown", ALLOWED))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("SQL_IDENTIFIER_NOT_ALLOWED");
        assertThat(SqlIdentifier.requireAllowed("name", ALLOWED)).isEqualTo("d.name");
    }

    @Test
    void refusesAnIdentifierThatIsNotAPlainTableOrColumnName() {
        assertThat(SqlIdentifier.requireIdentifier("documents", "table")).isEqualTo("documents");
        assertThat(SqlIdentifier.requireIdentifier("document_number", "column")).isEqualTo("document_number");
        assertThatThrownBy(() -> SqlIdentifier.requireIdentifier("documents; DROP TABLE documents", "table", "BAD_NAME"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("BAD_NAME");
        assertThatThrownBy(() -> SqlIdentifier.requireIdentifier("documents --", "table"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
