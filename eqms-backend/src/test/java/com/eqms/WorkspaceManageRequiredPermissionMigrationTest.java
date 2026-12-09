package com.eqms;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/** V951: no policy names documents.workspace.manage as its required permission any more. */
class WorkspaceManageRequiredPermissionMigrationTest {

    private static String v951() throws IOException {
        try (Stream<Path> files = Files.list(Path.of("src/main/resources/db/migration"))) {
            Path p = files.filter(f -> f.getFileName().toString().startsWith("V951__")).findFirst().orElseThrow();
            return Files.readString(p);
        }
    }

    @Test
    void publishCancelDraftAndObsoleteUseTheirOwnPermissions() throws IOException {
        String sql = v951();
        assertThat(sql).contains("UPDATE workflow_action_policies");
        assertThat(sql).contains("object_type = 'REVISION' AND action_code = 'PUBLISH' AND from_status = 'READY_FOR_PUBLISHING'");
        assertThat(sql).contains("'documents.revision.publish'");
        assertThat(sql).contains("object_type = 'REVISION' AND action_code = 'CANCEL' AND from_status = 'DRAFT'");
        assertThat(sql).contains("'documents.revision.cancel'");
        assertThat(sql).contains("object_type = 'DOCUMENT' AND action_code = 'OBSOLETE' AND from_status = 'ACTIVE'");
        assertThat(sql).contains("'documents.document.obsolete'");
    }

    @Test
    void theLifecycleStatePolicyAndTheLegacyActorRowAreMovedToo() throws IOException {
        String sql = v951();
        assertThat(sql).contains("UPDATE lifecycle_state_policies");
        assertThat(sql).contains("UPDATE workflow_action_policy_actors");
        assertThat(sql).contains("actor_code = 'documents.workspace.operate'");
    }

    @Test
    void everyUpdateIsScopedToTheOldPermissionAndNothingIsDeleted() throws IOException {
        String sql = v951();
        assertThat(sql).contains("required_permission_code = 'documents.workspace.manage'");
        assertThat(sql).doesNotContain("DELETE FROM").doesNotContain("DROP ");
    }
}
