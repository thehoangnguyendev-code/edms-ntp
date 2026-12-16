package com.eqms.service;

import com.eqms.repository.EmailTemplateRepository;
import com.eqms.service.NotificationAdministrationService.Query;
import com.eqms.service.NotificationAdministrationService.Row;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

/** Only session-local temporary tables are used. No writes to the configured database schema. */
@EnabledIfEnvironmentVariable(named = "EQMS_DIRECTORY_TEST_DB", matches = ".+")
class NotificationDirectoryDatabaseTest {
    @Test void pagesAndFiltersAreScopedBeforeCountingAndTranslation() throws Exception {
        try (var ds = new SingleConnectionDataSource(System.getenv("EQMS_DIRECTORY_TEST_DB"),
                System.getenv("EQMS_DIRECTORY_TEST_USER"), System.getenv("EQMS_DIRECTORY_TEST_PASSWORD"), true)) {
            var db = new JdbcTemplate(ds);
            db.execute("set search_path=pg_temp");
            db.execute("""
                create temp table notification_event_definitions(code text,name text,description text,module text,
                    priority text,supported_channels text,updated_at timestamptz);
                create temp table notification_policies(id uuid,event_code text,priority text,status text,
                    enabled_channels text,send_from_time text,updated_at timestamptz);
                create temp table notification_template_versions(id uuid,policy_id uuid,channel text,status text);
                create temp table notification_template_translations(id uuid,policy_id uuid,channel text,language text,status text,base_version_id uuid);
                create temp table user_notifications(type text);
                create temp table notification_email_outbox(event_code text);
                create temp table email_templates(id uuid,type text,name text,description text,status text,usage_count int,updated_date timestamptz);
                create temp table documents(review_date date);
                create temp table training_records(person_user_id uuid, completed_on date, id uuid);
                create temp table audit_logs(entity_id uuid,created_at timestamptz);
                insert into notification_event_definitions values
                    ('a','Alpha','100%','DOCUMENT_CONTROL','LOW','IN_APP, EMAIL','2026-01-01'),
                    ('b','Beta',null,'TRAINING','MEDIUM','IN_APP','2026-02-01');
                insert into notification_policies values(gen_random_uuid(),'a','HIGH','ACTIVE','EMAIL','10:00','2026-01-02');
                insert into notification_template_versions select gen_random_uuid(), id, 'EMAIL','ACTIVE' from notification_policies;
                insert into notification_template_translations select gen_random_uuid(), policy_id, channel,'vi','ACTIVE',id from notification_template_versions;
                insert into user_notifications values ('a'),('a');
                insert into notification_email_outbox values ('a'),(null);
                insert into email_templates values(gen_random_uuid(),'password-reset','Reset',null,'Active',4,now());
                """);
            db.execute(Files.readString(Path.of("src/main/resources/db/migration/V1019__notification_directory_counts.sql")));
            var emails = mock(EmailTemplateRepository.class);
            var service = new NotificationAdministrationService(null, emails, db);
            Query all = query(null, null, null, 1, 10);
            assertEquals(0, service.list(all, false, false).pagination().total());
            var events = service.list(all, true, false);
            verifyNoInteractions(emails);
            assertEquals(List.of("IN_APP", "EMAIL", "IN_APP"), events.data().stream().map(Row::channel).toList());
            assertEquals(List.of(2, 1, 0), events.data().stream().map(Row::sent).toList());
            assertEquals(List.of("INACTIVE", "ACTIVE", "DRAFT"), events.data().stream().map(Row::status).toList());
            assertEquals("TRANSLATED", events.data().get(1).translation());
            assertEquals("10:00", events.data().get(1).sendFromTime());
            assertEquals("HIGH", events.data().getFirst().priority());
            assertEquals(1, service.list(all, false, true).pagination().total());
            assertEquals(4, service.list(all, true, true).pagination().total());
            assertEquals(2, service.list(query("%", "documents", null, 1, 10), true, true).pagination().total());
            assertEquals(3, service.list(query(null, null, "SENT", 1, 10), true, true).pagination().total());
            assertEquals("b", service.list(query(null, null, "NEVER_SENT", 1, 10), true, true).data().getFirst().code());
            var last = service.list(query(null, null, null, 4, 1), true, true);
            assertEquals("Reset", last.data().getFirst().name());
            assertEquals(4, last.pagination().totalPages());
            var empty = service.list(query(null, null, null, 5, 1), true, true);
            assertTrue(empty.data().isEmpty());
            assertEquals(4, empty.pagination().total());
        }
    }

    private static Query query(String search, String module, String usage, int page, int limit) {
        return new Query(search, null, null, module, null, usage, null, null, "name", "asc", page, limit);
    }
}
