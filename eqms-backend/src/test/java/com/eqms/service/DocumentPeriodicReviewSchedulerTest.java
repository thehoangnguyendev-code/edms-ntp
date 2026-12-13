package com.eqms.service;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** Owner 2026-12-14: Document Control, the Author, the Co-Authors and the Department Head are told when the review of a document is due and again when it is overdue, once for each review date. There is no document Owner. */
class DocumentPeriodicReviewSchedulerTest {

    private JdbcTemplate jdbc;
    private UserAccountRepository users;
    private NotificationDispatcher dispatcher;
    private DocumentPeriodicReviewScheduler scheduler;
    private SystemConfigurationService configuration;
    private com.eqms.entity.SystemConfiguration config;
    private UserAccount author;
    private UserAccount owner;
    private UserAccount coAuthor;
    private UserAccount head;
    private UserAccount officer;
    private final UUID documentId = UUID.randomUUID();
    private final LocalDate today = LocalDate.of(2026, 11, 12);

    private UserAccount person(UserStatus status) {
        UserAccount user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setStatus(status);
        return user;
    }

    private Map<String, Object> row(UUID authorId, UUID ownerId, LocalDate review) {
        Map<String, Object> row = new HashMap<>();
        row.put("id", documentId);
        row.put("document_number", "SOP.0016");
        row.put("document_name", "Gowning");
        row.put("author_user_id", authorId);
        row.put("owner_user_id", ownerId);
        row.put("review_date", java.sql.Date.valueOf(review));
        row.put("own_days", 0);
        return row;
    }

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        users = mock(UserAccountRepository.class);
        dispatcher = mock(NotificationDispatcher.class);
        configuration = mock(SystemConfigurationService.class);
        config = mock(com.eqms.entity.SystemConfiguration.class);
        when(configuration.requireConfiguration()).thenReturn(config);
        scheduler = new DocumentPeriodicReviewScheduler(jdbc, users, dispatcher, mock(DistributedSchedulerLockService.class), configuration);
        author = person(UserStatus.Active);
        owner = person(UserStatus.Active);
        coAuthor = person(UserStatus.Active);
        head = person(UserStatus.Active);
        officer = person(UserStatus.Active);
        for (UserAccount user : List.of(author, owner, coAuthor, head, officer)) when(users.findById(user.getId())).thenReturn(Optional.of(user));
        when(users.findAll()).thenReturn(List.of(author, owner, coAuthor, head, officer));
        DocumentAuthorizationService authorization = mock(DocumentAuthorizationService.class);
        when(authorization.canManageDocumentWorkspace(officer)).thenReturn(true);
        org.springframework.test.util.ReflectionTestUtils.setField(scheduler, "documentAuthorization", authorization);
        // the co-authors and the head of the department of the document
        when(jdbc.queryForList(contains("department_head_id"), eq(UUID.class), any(), any(), any())).thenReturn(List.of(coAuthor.getId(), head.getId()));
        when(jdbc.update(anyString(), any(), eq(documentId), any())).thenReturn(1);
        // a milestone is claimed in the log (document, review date, milestone)
        when(jdbc.update(contains("document_review_reminder_log"), any(), any(), anyString())).thenReturn(1);
    }

    @Test
    void documentControlTheAuthorsAndTheDepartmentHeadAreToldWhenTheFirstMilestoneIsReached() {
        // the first query is the one of the milestones before the date, the second the one of the overdue reminder; with no setting the milestones are 3 months, 7 days and 1 day
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(20))));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());

        assertThat(scheduler.run(today)).isEqualTo(1);

        ArgumentCaptor<Map<String, String>> variables = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<List<UserAccount>> told = ArgumentCaptor.forClass(List.class);
        verify(dispatcher).dispatchIndependently(eq("document.periodic_review_due"), told.capture(), variables.capture());
        assertThat(told.getValue()).containsExactlyInAnyOrder(officer, author, coAuthor, head);
        assertThat(variables.getValue()).containsEntry("documentNumber", "SOP.0016").containsEntry("reviewDate", "02/12/2026")
                .containsEntry("reviewStatus", "is due for periodic review on").containsEntry("actionUrl", "/documents/" + documentId);
    }

    @Test
    void aReviewThatWasMissedIsToldAsOverdue() {
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of());
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), null, today.minusDays(3))));
        assertThat(scheduler.run(today)).isEqualTo(1);
        ArgumentCaptor<Map<String, String>> variables = ArgumentCaptor.forClass(Map.class);
        ArgumentCaptor<List<UserAccount>> told = ArgumentCaptor.forClass(List.class);
        verify(dispatcher).dispatchIndependently(eq("document.periodic_review_due"), told.capture(), variables.capture());
        assertThat(told.getValue()).containsExactlyInAnyOrder(officer, author, coAuthor, head);
        assertThat(variables.getValue()).containsEntry("reviewStatus", "is overdue for periodic review since").containsEntry("reviewDate", "09/11/2026");
    }

    @Test
    void aMilestoneAnotherPassAlreadyClaimedIsNotSentTwice() {
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(20))));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        when(jdbc.update(contains("document_review_reminder_log"), any(), any(), anyString())).thenReturn(0);
        assertThat(scheduler.run(today)).isZero();
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
    }

    @Test
    void aDocumentInsideSeveralMilestonesGetsOneReminderNotOneForEach() {
        // 5 days left: the 3-month and the 7-day milestones have both fallen; one e-mail, and both are claimed so that nothing more goes for them
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(5))));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        assertThat(scheduler.run(today)).isEqualTo(1);
        verify(dispatcher, org.mockito.Mockito.times(1)).dispatchIndependently(anyString(), any(), any());
        verify(jdbc).update(contains("document_review_reminder_log"), any(), any(), eq("D7"));
        verify(jdbc).update(contains("document_review_reminder_log"), any(), any(), eq("M3"));
    }

    @Test
    void theNextMilestoneIsSentWhenItIsReachedAndTheEarlierOnesAreNotSentAgain() {
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(1))));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        // the 3-month and 7-day reminders were sent on earlier days; only the 1-day milestone is new
        when(jdbc.update(contains("document_review_reminder_log"), any(), any(), eq("M3"))).thenReturn(0);
        when(jdbc.update(contains("document_review_reminder_log"), any(), any(), eq("D7"))).thenReturn(0);
        assertThat(scheduler.run(today)).isEqualTo(1);
        verify(dispatcher, org.mockito.Mockito.times(1)).dispatchIndependently(anyString(), any(), any());
    }

    @Test
    void theMilestonesTheAdminSetReplaceTheDefaultOnes() throws Exception {
        // the Admin set a single milestone of 2 months
        com.fasterxml.jackson.databind.JsonNode documents = new com.fasterxml.jackson.databind.ObjectMapper().readTree("{\"periodicReviewReminders\":[{\"value\":2,\"unit\":\"MONTHS\"}]}");
        when(config.getDocumentsConfig()).thenReturn(documents);
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(75))));
        assertThat(scheduler.run(today)).isZero();          // 75 days away: the 2 months (61 days) have not been reached
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(50))));
        assertThat(scheduler.run(today)).isEqualTo(1);
    }

    @Test
    void anAdminWhoEmptiedTheListGetsNoReminderBeforeTheDate() throws Exception {
        when(config.getDocumentsConfig()).thenReturn(new com.fasterxml.jackson.databind.ObjectMapper().readTree("{\"periodicReviewReminders\":[]}"));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(1))));
        assertThat(scheduler.run(today)).isZero();
    }

    @Test
    void anOverdueReviewIsToldAgainEveryWeekAndOnlyOncePerWeek() {
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of());
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), null, today.minusDays(15))));
        assertThat(scheduler.run(today)).isEqualTo(1);
        verify(jdbc).update(contains("document_review_reminder_log"), any(), any(), eq("O2"));   // 15 days overdue is the third week
        when(jdbc.update(contains("document_review_reminder_log"), any(), any(), eq("O2"))).thenReturn(0);
        org.mockito.Mockito.clearInvocations(dispatcher);
        assertThat(scheduler.run(today)).isZero();      // the same week: already claimed
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
    }

    @Test
    void peopleWhoAreNoLongerActiveAreNotToldAndNobodyLeftMeansNoNotice() {
        for (UserAccount user : List.of(author, coAuthor, head, officer)) user.setStatus(UserStatus.Suspended);
        when(jdbc.queryForList(contains("review_date >= ?"), any(Object[].class))).thenReturn(List.of(row(author.getId(), owner.getId(), today.plusDays(5))));
        when(jdbc.queryForList(contains("review_date < ?"), any(Object[].class))).thenReturn(List.of());
        assertThat(scheduler.run(today)).isZero();
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
    }
}
