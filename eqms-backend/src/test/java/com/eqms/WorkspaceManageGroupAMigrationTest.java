package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V949 (step 3, Task 3) drops the hidden documents.workspace.manage condition from seven policies, lets the requester cancel their own controlled copy
 * request, and removes documents.revision.publish from the QUALITY profile (owner decisions 2026-12-09). Read as text, never run against a database;
 * the policy snapshot used by WorkspaceManageMatrixTest must say exactly the same thing as the migration.
 */
class WorkspaceManageGroupAMigrationTest {
    private static final Path MIGRATIONS = Paths.get("src/main/resources/db/migration");

    private static String v949() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            Path file = files.filter(p -> p.getFileName().toString().startsWith("V949__")).findFirst().orElseThrow();
            return Files.readString(file);
        }
    }

    private static List<String[]> fixture() throws IOException {
        try (InputStream in = WorkspaceManageGroupAMigrationTest.class.getResourceAsStream("/authz/workspace_manage_policies.csv")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8).lines().skip(1).filter(l -> !l.isBlank()).map(l -> l.split(",", -1)).toList();
        }
    }

    @Test
    void theSevenDroppedPoliciesInTheSnapshotAreExactlyTheOnesTheMigrationNames() throws IOException {
        String sql = v949();
        List<String[]> dropped = fixture().stream().filter(c -> c[0].equals("D")).toList();
        assertThat(dropped).hasSize(7);
        for (String[] c : dropped) {
            assertThat(sql).contains("('" + c[1] + "', '" + c[2] + "', '" + c[3] + "', '" + c[4] + "')");
        }
        long namedTuples = sql.lines().filter(l -> l.startsWith("        ('")).count();
        assertThat(namedTuples).isEqualTo(7);
    }

    @Test
    void theMigrationOnlyRemovesTheWorkspaceManageRelationRowsOfThoseSevenPolicies() throws IOException {
        String sql = v949();
        assertThat(sql).contains("DELETE FROM workflow_action_policy_relations");
        assertThat(sql).contains("d.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'");
        assertThat(sql).contains("d.resource_type = p.object_type");
        assertThat(sql).contains("p.document_type_id IS NULL");
    }

    @Test
    void theRequesterGetsTheOwnerRelationOnCancelRequestAndTheDcoKeepsTheirs() throws IOException {
        String sql = v949();
        assertThat(sql).contains("INSERT INTO workflow_action_policy_relations");
        assertThat(sql).contains("p.object_type = 'CONTROLLED_COPY' AND p.action_code = 'CANCEL_REQUEST' AND p.from_status = 'READY_FOR_DISTRIBUTION'");
        assertThat(sql).contains("d.code = 'OWNER'").contains("d.resource_type = 'CONTROLLED_COPY'");
        List<String[]> cancel = fixture().stream().filter(c -> c[2].equals("CANCEL_REQUEST") && c[1].equals("CONTROLLED_COPY")).toList();
        assertThat(cancel).hasSize(1);
        assertThat(cancel.get(0)[6]).isEqualTo("OWNER;PERMISSION_DOCUMENTS_WORKSPACE_OPERATE");
    }

    @Test
    void publishIsTakenOnlyFromThePermissionSetOfTheQualityProfile() throws IOException {
        String sql = v949();
        assertThat(sql).contains("DELETE FROM permission_set_items");
        assertThat(sql).contains("'documents.revision.publish'");
        assertThat(sql).contains("ps.name = 'Quality managed permissions'");
        assertThat(sql).contains("r.code = 'QUALITY'");
    }
}
