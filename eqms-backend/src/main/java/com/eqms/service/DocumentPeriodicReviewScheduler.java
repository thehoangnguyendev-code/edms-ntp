package com.eqms.service;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.util.DateTimeFormatUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Reminds Document Control (who records the review), the Author, the Co-Authors and the Department Head of an effective document that its periodic review is due (owner decision 2026-12-14; the
 * system has no document Owner). The milestones before the review date are set by the Admin in Document Properties (default:
 * 3 months, 7 days and 1 day before; a document can add its own number of days). Each milestone is sent once for each review date: it is claimed in {@code document_review_reminder_log} before
 * the e-mail goes, so two servers or two passes never send it twice, and moving the review date to the next cycle starts the reminders again. A document that is already inside a later
 * milestone when it is first seen gets one reminder (the nearest), not one for each milestone that has passed. Once more when the date has passed without the review. The notice is the registry
 * event {@code document.periodic_review_due}.
 */
@Service
public class DocumentPeriodicReviewScheduler {
    private static final Logger log = LoggerFactory.getLogger(DocumentPeriodicReviewScheduler.class);
    static final String EVENT = "document.periodic_review_due";

    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;
    private final NotificationDispatcher dispatcher;
    private final DistributedSchedulerLockService lockService;
    private final SystemConfigurationService configuration;
    /** Says who the Document Control Officers are; absent in a unit test. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DocumentAuthorizationService documentAuthorization;

    public DocumentPeriodicReviewScheduler(JdbcTemplate jdbc, UserAccountRepository users, NotificationDispatcher dispatcher, DistributedSchedulerLockService lockService, SystemConfigurationService configuration) {
        this.configuration = configuration;
        this.jdbc = jdbc;
        this.users = users;
        this.dispatcher = dispatcher;
        this.lockService = lockService;
    }

    /**
     * Every hour (at :05): a pass that finds nothing new does nothing, because each milestone is claimed in the log, so a server that was down at midnight catches up. The in-app notice appears
     * on the day; the e-mail goes out from the time set for the notification in the Notification Administration (06:55 unless changed).
     */
    @Scheduled(cron = "0 5 * * * *", zone = "Asia/Ho_Chi_Minh")
    public void remind() {
        try (var lease = lockService.tryAcquire("document-periodic-review-reminders", Duration.ofMinutes(10))) {
            if (!lease.acquired()) return;
            run(LocalDate.now(DateTimeFormatUtils.ZONE));
        } catch (Exception failure) {
            log.warn("Periodic review reminders were not sent this time: {}", failure.getMessage());
        }
    }

    /** One pass for the given day; returns how many documents were reminded. */
    int run(LocalDate today) {
        int reminded = 0;
        reminded += remindMilestones(today);
        reminded += remindOverdue(today);
        return reminded;
    }

    /** One milestone before the review date: {@code key} is kept in the log; {@code months} and {@code days} say how long before the review date it falls. */
    record Milestone(String key, int months, int days) {
        LocalDate falls(LocalDate reviewDate) {
            return reviewDate.minusMonths(months).minusDays(days);
        }
    }

    static final List<Milestone> DEFAULT_MILESTONES = List.of(new Milestone("M3", 3, 0), new Milestone("D7", 0, 7), new Milestone("D1", 0, 1));

    /** The milestones the Admin set in Document Properties ({@code periodicReviewReminders}: a value and MONTHS or DAYS); the default when none was ever set. */
    List<Milestone> milestones() {
        try {
            com.fasterxml.jackson.databind.JsonNode list = configuration.requireConfiguration().getDocumentsConfig();
            list = list == null ? null : list.get("periodicReviewReminders");
            if (list == null || !list.isArray()) return DEFAULT_MILESTONES;
            List<Milestone> out = new java.util.ArrayList<>();
            for (com.fasterxml.jackson.databind.JsonNode item : list) {
                int value = item.path("value").asInt(0);
                boolean months = "MONTHS".equals(item.path("unit").asText());
                if (value < 1) continue;
                out.add(months ? new Milestone("M" + value, value, 0) : new Milestone("D" + value, 0, value));
            }
            return out;      // an Admin who emptied the list asked for no reminder before the date
        } catch (RuntimeException failure) {
            return DEFAULT_MILESTONES;
        }
    }

