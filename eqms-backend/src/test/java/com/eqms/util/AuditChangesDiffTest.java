package com.eqms.util;

import static org.assertj.core.api.Assertions.assertThat;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class AuditChangesDiffTest {

    record View(UUID id, String name, String businessUnit, boolean active, List<Map<String, Object>> parts, String smtpPassword, String updatedAt) {}

    private static View view(String name, boolean active, String label, String password) {
        return new View(UUID.randomUUID(), name, "Quality", active, List.of(Map.of("inputLabel", label)), password, "2026-12-07T00:00:00Z");
    }

    @Test
    void writesOnlyTheFieldsThatDifferWithOldAndNewValue() {
        assertThat(AuditChanges.diff(view("QA", true, "Topic", "a"), view("QC", false, "Subject", "a")))
                .containsExactly(
                        new AuditTrailChangeResponse("Name", "QA", "QC"),
                        new AuditTrailChangeResponse("Active", "Yes", "No"),
                        new AuditTrailChangeResponse("Parts", "Input Label: Topic", "Input Label: Subject"));
    }

    @Test
    void aBooleanNamedIsSomethingIsShownWithoutIs() {
        assertThat(AuditChanges.diff(Map.of("isActive", true), Map.of("isActive", false)))
                .containsExactly(new AuditTrailChangeResponse("Active", "Yes", "No"));
    }

    @Test
    void neverWritesSecretsIdsOrTechnicalStamps() {
        assertThat(AuditChanges.diff(view("QA", true, "Topic", "old secret"), view("QA", true, "Topic", "new secret"))).isEmpty();
    }

    @Test
    void aCreationHasOnlyNewValuesAndADeletionOnlyOldValues() {
        assertThat(AuditChanges.diff(null, view("QA", true, "Topic", "a"))).allMatch(change -> change.oldValue() == null && change.newValue() != null);
        assertThat(AuditChanges.diff(view("QA", true, "Topic", "a"), null)).allMatch(change -> change.oldValue() != null && change.newValue() == null);
    }
}
