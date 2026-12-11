package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import org.junit.jupiter.api.Test;

/** The map of the modules is worked out from what the running application holds; here from a few facts given by hand. */
class AssistantSystemMapTest {

    private static final AssistantSystemMap.Facts FACTS = new AssistantSystemMap.Facts(
            List.of("documents", "document_revisions", "training_activities", "training_sessions", "departments", "app_users", "flyway_schema_history", "zz_uat_pwd_backup"),
            List.of(new AssistantSystemMap.Link("training_activities", "documents"),
                    new AssistantSystemMap.Link("training_activities", "departments"),
                    new AssistantSystemMap.Link("training_sessions", "training_activities"),
                    new AssistantSystemMap.Link("document_revisions", "documents"),
                    new AssistantSystemMap.Link("training_activities", "app_users")),
            List.of(new AssistantSystemMap.Link("RevisionService", "TrainingActivityService"),
                    new AssistantSystemMap.Link("TrainingActivityService", "NotificationDispatchService"),
                    new AssistantSystemMap.Link("TrainingActivityService", "PermissionEvaluationService")),
            List.of(new AssistantSystemMap.Event("training.invitation", "Training Invitation", "A person was added to a training. E-mail only, once, with the day and the place.")),
            List.of("DocumentExpiryScheduler.runExpiryProcessing", "NotificationRealtimeService.heartbeat"),
            List.of(new AssistantSystemMap.Step("REVISION", "SUBMIT_FOR_REVIEW", List.of("DRAFT")),
                    new AssistantSystemMap.Step("TRAINING_ACTIVITY", "CANCEL", List.of("PLANNED", "NOTIFIED"))));

    @Test
    void theOverviewNamesEachModule_andWhatItIsConnectedWith() {
        String overview = AssistantSystemMap.overview(FACTS);

        assertThat(overview)
                .contains("Training Management: connected with Document Control, Notifications, Settings & System")
                .contains("Document Control: connected with Training Management")
                // who the people are, and who may, are used by every module and are not listed as a connection of each
                .doesNotContain("flyway", "zz uat");
    }

    @Test
    void aModuleShowsItsRecords_itsLinks_itsLifecycle_itsNotices_andItsScheduledWork() {
        String training = AssistantSystemMap.module(FACTS, "training management");
        assertThat(training)
                .contains("training activities, training sessions")
                // grouped by what is pointed at, so a record that many others point at is written once
                .contains("documents (Document Control) <- training activities", "departments (Settings & System) <- training activities")
                .contains("training activity: PLANNED, NOTIFIED: cancel")
                .contains("Training Invitation: A person was added to a training.\n")
                .contains("calls: Notifications")
                .contains("is called by: Document Control")
                .doesNotContain("training sessions -> training activities", "app users");

        String documents = AssistantSystemMap.module(FACTS, "Document Control");
        assertThat(documents)
                .contains("linked from: training activities (Training Management)")
                .contains("revision: DRAFT: submit for review")
                .contains("document expiry: run expiry processing");
        assertThat(AssistantSystemMap.module(FACTS, "Notifications")).doesNotContain("heartbeat");
    }

    @Test
    void anUnknownModuleGivesTheOverview() {
        assertThat(AssistantSystemMap.module(FACTS, "nothing")).isEqualTo(AssistantSystemMap.overview(FACTS));
    }
}
