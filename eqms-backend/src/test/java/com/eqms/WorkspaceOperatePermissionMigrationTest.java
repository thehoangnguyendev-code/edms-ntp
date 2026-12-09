package com.eqms;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * V950 (step 3, Task 4) adds documents.workspace.operate, gives it to every Permission Set that holds documents.workspace.manage (so nobody loses a
 * right), and points the "DCO may act" relation of the policies at it. Read as text, never run against a database. It must only add and re-point,
 * never remove: the permission documents.workspace.manage and its relation definition stay until the last task of step 3.
 */
class WorkspaceOperatePermissionMigrationTest {
    private static final Path MIGRATIONS = Paths.get("src/main/resources/db/migration");

    private static String v950() throws IOException {
        try (Stream<Path> files = Files.list(MIGRATIONS)) {
            Path file = files.filter(p -> p.getFileName().toString().startsWith("V950__")).findFirst().orElseThrow();
            return Files.readString(file);
        }
    }

    @Test
    void theNewPermissionIsCreatedInTheSameGroupAsWorkspaceManage() throws IOException {
        String sql = v950();
        assertThat(sql).contains("'documents.workspace.operate'");
        assertThat(sql).contains("INSERT INTO permissions");
        assertThat(sql).contains("FROM permissions WHERE code = 'documents.workspace.manage'");
    }

    @Test
    void everyPermissionSetThatHoldsWorkspaceManageReceivesTheNewPermission() throws IOException {
        String sql = v950();
        assertThat(sql).contains("INSERT INTO permission_set_items");
        assertThat(sql).contains("ws.code = 'documents.workspace.manage'");
        assertThat(sql).contains("ON CONFLICT (permission_set_id, permission_id) DO NOTHING");
    }

    @Test
    void theRelationDefinitionIsCreatedPerResourceTypeAndThePoliciesAreRepointed() throws IOException {
        String sql = v950();
        assertThat(sql).contains("'PERMISSION_DOCUMENTS_WORKSPACE_OPERATE'");
        assertThat(sql).contains("\"permissionCode\": \"documents.workspace.operate\"");
        assertThat(sql).contains("old_def.code = 'PERMISSION_DOCUMENTS_WORKSPACE_MANAGE'");
        assertThat(sql).contains("new_def.resource_type = old_def.resource_type");
        assertThat(sql).contains("UPDATE workflow_action_policy_relations");
    }

    @Test
    void theMigrationOnlyAddsAndRepointsNeverDeletes() throws IOException {
        String sql = v950();
        assertThat(sql).doesNotContain("DELETE FROM");
        assertThat(sql).doesNotContain("DROP ");
    }
}
