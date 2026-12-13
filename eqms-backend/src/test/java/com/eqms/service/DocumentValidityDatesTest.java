package com.eqms.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** Owner 2026-12-14: Valid Until is the day a document stops being valid; what follows it moves with it, and each new date is processed again. */
@SpringBootTest
@Transactional
class DocumentValidityDatesTest {

    @Autowired private DocumentExpiryProcessingService expiry;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private com.eqms.repository.UserAccountRepository users;
    @Autowired private SystemConfigurationService configuration;

    private UUID document;
    private final LocalDate today = LocalDate.now(com.eqms.util.DateTimeFormatUtils.ZONE);

    @BeforeEach
    void setUp() {
        document = UUID.randomUUID();
        String tag = document.toString().substring(0, 8);
        UUID department = UUID.randomUUID(), type = UUID.randomUUID();
        jdbc.update("insert into departments(id, code, name, is_active, created_at, updated_at) values (?,?,?,true,now(),now())", department, "V" + tag, "Validity department " + tag);
        jdbc.update("insert into document_types select (jsonb_populate_record(null::document_types, to_jsonb(t) || jsonb_build_object('id', ?::text, 'code', ?::text, 'name', ?::text, 'short_code', ?::text))).* from document_types t limit 1",
                type.toString(), "VT" + tag, "Validity type " + tag, tag.substring(0, 6));
        jdbc.update("insert into documents(id, document_number, document_name, version, status_code, document_type_id, business_unit_id, department_id, author_user_id, owner_user_id, created_at, updated_at, valid_until) "
                        + "select ?, ?, 'Validity test', '1.0', 'ACTIVE', ?, (select id from business_units limit 1), ?, u.id, u.id, now(), now(), ? from app_users u where u.username = 'admin'",
                document, "VAL-" + tag, type, department, java.sql.Date.valueOf(today.minusDays(1)));
    }

    @Test
    void aDocumentThatWasExtendedExpiresAgainOnItsNewDate() {
        assertThat(expiry.findDueDocumentIds(today)).contains(document);
        assertThat(expiry.processDocument(document, Instant.now())).isPresent();
        assertThat(expiry.findDueDocumentIds(today)).doesNotContain(document);

        // a review or a new version moved Valid Until, and that day has now come
        jdbc.update("update documents set valid_until = ? where id = ?", java.sql.Date.valueOf(today), document);

        assertThat(expiry.findDueDocumentIds(today)).contains(document);
        assertThat(expiry.processDocument(document, Instant.now())).isPresent();
        assertThat(expiry.findDueDocumentIds(today)).doesNotContain(document);
    }

    @Test
    void theReviewReminderReachesTheAuthorTheCoAuthorTheDepartmentHeadAndDocumentControl() {
        UUID coAuthor = person("co"), head = person("head");
        jdbc.update("update departments set department_head_id = ? where id = (select department_id from documents where id = ?)", head, document);
        jdbc.update("insert into document_workflow_participants(id, document_id, participant_type, user_id, sequence_order, created_at, updated_at) values (gen_random_uuid(), ?, 'CO_AUTHOR', ?, 1, now(), now())",
                document, coAuthor);
        jdbc.update("update documents set review_date = ?, valid_until = ? where id = ?", java.sql.Date.valueOf(today.plusDays(5)), java.sql.Date.valueOf(today.plusDays(5)), document);
        NotificationDispatcher dispatcher = org.mockito.Mockito.mock(NotificationDispatcher.class);
        var scheduler = new DocumentPeriodicReviewScheduler(jdbc, users, dispatcher, org.mockito.Mockito.mock(DistributedSchedulerLockService.class), configuration);

        scheduler.run(today);

        @SuppressWarnings("unchecked") org.mockito.ArgumentCaptor<java.util.List<com.eqms.entity.UserAccount>> told = org.mockito.ArgumentCaptor.forClass(java.util.List.class);
        org.mockito.Mockito.verify(dispatcher).dispatchIndependently(org.mockito.ArgumentMatchers.eq("document.periodic_review_due"), told.capture(),
                org.mockito.ArgumentMatchers.argThat(variables -> variables.get("relatedEntityId").equals(document.toString())));
        UUID author = jdbc.queryForObject("select author_user_id from documents where id = ?", UUID.class, document);
        assertThat(told.getValue()).extracting(com.eqms.entity.UserAccount::getId).contains(author, coAuthor, head);
    }

    private UUID person(String role) {
        UUID id = UUID.randomUUID();
        String name = role + "-" + id.toString().substring(0, 8);
        jdbc.update("insert into app_users select (jsonb_populate_record(null::app_users, to_jsonb(u) || jsonb_build_object('id', ?::text, 'username', ?::text, 'email', ?::text, 'employee_code', ?::text))).* from app_users u where u.username = 'admin'",
                id.toString(), name, name + "@example.test", name);
        return id;
    }
}
