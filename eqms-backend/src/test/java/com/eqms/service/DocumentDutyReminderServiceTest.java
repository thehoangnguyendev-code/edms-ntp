package com.eqms.service;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.report.ReportTypeService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** DC-DUTY-REMINDERS-2026-12-01: the duties of Document Control are told on the interval the Admin set, once for each due day, to the people who hold the permission. */
class DocumentDutyReminderServiceTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final LocalDate today = LocalDate.of(2026, 12, 1);

    private JdbcTemplate jdbc;
    private UserAccountRepository users;
    private NotificationDispatcher dispatcher;
    private SystemConfigurationService configuration;
    private com.eqms.entity.SystemConfiguration config;
    private DocumentAuthorizationService documentAuthorization;
    private ReportTypeService reportTypes;
    private DocumentDutyReminderService service;
    private UserAccount officer;

    private static UserAccount person(String name, UserStatus status) {
        UserAccount user = new UserAccount();
        user.setId(UUID.randomUUID());
        user.setFullName(name);
        user.setStatus(status);
        return user;
    }

    @BeforeEach
    void setUp() throws Exception {
        jdbc = mock(JdbcTemplate.class);
        users = mock(UserAccountRepository.class);
        dispatcher = mock(NotificationDispatcher.class);
        configuration = mock(SystemConfigurationService.class);
        config = mock(com.eqms.entity.SystemConfiguration.class);
        documentAuthorization = mock(DocumentAuthorizationService.class);
        reportTypes = mock(ReportTypeService.class);
        when(configuration.requireConfiguration()).thenReturn(config);
        when(config.getDocumentsConfig()).thenReturn(JSON.readTree("{}"));
        service = new DocumentDutyReminderService(jdbc, users, dispatcher, mock(DistributedSchedulerLockService.class), configuration, documentAuthorization, reportTypes);
        officer = person("An Officer", UserStatus.Active);
        UserAccount other = person("Someone Else", UserStatus.Active);
        UserAccount gone = person("Left Company", UserStatus.Suspended);
        when(users.findAll()).thenReturn(List.of(officer, other, gone));
        when(documentAuthorization.canManageDocumentWorkspace(officer)).thenReturn(true);
        when(documentAuthorization.canManageDocumentWorkspace(gone)).thenReturn(true);
        when(reportTypes.mayUse(any(), anyString())).thenReturn(true);
    }

    private void state(String anchor, String lastSent) {
        Map<String, Object> row = new HashMap<>();
        row.put("anchor_on", java.sql.Date.valueOf(anchor));
        row.put("last_sent_on", lastSent == null ? null : java.sql.Date.valueOf(lastSent));
        when(jdbc.queryForMap(contains("from document_duty_state"), anyString())).thenReturn(row);
        when(jdbc.update(contains("update document_duty_state set last_sent_on"), any(Object[].class))).thenReturn(1);
        when(jdbc.queryForObject(contains("count(*)"), eq(Integer.class))).thenReturn(40);
    }

    @Test
    void anEffectiveListIsDueOnceTheIntervalHasPassedSinceTheLastNoticeAndGoesToTheOfficersOnly() throws Exception {
        when(config.getDocumentsConfig()).thenReturn(JSON.readTree("{\"documentDutyReminders\":{\"EFFECTIVE_LIST\":{\"enabled\":true,\"value\":60,\"unit\":\"DAYS\"}}}"));
        state("2026-01-01", "2026-09-30");   // 60 days after 30 Sep is 29 Nov: due

        int sent = service.run(today);

        ArgumentCaptor<List<UserAccount>> to = ArgumentCaptor.forClass(List.class);
        verify(dispatcher).dispatchIndependently(eq(OperationalNotificationEvents.EFFECTIVE_LIST_DUE), to.capture(), any());
        assertThat(to.getValue()).containsExactly(officer);   // not the other active user (no permission), not the suspended one
        assertThat(sent).isGreaterThanOrEqualTo(1);
    }

    @Test
    void nothingIsSentBeforeTheIntervalHasPassed() throws Exception {
        when(config.getDocumentsConfig()).thenReturn(JSON.readTree("{\"documentDutyReminders\":{\"EFFECTIVE_LIST\":{\"value\":4,\"unit\":\"MONTHS\"},\"REVIEW_PLAN\":{\"value\":4,\"unit\":\"MONTHS\"},\"CONTROLLED_COPY_LIST\":{\"value\":4,\"unit\":\"MONTHS\"}}}"));
        state("2026-01-01", "2026-09-01");   // 4 months after 1 Sep is 1 Jan 2027

        assertThat(service.run(today)).isZero();
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
    }

    @Test
    void aDutyThatIsSwitchedOffIsNeverSentAndTheDayIsNotClaimed() throws Exception {
        when(config.getDocumentsConfig()).thenReturn(JSON.readTree("{\"documentDutyReminders\":{\"EFFECTIVE_LIST\":{\"enabled\":false,\"value\":1,\"unit\":\"DAYS\"},\"REVIEW_PLAN\":{\"enabled\":false,\"value\":1,\"unit\":\"DAYS\"},\"CONTROLLED_COPY_LIST\":{\"enabled\":false,\"value\":1,\"unit\":\"DAYS\"}}}"));
        state("2026-01-01", "2026-01-02");

        assertThat(service.run(today)).isZero();
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
        verify(jdbc, never()).update(contains("update document_duty_state set last_sent_on"), any(Object[].class));
    }

    @Test
    void aServerThatLostTheClaimSendsNothing() throws Exception {
        when(config.getDocumentsConfig()).thenReturn(JSON.readTree("{\"documentDutyReminders\":{\"EFFECTIVE_LIST\":{\"value\":1,\"unit\":\"DAYS\"}}}"));
        state("2026-01-01", "2026-09-30");
        when(jdbc.update(contains("update document_duty_state set last_sent_on"), any(Object[].class))).thenReturn(0);   // another server was first

        service.run(today);

        verify(dispatcher, never()).dispatchIndependently(eq(OperationalNotificationEvents.EFFECTIVE_LIST_DUE), any(), any());
    }

    @Test
    void theFirstDayCountsFromTheDayTheSystemFirstSawTheDutyNotFromTheDayOfDeployment() throws Exception {
        state("2026-12-01", null);   // anchored today, never sent: 12 months for the Effective list, 3 months for the plan, 1 month for the copies

        assertThat(service.run(today)).isZero();
        verify(dispatcher, never()).dispatchIndependently(anyString(), any(), any());
    }

    @Test
    void aReviewPlanWithNoDocumentInItIsNotSent() throws Exception {
        state("2026-01-01", "2026-01-02");
        when(jdbc.queryForList(contains("from documents"), any(Object[].class))).thenReturn(List.of());

        service.run(today);

        verify(dispatcher, never()).dispatchIndependently(eq(OperationalNotificationEvents.REVIEW_PLAN_DUE), any(), any());
    }

    @Test
    void theReviewPlanNamesTheDocumentsAndSaysHowManyAreAlreadyOverdue() {
        Map<String, Object> late = new HashMap<>();
        late.put("document_number", "SOP.0001");
        late.put("document_name", "Control");
        late.put("review_date", java.sql.Date.valueOf("2026-11-20"));
        Map<String, Object> soon = new HashMap<>();
        soon.put("document_number", "SOP.0002");
        soon.put("document_name", "Gowning");
        soon.put("review_date", java.sql.Date.valueOf("2027-01-15"));
        when(jdbc.queryForList(contains("from documents"), any(Object[].class))).thenReturn(List.of(late, soon));

        var notice = service.notice(DocumentDutyReminderService.Duty.REVIEW_PLAN, new DocumentDutyReminderService.Setting(true, 3, "MONTHS", 3), today);

        assertThat(notice.count()).isEqualTo(2);
        assertThat(notice.message()).contains("SOP.0001 (20/11/2026)", "SOP.0002 (15/01/2027)", "1 already overdue", "APD.0001");
        // the same notice in Vietnamese, for the Vietnamese wording of the event (titleVi, messageVi)
        assertThat(notice.titleVi()).isEqualTo("Kế hoạch rà soát tài liệu: 2 tài liệu cần rà soát");
        assertThat(notice.messageVi()).contains("SOP.0001 (20/11/2026)", "SOP.0002 (15/01/2027)", "1 tài liệu đã quá hạn", "APD.0001").doesNotContain("overdue");
    }

    @Test
    void theSettingFallsBackToTheDefaultWhenNothingWasSavedOrTheValueIsOutOfRange() throws Exception {
        assertThat(service.setting(DocumentDutyReminderService.Duty.REVIEW_PLAN)).isEqualTo(new DocumentDutyReminderService.Setting(true, 3, "MONTHS", 3));
        assertThat(service.setting(DocumentDutyReminderService.Duty.EFFECTIVE_LIST).value()).isEqualTo(12);
        assertThat(service.setting(DocumentDutyReminderService.Duty.CONTROLLED_COPY_LIST).value()).isEqualTo(1);
        JsonNode broken = JSON.readTree("{\"unit\":\"DAYS\",\"value\":99999,\"lookaheadMonths\":99}");
        assertThat(DocumentDutyReminderService.read(DocumentDutyReminderService.Duty.REVIEW_PLAN, broken)).isEqualTo(new DocumentDutyReminderService.Setting(true, 3, "DAYS", 3));
    }

    @Test
    void aSettingThatTheScreenCannotProduceIsRefused() throws Exception {
        DocumentDutyReminderService.requireValid(JSON.readTree("{\"REVIEW_PLAN\":{\"enabled\":true,\"value\":60,\"unit\":\"DAYS\",\"lookaheadMonths\":4}}"));
        DocumentDutyReminderService.requireValid(null);
        for (String bad : List.of("{\"OTHER\":{}}", "{\"REVIEW_PLAN\":{\"value\":0,\"unit\":\"DAYS\"}}", "{\"REVIEW_PLAN\":{\"value\":121,\"unit\":\"MONTHS\"}}",
                "{\"REVIEW_PLAN\":{\"value\":3,\"unit\":\"YEARS\"}}", "{\"REVIEW_PLAN\":{\"value\":3,\"unit\":\"MONTHS\",\"enabled\":\"yes\"}}", "{\"REVIEW_PLAN\":{\"value\":3,\"unit\":\"MONTHS\",\"lookaheadMonths\":25}}", "[]")) {
            JsonNode node = JSON.readTree(bad);
            assertThatThrownBy(() -> DocumentDutyReminderService.requireValid(node)).as(bad).isInstanceOf(IllegalArgumentException.class);
        }
    }

    @Test
    void theRecipientsOfAListAlsoNeedTheRightToUseItsReportType() {
        when(reportTypes.mayUse(officer, "CONTROLLED_COPIES")).thenReturn(false);

        assertThat(service.recipients(DocumentDutyReminderService.Duty.CONTROLLED_COPY_LIST)).isEmpty();
        assertThat(service.recipients(DocumentDutyReminderService.Duty.REVIEW_PLAN)).containsExactly(officer);
    }
}