    private int remindMilestones(LocalDate today) {
        List<Milestone> fixed = milestones();
        LocalDate far = today.plusDays(3660);   // a document can carry its own number of days
        for (Milestone m : fixed) {
            LocalDate at = today.plusMonths(m.months()).plusDays(m.days());
            if (at.isAfter(far)) far = at;
        }
        int reminded = 0;
        List<UserAccount> officers = null;
        for (Map<String, Object> row : jdbc.queryForList("""
                select id, document_number, document_name, author_user_id, review_date, coalesce(periodic_review_notification, 0) as own_days from documents
                where status_code = 'ACTIVE' and review_date is not null and review_date >= ? and review_date <= ?
                order by review_date limit 5000
                """, java.sql.Date.valueOf(today), java.sql.Date.valueOf(far))) {
            LocalDate reviewDate = ((java.sql.Date) row.get("review_date")).toLocalDate();
            UUID id = (UUID) row.get("id");
            List<Milestone> mine = new java.util.ArrayList<>(fixed);
            int own = ((Number) row.get("own_days")).intValue();
            if (own > 0 && mine.stream().noneMatch(m -> m.months() == 0 && m.days() == own)) mine.add(new Milestone("D" + own, 0, own));
            // those that have fallen, the nearest to the review date first
            List<Milestone> fallen = mine.stream().filter(m -> !m.falls(reviewDate).isAfter(today))
                    .sorted(java.util.Comparator.comparing((Milestone m) -> m.falls(reviewDate)).reversed()).toList();
            if (fallen.isEmpty()) continue;
            boolean nearestIsNew = false;
            for (int n = 0; n < fallen.size(); n++) {
                int claimed = jdbc.update("insert into document_review_reminder_log(document_id, review_date, milestone) values (?, ?, ?) on conflict do nothing", id, java.sql.Date.valueOf(reviewDate), fallen.get(n).key());
                if (n == 0 && claimed == 1) nearestIsNew = true;
            }
            try {
                if (!nearestIsNew) continue;
                if (officers == null) officers = documentControlOfficers();
                if (notifyPeople(row, reviewDate, false, officers)) reminded++;
            } catch (RuntimeException failure) {
                log.warn("The periodic review reminder of the document {} could not be sent: {}", id, failure.getMessage());
            }
        }
        return reminded;
    }

    /**
     * The review date has passed without the review being recorded (SOP.0001 5.3.6; the deviation form is not built yet, so this is only a notice): the same people are told, again every week
     * until the Officer records the review. Each week is claimed in the log, so a pass or a server never sends it twice.
     */
    private int remindOverdue(LocalDate today) {
        int reminded = 0;
        List<UserAccount> officers = null;
        for (Map<String, Object> row : jdbc.queryForList("""
                select id, document_number, document_name, author_user_id, review_date from documents
                where status_code = 'ACTIVE' and not is_template and review_date is not null and review_date < ?
                order by review_date limit 2000
                """, java.sql.Date.valueOf(today))) {
            UUID id = (UUID) row.get("id");
            LocalDate reviewDate = ((java.sql.Date) row.get("review_date")).toLocalDate();
            String key = "O" + (java.time.temporal.ChronoUnit.DAYS.between(reviewDate, today) / 7);
            if (jdbc.update("insert into document_review_reminder_log(document_id, review_date, milestone) values (?, ?, ?) on conflict do nothing", id, java.sql.Date.valueOf(reviewDate), key) != 1) continue;
            try {
                if (officers == null) officers = documentControlOfficers();
                if (notifyPeople(row, reviewDate, true, officers)) reminded++;
            } catch (RuntimeException failure) {
                log.warn("The overdue periodic review reminder of the document {} could not be sent: {}", id, failure.getMessage());
            }
        }
        return reminded;
    }

    /** The active people who manage documents in Document Control (the Document Control Officers). */
    private List<UserAccount> documentControlOfficers() {
        if (documentAuthorization == null) return List.of();
        List<UserAccount> out = new java.util.ArrayList<>();
        for (UserAccount user : users.findAll()) {
            if (user.getStatus() == UserStatus.Active && documentAuthorization.canManageDocumentWorkspace(user)) out.add(user);
        }
        return out;
    }

    /** Sends the notice to Document Control, the Author, the Co-Authors and the Department Head; false when nobody active could be told. */
    private boolean notifyPeople(Map<String, Object> row, LocalDate reviewDate, boolean overdue, List<UserAccount> officers) {
        UUID id = (UUID) row.get("id");
        LinkedHashMap<UUID, UserAccount> people = new LinkedHashMap<>();
        for (UserAccount officer : officers) people.putIfAbsent(officer.getId(), officer);
        List<UUID> others = new java.util.ArrayList<>();
        others.add((UUID) row.get("author_user_id"));
        // the co-authors (of the document and of its effective revision) and the head of the department the document belongs to
        others.addAll(jdbc.queryForList("""
                select p.user_id from revision_workflow_participants p join document_revisions r on r.id = p.revision_id
                 where r.document_id = ? and r.status_code = 'EFFECTIVE' and p.participant_type = 'CO_AUTHOR'
                union select user_id from document_workflow_participants where document_id = ? and participant_type = 'CO_AUTHOR'
                union select d.department_head_id from documents x join departments d on d.id = x.department_id where x.id = ? and d.department_head_id is not null
                """, UUID.class, id, id, id));
        for (UUID personId : others) {
            if (personId == null) continue;
            users.findById(personId).filter(u -> u.getStatus() == UserStatus.Active).ifPresent(u -> people.putIfAbsent(u.getId(), u));
        }
        if (people.isEmpty()) return false;
        Map<String, String> variables = new LinkedHashMap<>();
        variables.put("documentNumber", String.valueOf(row.get("document_number")));
        variables.put("documentTitle", String.valueOf(row.get("document_name")));
        variables.put("reviewDate", DateTimeFormatUtils.formatDate(reviewDate));
        variables.put("reviewStatus", overdue ? "is overdue for periodic review since" : "is due for periodic review on");
        variables.put("actionUrl", "/documents/" + id);
        variables.put("relatedEntityType", "document");
        variables.put("relatedEntityId", id.toString());
        dispatcher.dispatchIndependently(EVENT, new java.util.ArrayList<>(people.values()), variables);
        return true;
    }
}
