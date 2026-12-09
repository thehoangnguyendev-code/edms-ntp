package com.eqms.security;

import com.eqms.auth.AuthenticatedUser;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import com.eqms.service.DocumentService;
import com.eqms.service.GlobalSearchService;
import com.eqms.service.ObjectNumberService;
import com.eqms.service.training.MyTrainingQueryService;
import com.eqms.service.training.TrainingActivityService;
import com.eqms.service.training.TrainingAssessmentLibraryService;
import com.eqms.service.training.TrainingPeopleChoiceService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Tag;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Regression guard for SQL injection. These tests use the real PostgreSQL connection of the application
 * (not a mocked repository), because the risk is how a request value reaches SQL, not how a service is wired.
 *
 * <p>No payload writes anything: only list/search calls are made, and the "sleep" payload is used only to
 * prove it was not executed.</p>
 */
@SpringBootTest(properties = {
        "app.notifications.outbox-encryption-key=MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
        "app.security.strict-secrets=false"
})
@Transactional
class SqlInjectionRegressionIntegrationTest {
    private static final String BOOLEAN_PAYLOAD = "' OR 1=1--";
    private static final String SLEEP_PAYLOAD = "%' OR pg_sleep(2)--";
    private static final String SORT_PAYLOAD = "created;SELECT pg_sleep(2)";
    private static final long NO_SLEEP_LIMIT_MS = 1500;

    @Autowired DocumentService documents;
    @Autowired AuditTrailService audit;
    @Autowired TrainingAssessmentLibraryService assessments;
    @Autowired GlobalSearchService globalSearch;
    @Autowired MyTrainingQueryService myTraining;
    @Autowired TrainingActivityService activities;
    @Autowired TrainingPeopleChoiceService peopleChoice;
    @Autowired ObjectNumberService objectNumbers;
    @Autowired UserAccountRepository users;

    private UserAccount admin;

    @BeforeEach
    void authenticate() {
        admin = users.findByUsername("admin").orElseThrow();
        var principal = new AuthenticatedUser(admin.getId(), UUID.randomUUID(), admin.getUsername(), "USER", Set.of());
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(principal, null, List.of()));
    }

    @Test
    void documentListTreatsSearchAndSortAsValuesNeverAsSql() {
        var baseline = documents.listDocuments("all", null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, "created", "desc", 1, 3);
        assertThat(baseline).isNotNull();

        var booleanResult = documents.listDocuments("all", BOOLEAN_PAYLOAD, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, "created", "desc", 1, 3);
        assertThat(booleanResult).isNotNull();

        var sortFallback = documents.listDocuments("all", null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, SORT_PAYLOAD, "desc", 1, 3);
        assertThat(sortFallback).isNotNull();

        long started = System.nanoTime();
        documents.listDocuments("all", SLEEP_PAYLOAD, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, "created", "desc", 1, 3);
        assertThat((System.nanoTime() - started) / 1_000_000).isLessThan(NO_SLEEP_LIMIT_MS);
    }

    @Test
    @Tag("needs-seeded-data")
    void auditTrailListTreatsSearchAndSortAsValuesNeverAsSql() {
        var baseline = audit.list(null, "All", "All", null, "All", null, null, null, null, null, null, null,
                "timestamp", "desc", 1, 3);
        assertThat(baseline).isNotNull();

        var booleanResult = audit.list(BOOLEAN_PAYLOAD, "All", "All", null, "All", null, null, null, null, null, null, null,
                "timestamp", "desc", 1, 3);
        assertThat(booleanResult).isNotNull();

        var sortFallback = audit.list(null, "All", "All", null, "All", null, null, null, null, null, null, null,
                "timestamp;SELECT pg_sleep(2)", "desc", 1, 3);
        assertThat(sortFallback).isNotNull();

        long started = System.nanoTime();
        audit.list(SLEEP_PAYLOAD, "All", "All", null, "All", null, null, null, null, null, null, null,
                "timestamp", "desc", 1, 3);
        assertThat((System.nanoTime() - started) / 1_000_000).isLessThan(NO_SLEEP_LIMIT_MS);
    }

    @Test
    @Tag("needs-seeded-data")
    void trainingLibraryAndGlobalSearchTreatPayloadsAsValues() {
        assertThat(assessments.page(admin, BOOLEAN_PAYLOAD, null, null, "updatedAt", "desc", 1, 3)).isNotNull();
        assertThat(assessments.page(admin, null, null, null, "updatedAt;SELECT pg_sleep(2)", "desc", 1, 3)).isNotNull();

        assertThat(globalSearch.search(BOOLEAN_PAYLOAD)).isNotNull();
        assertThat(globalSearch.search(SLEEP_PAYLOAD)).isNotNull();
        assertThat(globalSearch.search("'")).isNotNull();
    }

    @Test
    @Tag("needs-seeded-data")
    void myTrainingRefusesAnUnknownSortInsteadOfPuttingItIntoOrderBy() {
        assertThat(myTraining.list(admin, "tasks", Map.of("search", BOOLEAN_PAYLOAD))).isNotNull();
        assertThatThrownBy(() -> myTraining.list(admin, "tasks", Map.of("sortBy", "dueDate;SELECT pg_sleep(2)")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("TRAINING_SORT_NOT_ALLOWED");
    }

    @Test
    @Tag("needs-seeded-data")
    void groupAndIdentifierWhitelistsRefuseInjectedNamesBeforeSqlRuns() {
        assertThat(activities.peopleGroups(admin, "DEPARTMENT")).isNotNull();
        assertThatThrownBy(() -> activities.peopleGroups(admin, "DEPARTMENT;SELECT pg_sleep(2)"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("TRAINING_GROUP_INVALID");

        assertThat(peopleChoice.groups(admin, "BUSINESS_UNIT")).isNotNull();
        assertThatThrownBy(() -> peopleChoice.groups(admin, "BUSINESS_UNIT;SELECT pg_sleep(2)"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("TRAINING_GROUP_INVALID");

        assertThatThrownBy(() -> objectNumbers.backfill("SCHEDULED_REPORT", "report_schedules;SELECT pg_sleep(2)", "schedule_number", "created_at"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("OBJECT_NUMBER_BACKFILL_NAME");
        assertThatThrownBy(() -> objectNumbers.backfill("SCHEDULED_REPORT", "report_schedules", "schedule_number", "created_at;DROP TABLE report_schedules"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("OBJECT_NUMBER_BACKFILL_NAME");
    }
}
