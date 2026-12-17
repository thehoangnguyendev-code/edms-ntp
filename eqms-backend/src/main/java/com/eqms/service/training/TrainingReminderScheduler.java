package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.entity.UserStatus;
import com.eqms.service.AuditTrailService;
import com.eqms.service.DistributedSchedulerLockService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDate;
import java.time.temporal.IsoFields;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Daily reminders of Training Management: people invited to a training that is due within three days, the organizer of a training that is overdue, and the
 * person who has a step waiting for more than three days. A reminder has a key (the day or the week), so a second run on the same day or a retry never sends it
 * again. Runs under a lock so that only one instance sends.
 */
@Service
public class TrainingReminderScheduler {
    private static final Logger log = LoggerFactory.getLogger(TrainingReminderScheduler.class);

    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;
    private final TrainingNotifier notifier;
    private final DistributedSchedulerLockService locks;
    private final TrainingRecipients recipients;
    private final TrainingImpactService impacts;
    private final TrainingApprovalService approvals;
    private final TrainingAccess access;
    private final AuditTrailService audit;

    public TrainingReminderScheduler(JdbcTemplate jdbc, UserAccountRepository users, TrainingNotifier notifier, DistributedSchedulerLockService locks, TrainingRecipients recipients, TrainingImpactService impacts, TrainingApprovalService approvals, TrainingAccess access, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.users = users;
        this.notifier = notifier;
        this.locks = locks;
        this.recipients = recipients;
        this.impacts = impacts;
        this.approvals = approvals;
        this.access = access;
        this.audit = audit;
    }

    @Scheduled(cron = "0 30 6 * * *", zone = "Asia/Ho_Chi_Minh")
    public void run() {
        try {
            if (runExclusively(LocalDate.now(TrainingNumberService.ZONE)).isEmpty()) {
                log.warn("Skipping the Training reminders because another instance owns the lease or Redis is unavailable");
            }
        } catch (Exception failure) {
            log.error("Training reminder run failed", failure);
        }
    }

    /** One pass of every reminder for a given day; public so that it can be run by hand and tested. */
    public int sendAll(LocalDate today) {
        // the permissions of each person are worked out once in this run, not once for every revision or requirement
        try (var run = access.rememberCodes()) {
            return sendEveryReminder(today);
        }
    }

    private int sendEveryReminder(LocalDate today) {
        int sent = 0;
        sent += dueSoon(today);
        sent += selfReadingReminders(today);
        sent += makeupReminders(today);
        sent += overdue(today);
        sent += waitingSteps(today);
        sent += qaListReminders(today);
        sent += annualRequirementReminders(today);
        sent += periodicRequirementReminders(today);
        sent += matrixReviewReminders(today);
        sent += impactReminders(today);
        sent += reviewReminders(today);
        sent += resultsReminders(today);
        sent += attendanceNotRecorded(today);
        sent += confirmationReminders(today);
        sent += linesMovedToNextMonth(today);
        sent += revisionTermPassed(today);
        sent += recordsPrintReminder(today);
        return sent;
    }

    /** Whether the lease can be taken at all (Redis reachable, or a single instance). */
    public boolean lockAvailable() {
        return locks.available();
    }

    /** The one run at a time of the schedule and of the button "Run reminders"; empty when another run holds the lease. */
    public java.util.OptionalInt runExclusively(LocalDate today) {
        try (var lease = locks.tryAcquire("training-reminders", Duration.ofMinutes(15))) {
            return lease.acquired() ? java.util.OptionalInt.of(sendAll(today)) : java.util.OptionalInt.empty();
        }
    }

    /**
     * SOP.0003 5.3.6: a training topic that is not completed in the month registered in the annual requirement is moved to the month immediately following. The line of the approved requirement
     * moves by itself on the days after the month ends (once: a line that was moved is not moved again), the activity that was opened for it follows to the end of the new month, the move is an
     * Audit Trail entry on the requirement, and the people who organize the training are told by e-mail. Only the month that has just ended is looked at, so that old requirements are not rewritten.
     */
    private int linesMovedToNextMonth(LocalDate today) {
        int count = 0;
        LocalDate previous = today.withDayOfMonth(1).minusMonths(1);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select l.id, l.requirement_id, l.planned_month, r.request_no, r.prepared_by, r.created_by, r.department_id,
                   coalesce(l.topic_text, d.document_name) as title, a.id as activity_id, a.training_number, a.status as activity_status, a.created_by as organizer_id, a.due_date as activity_due
              from training_requirement_lines l join training_requirements r on r.id = l.requirement_id
              left join documents d on d.id = l.document_id left join training_activities a on a.id = l.activity_id
             where r.status = 'EFFECTIVE' and l.postponed_from is null and l.planned_month = ? and (a.id is null or a.status <> 'COMPLETED')
               -- the month is kept when every session was held in it, even while QA has not confirmed yet; a self-reading is held when everyone in it has read it (owner 2026-12-15)
               and not (a.id is not null and a.status <> 'CANCELLED'
                        and exists (select 1 from training_sessions s where s.activity_id = a.id and s.status <> 'CANCELLED')
                        and not exists (select 1 from training_sessions s where s.activity_id = a.id and s.status <> 'CANCELLED' and (s.held_on is null or s.held_on >= ?))
                        and not exists (select 1 from training_participants p join training_sessions s on s.id = p.session_id
                                         where s.activity_id = a.id and s.status <> 'CANCELLED' and s.method = 'SELF_READING' and p.external_name is null and coalesce(p.participation_role, 'TRAINEE') = 'TRAINEE'
                                           and p.state <> 'ABSENT' and p.planned_absence is null
                                           and (p.state = 'INVITED' or p.read_confirmed_at >= ?)))
            """, java.sql.Date.valueOf(previous), java.sql.Date.valueOf(previous.plusMonths(1)),
                java.sql.Timestamp.from(previous.plusMonths(1).atStartOfDay(TrainingNumberService.ZONE).toInstant()));
        for (Map<String, Object> row : rows) {
            LocalDate current = ((java.sql.Date) row.get("planned_month")).toLocalDate();
            LocalDate next = current.plusMonths(1);
            String reason = "Not completed in the registered month: moved to the month immediately following (SOP.0003 5.3.6).";
            int moved = jdbc.update("update training_requirement_lines set planned_month = ?, postponed_from = ?, postpone_reason = ? where id = ? and postponed_from is null", next, current, reason, row.get("id"));
            if (moved == 0) continue;
            if (row.get("activity_id") != null && !"CANCELLED".equals(row.get("activity_status"))) {
                LocalDate due = next.with(java.time.temporal.TemporalAdjusters.lastDayOfMonth());
                if (jdbc.update("update training_activities set due_date = ?, version = version + 1, updated_at = now() where id = ? and (due_date is null or due_date < ?)", due, row.get("activity_id"), due) > 0) {
                    audit.logSystem("TRAINING_ACTIVITY", String.valueOf(row.get("training_number")), (UUID) row.get("activity_id"), "TRAINING_DUE_DATE_MOVED", null, null, reason,
                            List.of(com.eqms.util.AuditChanges.of("Due Date", row.get("activity_due"), due)));
                }
            }
            audit.logSystem("TRAINING_REQUIREMENT", String.valueOf(row.get("request_no")), (UUID) row.get("requirement_id"), "TRAINING_REQUIREMENT_LINE_POSTPONED", null, null, reason,
                    List.of(com.eqms.util.AuditChanges.of("Planned Month", com.eqms.util.DateTimeFormatUtils.displayMonth(current), com.eqms.util.DateTimeFormatUtils.displayMonth(next))));
            java.util.Set<UUID> told = new java.util.LinkedHashSet<>();
            for (String column : List.of("prepared_by", "created_by", "organizer_id")) if (row.get(column) != null) told.add((UUID) row.get(column));
            if (row.get("department_id") != null) told.addAll(jdbc.queryForList("select department_head_id from departments where id = ? and department_head_id is not null", UUID.class, row.get("department_id")));
            String what = row.get("training_number") == null ? String.valueOf(row.get("title")) : row.get("training_number") + " (" + row.get("title") + ")";
            for (UUID personId : told) {
                UserAccount person = users.findById(personId).orElse(null);
                if (person == null || person.getStatus() != UserStatus.Active) continue;
                notifier.sendKeyed("TRAINING_REQUIREMENT_LINE_MOVED_AUTO", person, null, "Training: topic moved",
                        what + " in " + row.get("request_no") + " was not completed in " + current.getMonth() + " " + current.getYear() + " and moved to " + next.getMonth() + " " + next.getYear() + " (SOP.0003 5.3.6).",
                        "TRAINING_REQUIREMENT", (UUID) row.get("requirement_id"), "auto-moved:" + row.get("id") + ":" + personId, null, null,
                        Map.of("what", what, "requestNo", String.valueOf(row.get("request_no")), "fromMonth", String.format("%02d/%d", current.getMonthValue(), current.getYear()),
                                "toMonth", String.format("%02d/%d", next.getMonthValue(), next.getYear())));
                count++;
            }
        }
        return count;
    }

    /**
     * SOP.0003 5.1.3: the training of a new or upgraded document should be completed within 10 days of the approval (the Due Date of the training). When the term has passed and the revision still
     * waits for its training, the people who can move it are told, once, by e-mail ({@link #termPassedRecipients}). The work is never blocked.
     */
    /**
     * SOP.0003 5.3.10 (option B of the owner): in the month chosen in Training Properties the people who print the personal training records (those who may export them) are told, once for each
     * person and year, which people have a record up to the end of the last year that was not printed. One e-mail for each recipient, with the number of people and the departments.
     */
    private int recordsPrintReminder(LocalDate today) {
        Integer month = jdbc.queryForObject("select record_print_reminder_month from training_settings where id = 1", Integer.class);
        if (month == null || today.getMonthValue() != month) return 0;
        int year = today.getYear() - 1;
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select coalesce(u.department, '-') as department, count(*) as people
              from app_users u
             where u.status = 'Active' and exists (select 1 from training_records r where r.person_user_id = u.id and r.completed_on <= ?)
               and not exists (select 1 from training_record_deliveries d where d.person_user_id = u.id and d.kind = 'PRINTED' and d.record_year >= ?)
             group by u.department order by u.department
            """, java.sql.Date.valueOf(LocalDate.of(year, 12, 31)), year);
        if (rows.isEmpty()) return 0;
        long total = rows.stream().mapToLong(r -> ((Number) r.get("people")).longValue()).sum();
        StringBuilder list = new StringBuilder();
        for (Map<String, Object> r : rows) list.append(r.get("department")).append(": ").append(r.get("people")).append("; ");
        int count = 0;
        for (UserAccount candidate : users.findAll()) {
            if (candidate.getStatus() != UserStatus.Active || !access.has(candidate, "training.record.export")) continue;
            notifier.sendKeyed("TRAINING_RECORDS_PRINT_REMINDER", candidate, null, "Training: print records",
                    total + " people have a training record up to the end of " + year + " that was not printed (" + list + "). Print the records of each department in Training Record Exports (SOP.0003 5.3.10).",
                    "TRAINING_RECORD_EXPORT_BATCH", new UUID(0, 0), "records-print:" + year + ":" + candidate.getId(), null, null,
                    Map.of("year", String.valueOf(year), "total", String.valueOf(total), "departments", list.toString().replaceAll("; $", "")));
            count++;
        }
        return count;
    }

    /** The trainers of the training, the head of the department that organizes it and the people of QA who receive the attendance lists (TRAINING-OPEN-QUESTIONS-2026-12-16, Q4). */
    List<UserAccount> termPassedRecipients(UUID activityId) {
        Map<UUID, UserAccount> out = new java.util.LinkedHashMap<>();
        UUID organizer = jdbc.queryForObject("select organizer_department_id from training_activities where id = ?", UUID.class, activityId);
        List<UUID> named = jdbc.queryForList("""
                select s.trainer_user_id from training_sessions s where s.activity_id = ? and s.status <> 'CANCELLED' and s.trainer_user_id is not null
                union select d.department_head_id from departments d where d.id = ? and d.department_head_id is not null
                """, UUID.class, activityId, organizer);
        for (UserAccount candidate : users.findAll()) {
            if (candidate.getStatus() != UserStatus.Active) continue;
            if (named.contains(candidate.getId()) || (access.codes(candidate).contains("training.attendance.receive") && access.inScope(candidate, organizer))) out.put(candidate.getId(), candidate);
        }
        return new java.util.ArrayList<>(out.values());
    }

    /** The values the template of the notice needs, and the Vietnamese text for a person whose language is Vietnamese. */
    private static Map<String, String> termPassedExtras(Map<String, Object> row) {
        String due = com.eqms.util.DateTimeFormatUtils.display(row.get("due_date"));
        Map<String, String> extras = new java.util.HashMap<>(TrainingVi.of("Đào tạo: đã quá hạn 10 ngày",
                "Đào tạo " + row.get("training_number") + " của phiên bản " + row.get("document_number") + " " + row.get("revision_number") + " phải hoàn thành trước " + due
                        + " (10 ngày kể từ ngày phê duyệt, SOP.0003 5.1.3) và phiên bản vẫn đang chờ đào tạo."));
        extras.put("trainingNumber", String.valueOf(row.get("training_number")));
        extras.put("documentNumber", String.valueOf(row.get("document_number")));
        extras.put("revisionNumber", String.valueOf(row.get("revision_number")));
        extras.put("dueDate", due);
        return extras;
    }

    private int revisionTermPassed(LocalDate today) {
        int count = 0;
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select r.id as revision_id, r.document_number, r.revision_number, a.id as activity_id, a.training_number, a.due_date
              from document_revisions r join training_activities a on a.id = r.training_activity_id
             where r.status_code = 'PENDING_TRAINING' and a.due_date < ? and a.status <> 'CANCELLED' and a.kind_reason in ('NEW_SOP','SOP_VERSION')
            """, java.sql.Date.valueOf(today));
        if (rows.isEmpty()) return 0;
        for (Map<String, Object> row : rows) {
            UUID revisionId = (UUID) row.get("revision_id");
            UUID activityId = (UUID) row.get("activity_id");
            for (UserAccount recipient : termPassedRecipients(activityId)) {
                notifier.sendKeyed("TRAINING_TERM_PASSED", recipient, null, "Training: the 10-day term has passed",
                        "The training " + row.get("training_number") + " of revision " + row.get("document_number") + " " + row.get("revision_number") + " should have been completed by "
                                + com.eqms.util.DateTimeFormatUtils.display(row.get("due_date")) + " (10 days from the approval, SOP.0003 5.1.3) and the revision is still waiting for it.",
                        "TRAINING_ACTIVITY", activityId, "term-passed:" + revisionId + ":" + recipient.getId(), null, null,
                        termPassedExtras(row));
                count++;
            }
        }
        return count;
    }

    /** Where a notice that names several trainings opens (TrainingNotifier.path). */
    private static final String ACTIVITIES = "TRAINING_ACTIVITY_LIST";
    private static final String MY_TASKS = "TRAINING_MY_TASKS";
    private static final int LISTED_AT_MOST = 20;

    /**
     * The rows of a reminder, per person, oldest date first. A reminder has one key per person and period, so it must be one notice that names every training: one notice per training would be
     * dropped by the key after the first (owner 2026-12-16).
     */
    private static Map<UUID, List<Map<String, Object>>> byPerson(List<Map<String, Object>> rows, String personColumn) {
        Map<UUID, List<Map<String, Object>>> own = new java.util.LinkedHashMap<>();
        for (Map<String, Object> row : rows) own.computeIfAbsent((UUID) row.get(personColumn), k -> new java.util.ArrayList<>()).add(row);
        java.util.Comparator<Map<String, Object>> oldestFirst = java.util.Comparator
                .<Map<String, Object>, String>comparing(r -> String.valueOf(r.get("held_on") != null ? r.get("held_on") : r.get("due_date")))
                .thenComparing(r -> String.valueOf(r.get("training_number")));
        own.values().forEach(list -> list.sort(oldestFirst));
        return own;
    }

    /** The trainings in one line (an e-mail joins lines), the first twenty of them, then how many more. */
    private static String listed(List<Map<String, Object>> rows, java.util.function.Function<Map<String, Object>, String> each) {
        String shown = rows.stream().limit(LISTED_AT_MOST).map(each).collect(java.util.stream.Collectors.joining("; "));
        return rows.size() > LISTED_AT_MOST ? shown + "; and " + (rows.size() - LISTED_AT_MOST) + " more" : shown;
    }

    /** The value is asked for when it is first needed, and only once. */
    private static <T> java.util.function.Supplier<T> once(java.util.function.Supplier<T> source) {
        java.util.List<T> kept = new java.util.ArrayList<>(1);
        return () -> {
            if (kept.isEmpty()) kept.add(source.get());
            return kept.get(0);
        };
    }

    private static String listedVi(List<Map<String, Object>> rows, java.util.function.Function<Map<String, Object>, String> each) {
        String shown = rows.stream().limit(LISTED_AT_MOST).map(each).collect(java.util.stream.Collectors.joining("; "));
        return rows.size() > LISTED_AT_MOST ? shown + "; và " + (rows.size() - LISTED_AT_MOST) + " mục khác" : shown;
    }

    private static String day(Map<String, Object> row, String column) {
        return String.valueOf(com.eqms.util.DateTimeFormatUtils.display(row.get(column)));
    }

    private int dueSoon(LocalDate today) {
        int count = 0;
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select distinct a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.due_date, p.person_user_id
              from training_activities a join training_participants p on p.activity_id = a.id
             where a.status in ('NOTIFIED','IN_PROGRESS') and a.due_date between ? and ? and p.person_user_id is not null and p.state = 'INVITED'
               and not exists (select 1 from training_sessions s where s.id = p.session_id and s.method = 'SELF_READING')
            """, today, today.plusDays(3));
        for (var own : byPerson(rows, "person_user_id").entrySet()) {
            UserAccount person = users.findById(own.getKey()).orElse(null);
            if (person == null) continue;
            List<Map<String, Object>> due = own.getValue();
            Map<String, Object> first = due.get(0);
            boolean one = due.size() == 1;
            notifier.sendKeyed("TRAINING_DUE_SOON", person, null, "Training: due soon",
                    one ? "The training " + first.get("training_number") + " (" + first.get("training_topics") + ") is due on " + day(first, "due_date") + "."
                        : due.size() + " trainings are due soon: " + listed(due, r -> r.get("training_number") + " (due " + day(r, "due_date") + ")") + ".",
                    one ? "TRAINING_ACTIVITY" : MY_TASKS, one ? (UUID) first.get("id") : null, "due-soon:" + today, null, null,
                    TrainingVi.of("Đào tạo: sắp đến hạn", one ? "Khóa đào tạo " + first.get("training_number") + " (" + first.get("training_topics") + ") đến hạn ngày " + day(first, "due_date") + "."
                            : due.size() + " khóa đào tạo sắp đến hạn: " + listed(due, r -> r.get("training_number") + " (hạn " + day(r, "due_date") + ")").replace("; and ", "; và ").replace(" more", " khóa nữa") + "."));
            count++;
        }
        return count;
    }

    /**
     * Self-reading is read by every invited person (owner decision 2026-10-31). A person who has not signed the reading yet is reminded the number of days before the due date of the
     * training that Training Properties says (two reminders, by default 3 days and 1 day); the trainer can also remind one person by hand. Each reminder is sent once.
     */
    private int selfReadingReminders(LocalDate today) {
        Map<String, Object> s = jdbc.queryForMap("select self_reading_reminder_first_days as first, self_reading_reminder_second_days as second from training_settings where id = 1");
        int first = ((Number) s.get("first")).intValue();
        int second = ((Number) s.get("second")).intValue();
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select distinct a.id, a.training_number, a.due_date, p.id as participant_id, p.person_user_id
              from training_activities a join training_participants p on p.activity_id = a.id join training_sessions s on s.id = p.session_id and s.method = 'SELF_READING' and s.status = 'PLANNED'
                   join app_users u on u.id = p.person_user_id and u.status = 'Active'
             where a.status in ('NOTIFIED','IN_PROGRESS') and a.due_date in (?, ?) and p.person_user_id is not null and p.state = 'INVITED'
            """, java.sql.Date.valueOf(today.plusDays(first)), java.sql.Date.valueOf(today.plusDays(second)))) {
            UserAccount person = users.findById((UUID) row.get("person_user_id")).orElse(null);
            if (person == null) continue;
            long left = java.time.temporal.ChronoUnit.DAYS.between(today, ((java.sql.Date) row.get("due_date")).toLocalDate());
            notifier.sendKeyed("TRAINING_READ_DUE_SOON", person, null, "Training: read and sign",
                    "You have not yet confirmed that you have read and understood the training " + row.get("training_number") + ", due on " + com.eqms.util.DateTimeFormatUtils.display(row.get("due_date"))
                            + " (" + left + " day" + (left == 1 ? "" : "s") + " left). Open My Training, read the document and sign electronically.",
                    "TRAINING_ACTIVITY", (UUID) row.get("id"), "read-due:" + row.get("participant_id") + ":" + left, null, null,
                    TrainingVi.of("Đào tạo: đề nghị đọc và ký", "Bạn chưa xác nhận đã đọc và hiểu khóa đào tạo " + row.get("training_number") + ", hạn " + com.eqms.util.DateTimeFormatUtils.display(row.get("due_date"))
                            + " (còn " + left + " ngày). Mở Đào tạo của tôi, đọc tài liệu và ký điện tử."));
            count++;
        }
        return count;
    }

    /**
     * SOP.0003 5.3.7 leaves the rescheduling of an absent person "as appropriate", so the system does not let it be forgotten (D-SRM-6): every week, from the set number of days after the due date of the
     * training, the organizer is told of each person still Absent whose account is Active and whom no make-up training lists. A person who left the company or is suspended is not chased.
     */
    private int makeupReminders(LocalDate today) {
        int days = ((Number) jdbc.queryForMap("select makeup_reminder_days as d from training_settings where id = 1").get("d")).intValue();
        String week = today.get(IsoFields.WEEK_BASED_YEAR) + "-W" + today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
        int count = 0;
        List<Map<String, Object>> absences = jdbc.queryForList("""
            select a.id, a.training_number, a.due_date, a.created_by, count(*) as people
              from training_activities a join training_participants p on p.activity_id = a.id join app_users u on u.id = p.person_user_id and u.status = 'Active'
             where a.parent_activity_id is null and a.status = 'COMPLETED' and a.due_date is not null and a.due_date + (?::int) <= ?
               and a.created_by is not null and p.state = 'ABSENT'
               and not exists (select 1 from training_activities c where c.parent_activity_id = a.id and c.status <> 'CANCELLED'
                                and exists (select 1 from training_participants x where x.activity_id = c.id and x.person_user_id = p.person_user_id))
             group by a.id, a.training_number, a.due_date, a.created_by
            """, days, java.sql.Date.valueOf(today));
        for (var own : byPerson(absences, "created_by").entrySet()) {
            UserAccount organizer = users.findById(own.getKey()).orElse(null);
            if (organizer == null) continue;
            List<Map<String, Object>> trainings = own.getValue();
            Map<String, Object> first = trainings.get(0);
            boolean one = trainings.size() == 1;
            notifier.sendKeyed("TRAINING_MAKEUP_PENDING", organizer, null, "Training: make-up needed",
                    one ? first.get("people") + " person(s) were absent in the training " + first.get("training_number") + " (due " + day(first, "due_date")
                                + ") and no make-up training lists them yet. Open the training and create the supplementary training."
                        : "People were absent and no make-up training lists them yet: " + listed(trainings, r -> r.get("training_number") + " (due " + day(r, "due_date") + "): " + r.get("people") + " person(s)")
                                + ". Open each training and create the supplementary training.",
                    one ? "TRAINING_ACTIVITY" : ACTIVITIES, one ? (UUID) first.get("id") : null, "makeup-pending:" + week, null, null, TrainingVi.of("Đào tạo: cần đào tạo bổ sung", one ? first.get("people") + " người vắng mặt trong đào tạo " + first.get("training_number") + " (hạn " + day(first, "due_date") + ") và chưa có đợt đào tạo bổ sung nào ghi tên họ. Mở đào tạo và tạo đợt đào tạo bổ sung." : "Có người vắng mặt mà chưa có đợt đào tạo bổ sung nào ghi tên: " + listedVi(trainings, r -> r.get("training_number") + " (hạn " + day(r, "due_date") + "): " + r.get("people") + " người") + ". Mở từng đào tạo và tạo đợt đào tạo bổ sung."));
            count++;
        }
        return count + makeupRemindersToHeads(days, today, week);
    }

    /**
     * SOP.0003 5.1: "Trưởng đơn vị đảm bảo rằng nhân viên được đào tạo phù hợp với công việc của họ trước khi giao cho họ các hoạt động độc lập." The same weekly reminder goes to the head of the
     * department of each absent person, with the names of that department's people, so the head decides what the person may do until the make-up. Nothing is blocked (owner 2026-12-04, option 4A).
     * A head who is the organizer was already told above.
     */
    private int makeupRemindersToHeads(int days, LocalDate today, String week) {
        int count = 0;
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select a.id, a.training_number, a.due_date, d.department_head_id as head_id, d.name as department,
                   string_agg(u.full_name, ', ' order by u.full_name) as names, count(*) as people
              from training_activities a join training_participants p on p.activity_id = a.id join app_users u on u.id = p.person_user_id and u.status = 'Active'
              join departments d on lower(btrim(d.name)) = lower(btrim(u.department)) and d.department_head_id is not null
             where a.parent_activity_id is null and a.status = 'COMPLETED' and a.due_date is not null and a.due_date + (?::int) <= ?
               and p.state = 'ABSENT' and d.department_head_id is distinct from a.created_by and d.department_head_id <> u.id
               and not exists (select 1 from training_activities c where c.parent_activity_id = a.id and c.status <> 'CANCELLED'
                                and exists (select 1 from training_participants x where x.activity_id = c.id and x.person_user_id = p.person_user_id))
             group by a.id, a.training_number, a.due_date, d.department_head_id, d.name
            """, days, java.sql.Date.valueOf(today));
        for (var own : byPerson(rows, "head_id").entrySet()) {
            UserAccount head = users.findById(own.getKey()).orElse(null);
            if (head == null) continue;
            List<Map<String, Object>> trainings = own.getValue();
            Map<String, Object> first = trainings.get(0);
            boolean one = trainings.size() == 1;
            notifier.sendKeyed("TRAINING_MAKEUP_PENDING_HEAD", head, null, "Training: not yet trained",
                    one ? "Absent in the training " + first.get("training_number") + " (due " + day(first, "due_date") + ") and not yet in a make-up training: "
                                + first.get("names") + ". As head of " + first.get("department") + ", make sure they are trained before they work alone on it (SOP.0003 5.1)."
                        : "Absent and not yet in a make-up training: " + listed(trainings, r -> r.get("training_number") + " (due " + day(r, "due_date") + ", " + r.get("department") + "): " + r.get("names"))
                                + ". As head of the department, make sure they are trained before they work alone on these (SOP.0003 5.1).",
                    one ? "TRAINING_ACTIVITY" : ACTIVITIES, one ? (UUID) first.get("id") : null, "makeup-pending-head:" + week + ":" + own.getKey(), null, null, TrainingVi.of("Đào tạo: còn người chưa được đào tạo", one ? "Vắng mặt trong đào tạo " + first.get("training_number") + " (hạn " + day(first, "due_date") + ") và chưa được xếp đào tạo bổ sung: " + first.get("names") + ". Với vai trò Trưởng " + first.get("department") + ", đề nghị bảo đảm họ được đào tạo trước khi làm việc độc lập (SOP.0003 5.1)." : "Vắng mặt và chưa được xếp đào tạo bổ sung: " + listedVi(trainings, r -> r.get("training_number") + " (hạn " + day(r, "due_date") + ", " + r.get("department") + "): " + r.get("names")) + ". Đề nghị bảo đảm họ được đào tạo trước khi làm việc độc lập (SOP.0003 5.1)."));
            count++;
        }
        return count;
    }

    private int overdue(LocalDate today) {
        int count = 0;
        String week = today.get(IsoFields.WEEK_BASED_YEAR) + "-W" + today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select id, training_number, training_activity_topics(id) as training_topics, due_date, created_by from training_activities
             where status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION') and due_date < ? and created_by is not null
            """, today);
        for (var own : byPerson(rows, "created_by").entrySet()) {
            UserAccount organizer = users.findById(own.getKey()).orElse(null);
            if (organizer == null) continue;
            List<Map<String, Object>> late = own.getValue();
            Map<String, Object> first = late.get(0);
            boolean one = late.size() == 1;
            notifier.sendKeyed("TRAINING_OVERDUE", organizer, null, "Training: overdue",
                    one ? "The training " + first.get("training_number") + " (" + first.get("training_topics") + ") was due on " + day(first, "due_date") + " and is not completed."
                        : late.size() + " trainings are past their due date and not completed: " + listed(late, r -> r.get("training_number") + " (due " + day(r, "due_date") + ")") + ".",
                    one ? "TRAINING_ACTIVITY" : ACTIVITIES, one ? (UUID) first.get("id") : null, "overdue:" + week, null, null, TrainingVi.of("Đào tạo: quá hạn", one ? "Đào tạo " + first.get("training_number") + " (" + first.get("training_topics") + ") có hạn ngày " + day(first, "due_date") + " và chưa hoàn thành." : late.size() + " đào tạo đã quá hạn mà chưa hoàn thành: " + listedVi(late, r -> r.get("training_number") + " (hạn " + day(r, "due_date") + ")") + "."));
            count++;
        }
        return count;
    }

    /**
     * SOP.0003 5.3.6: for a new or revised document the attendance list goes to QA on the day of the training. The morning of the day, the organizer is reminded; the day after, if the list
     * has not been sent, once a week while it stays late.
     */
    private int qaListReminders(LocalDate today) {
        int count = 0;
        String week = today.get(IsoFields.WEEK_BASED_YEAR) + "-W" + today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
        List<Map<String, Object>> todays = jdbc.queryForList("""
            select distinct a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.created_by from training_activities a join training_sessions s on s.activity_id = a.id
             where a.status in ('NOTIFIED','IN_PROGRESS') and a.document_id is not null and a.kind_reason in ('NEW_SOP','SOP_VERSION') and a.created_by is not null
               and s.status = 'PLANNED' and s.held_on is null and s.scheduled_on = ?
            """, today);
        for (var own : byPerson(todays, "created_by").entrySet()) {
            UserAccount organizer = users.findById(own.getKey()).orElse(null);
            if (organizer == null) continue;
            List<Map<String, Object>> trainings = own.getValue();
            Map<String, Object> first = trainings.get(0);
            boolean one = trainings.size() == 1;
            notifier.sendKeyed("TRAINING_QA_LIST_TODAY", organizer, null, "Training today: send the list to QA today",
                    one ? "Today is the training " + first.get("training_number") + " (" + first.get("training_topics") + ") on a new or revised document. Send the attendance list to QA today (SOP.0003 5.3.6)."
                        : "Today are " + trainings.size() + " trainings on new or revised documents: " + listed(trainings, r -> String.valueOf(r.get("training_number")))
                                + ". Send each attendance list to QA today (SOP.0003 5.3.6).",
                    one ? "TRAINING_ACTIVITY" : ACTIVITIES, one ? (UUID) first.get("id") : null, "qa-list-today:" + today, null, null, TrainingVi.of("Đào tạo hôm nay: gửi danh sách cho QA trong ngày", one ? "Hôm nay diễn ra đào tạo " + first.get("training_number") + " (" + first.get("training_topics") + ") về tài liệu mới hoặc sửa đổi. Gửi danh sách tham dự cho QA trong ngày (SOP.0003 5.3.6)." : "Hôm nay có " + trainings.size() + " đào tạo về tài liệu mới hoặc sửa đổi: " + listedVi(trainings, r -> String.valueOf(r.get("training_number"))) + ". Gửi từng danh sách tham dự cho QA trong ngày (SOP.0003 5.3.6)."));
            count++;
        }
        List<Map<String, Object>> lateLists = jdbc.queryForList("""
            select a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.created_by, max(s.held_on) as held_on from training_activities a join training_sessions s on s.activity_id = a.id and s.status = 'PLANNED' and s.held_on is not null
             where a.status = 'IN_PROGRESS' and a.attendance_sent_at is null and a.document_id is not null and a.kind_reason in ('NEW_SOP','SOP_VERSION') and a.created_by is not null
             group by a.id, a.training_number, training_activity_topics(a.id), a.created_by having max(s.held_on) < ?
            """, java.sql.Date.valueOf(today));
        for (var own : byPerson(lateLists, "created_by").entrySet()) {
            UserAccount organizer = users.findById(own.getKey()).orElse(null);
            if (organizer == null) continue;
            List<Map<String, Object>> trainings = own.getValue();
            Map<String, Object> first = trainings.get(0);
            boolean one = trainings.size() == 1;
            notifier.sendKeyed("TRAINING_QA_LIST_LATE", organizer, null, "Training: the list for QA is late",
                    one ? "The attendance list of " + first.get("training_number") + " (" + first.get("training_topics") + ") was due to QA on " + day(first, "held_on") + " and has not been sent."
                        : trainings.size() + " attendance lists for QA have not been sent: " + listed(trainings, r -> r.get("training_number") + " (due to QA on " + day(r, "held_on") + ")") + ".",
                    one ? "TRAINING_ACTIVITY" : ACTIVITIES, one ? (UUID) first.get("id") : null, "qa-list-late:" + week, null, null, TrainingVi.of("Đào tạo: trễ gửi danh sách cho QA", one ? "Danh sách tham dự của " + first.get("training_number") + " (" + first.get("training_topics") + ") phải gửi QA ngày " + day(first, "held_on") + " nhưng chưa được gửi." : "Còn " + trainings.size() + " danh sách tham dự chưa gửi cho QA: " + listedVi(trainings, r -> r.get("training_number") + " (phải gửi QA ngày " + day(r, "held_on") + ")") + "."));
            count++;
        }
        return count;
    }

    private int waitingSteps(LocalDate today) {
        int count = 0;
        String week = today.get(IsoFields.WEEK_BASED_YEAR) + "-W" + today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select id, object_type, object_id, step_code, assignee_user_id from training_approval_assignments
             where status = 'PENDING' and assigned_at < now() - interval '3 days'
            """);
        for (Map<String, Object> row : rows) {
            UserAccount assignee = users.findById((UUID) row.get("assignee_user_id")).orElse(null);
            if (assignee == null) continue;
            notifier.sendKeyed("TRAINING_STEP_WAITING", assignee, null, "Training: a step is waiting for you",
                    "You still have to " + TrainingNotifier.stepText(String.valueOf(row.get("step_code"))) + ". It has been waiting for more than three days.",
                    String.valueOf(row.get("object_type")), (UUID) row.get("object_id"), "waiting:" + row.get("id") + ":" + week, null, null, TrainingVi.of("Đào tạo: có bước đang chờ bạn", "Bạn còn phải " + TrainingVi.step(String.valueOf(row.get("step_code"))) + ". Việc này đã chờ hơn ba ngày."));
            count++;
        }
        return count;
    }

    private static String weekOf(LocalDate day) {
        return day.get(IsoFields.WEEK_BASED_YEAR) + "-W" + day.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    }

    /**
     * SOP.0003 5.3.2 (TR-07): Quality Assurance prepares the requirement of the next year for the whole plant, approved before the due date set in the settings (31 December by default).
     * From thirty days before it, once a week, the people who may prepare requirements, whatever their department, are reminded until that requirement is effective.
     */
    private int annualRequirementReminders(LocalDate today) {
        Map<String, Object> s = jdbc.queryForMap("select annual_requirement_due_month as m, annual_requirement_due_day as d from training_settings where id = 1");
        int month = ((Number) s.get("m")).intValue();
        int day = ((Number) s.get("d")).intValue();
        int count = 0;
        // before the due day the coming year is asked; after it the reminder stays until the requirement is effective or its year is over
        for (int year : TrainingRules.requirementYearsToAsk(today, month, day)) {
            if (Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from training_requirements where plant_wide and year = ? and kind = 'ANNUAL' and status = 'EFFECTIVE')", Boolean.class, year))) continue;
            LocalDate due = TrainingRules.dueIn(year - 1, month, day);
            boolean late = today.isAfter(due);
            String message = "The annual training requirement of the plant for " + year + (late ? " was due on " : " must be prepared and approved by ")
                    + com.eqms.util.DateTimeFormatUtils.display(due) + (late ? " and is not yet approved" : "") + " (SOP.0003 5.3.2).";
            for (UserAccount person : recipients.holdersAnywhere("training.requirement.prepare")) {
                notifier.sendKeyed("TRAINING_REQUIREMENT_DUE", person, null, late ? "Training: requirement overdue" : "Training: requirement due", message,
                        "TRAINING_REQUIREMENT_LIST", null, "req-year:" + year + ":" + weekOf(today), null, null, TrainingVi.of(late ? "Đào tạo: yêu cầu đã quá hạn" : "Đào tạo: yêu cầu sắp đến hạn", "Yêu cầu đào tạo năm " + year + " của nhà máy " + (late ? "có hạn ngày " : "phải được lập và phê duyệt trước ngày ") + com.eqms.util.DateTimeFormatUtils.display(due) + (late ? " nhưng chưa được phê duyệt" : "") + " (SOP.0003 5.3.2)."));
                count++;
            }
        }
        return count;
    }

    /**
     * SOP.0003 5.3.2 (TR-08): the periodic training of the documents whose review is done is requested, prepared and approved by the last day of the month. The software has no event
     * for "the review is done", so the documents whose review date (valid until) falls in the month are taken. In the last three days of the month, those of a department that are in no
     * approved periodic requirement of the year are named to the people who prepare requirements there.
     */
    /**
     * SOP.0003 5.3.1: the matrix is reviewed every year and before the annual training requirement is prepared. In the month of Training Properties the heads of the departments whose
     * matrix was not changed in the last eleven months are reminded, once a week.
     */
    private int matrixReviewReminders(LocalDate today) {
        int month = jdbc.queryForObject("select matrix_review_reminder_month from training_settings where id = 1", Integer.class);
        if (today.getMonthValue() != month) return 0;
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select d.id as department_id, coalesce(sp.name, d.name) as name, m.id as matrix_id, m.scope, v.version_no, v.effective_at::date as since
              from training_matrices m left join departments d on d.id = m.department_id
              left join training_job_roles sp on sp.id = m.position_id
              join training_matrix_versions v on v.matrix_id = m.id and v.status = 'EFFECTIVE'
             where m.scope in ('DEPARTMENT','POSITION') and v.effective_at < now() - interval '11 months'
               and not exists (select 1 from training_matrix_versions o where o.matrix_id = m.id and o.status in ('DRAFT','PENDING_REVIEW'))
            """)) {
            boolean ofPosition = "POSITION".equals(row.get("scope"));
            Object owner = ofPosition ? row.get("matrix_id") : row.get("department_id");
            for (UserAccount person : ofPosition ? recipients.holdersAnywhere("training.matrix.manage_senior") : recipients.holders("training.matrix.manage", (UUID) row.get("department_id"))) {
                String since = com.eqms.util.DateTimeFormatUtils.formatDate(((java.sql.Date) row.get("since")).toLocalDate());
                notifier.sendKeyed("TRAINING_MATRIX_REVIEW_DUE", person, null, "Training: matrix review due",
                        "The effective matrix (version " + row.get("version_no") + ") has not changed since " + since + ". Review it against the job descriptions and the new documents before the annual training requirement is prepared (SOP.0003 5.3.1).",
                        "TRAINING_MATRIX_LIST", (UUID) row.get("department_id"), "matrix-review:" + owner + ":" + today.getYear() + "-" + today.get(java.time.temporal.IsoFields.WEEK_OF_WEEK_BASED_YEAR), null, null,
                        Map.of("titleVi", "Đào tạo: ma trận đến hạn rà soát",
                                "messageVi", "Ma trận đào tạo hiệu lực (phiên bản " + row.get("version_no") + ") không thay đổi từ ngày " + since + ". Hãy rà soát ma trận theo bản mô tả công việc và các tài liệu mới trước khi lập yêu cầu đào tạo hằng năm (SOP.0003 5.3.1)."));
                count++;
            }
        }
        return count;
    }

    /**
     * DC-DUTY-REMINDERS-2026-12-01 (owner decision): the periodic training of a document is requested after its periodic review is done, and the review is done when Document Control records it
     * (SOP.0001 5.3.6; the review date used to be guessed from the valid-until date, which moves on when the review is recorded). The day after the Officer records a review without change of a document that
     * requires training, the people who may prepare requirements (Quality Assurance) are told once for the review, with the last day of the month as the due day (SOP.0003 5.3.2);
     * in the last three days of the month those that are still in no approved periodic requirement of the year are named again.
     */
    private int periodicRequirementReminders(LocalDate today) {
        LocalDate last = today.withDayOfMonth(today.lengthOfMonth());
        LocalDate first = today.withDayOfMonth(1);
        int count = 0;
        // every active account is checked for the permission: once for the pass, not once for each document
        java.util.function.Supplier<List<UserAccount>> preparers = once(() -> recipients.holdersAnywhere("training.requirement.prepare"));
        // 1. each review that was just recorded, once
        for (Map<String, Object> row : jdbc.queryForList("""
            select pr.id as review_id, pr.reviewed_on, x.id as document_id, x.document_number, x.department_id, d.name
              from document_periodic_reviews pr join documents x on x.id = pr.document_id join departments d on d.id = x.department_id
                   join document_revisions r on r.document_id = x.id and r.status_code = 'EFFECTIVE' and r.requires_training
             where pr.outcome = 'NO_CHANGE' and pr.recorded_at > now() - interval '31 days'
               and not exists (select 1 from training_requirement_lines l join training_requirements q on q.id = l.requirement_id
                                where l.document_id = x.id and q.kind = 'SOP_PERIODIC' and q.year = extract(year from pr.reviewed_on)::int and q.status = 'EFFECTIVE')
            """)) {
            LocalDate reviewed = ((java.sql.Date) row.get("reviewed_on")).toLocalDate();
            LocalDate dueBy = reviewed.withDayOfMonth(reviewed.lengthOfMonth());
            for (UserAccount person : preparers.get()) {
                notifier.sendKeyed("TRAINING_PERIODIC_REQUIREMENT_DUE", person, null, "Training: review done",
                        "The periodic review of " + row.get("document_number") + " was recorded on " + com.eqms.util.DateTimeFormatUtils.formatDate(reviewed) + " without change. Request its periodic training in a periodic requirement of "
                                + "the plant, prepared and approved by " + com.eqms.util.DateTimeFormatUtils.formatDate(dueBy) + " (SOP.0003 5.3.2).",
                        "TRAINING_REQUIREMENT_LIST", (UUID) row.get("department_id"), "review-done:" + row.get("review_id") + ":" + person.getId(), null, null,
                        Map.of("documentNumber", String.valueOf(row.get("document_number")),
                                "titleVi", "Đào tạo: đã rà soát định kỳ",
                                "messageVi", "Rà soát định kỳ " + row.get("document_number") + " được ghi nhận ngày " + com.eqms.util.DateTimeFormatUtils.formatDate(reviewed)
                                        + " không thay đổi. Hãy đề nghị đào tạo định kỳ trong yêu cầu đào tạo định kỳ của nhà máy, lập và duyệt trước " + com.eqms.util.DateTimeFormatUtils.formatDate(dueBy) + " (SOP.0003 5.3.2)."));
                count++;
            }
        }
        if (today.isBefore(last.minusDays(2))) return count;
        Map<String, Object> open = jdbc.queryForMap("""
            select count(distinct x.id) as n, string_agg(distinct x.document_number, ', ') as numbers
              from document_periodic_reviews pr join documents x on x.id = pr.document_id
                   join document_revisions r on r.document_id = x.id and r.status_code = 'EFFECTIVE' and r.requires_training
             where pr.outcome = 'NO_CHANGE' and pr.reviewed_on between ? and ?
               and not exists (select 1 from training_requirement_lines l join training_requirements q on q.id = l.requirement_id
                                where l.document_id = x.id and q.kind = 'SOP_PERIODIC' and q.year = ? and q.status = 'EFFECTIVE')
            """, java.sql.Date.valueOf(first), java.sql.Date.valueOf(last), today.getYear());
        if (((Number) open.get("n")).intValue() == 0) return count;
        String stage = today.equals(last) ? "last" : "soon";
        for (UserAccount person : preparers.get()) {
            notifier.sendKeyed("TRAINING_PERIODIC_REQUIREMENT_DUE", person, null, "Training: request missing",
                    open.get("n") + " document(s) had their periodic review recorded this month and are in no approved periodic training requirement: " + open.get("numbers")
                            + ". The requirement is due by " + last + " (SOP.0003 5.3.2).",
                    "TRAINING_REQUIREMENT_LIST", null, "req-periodic:" + first.getYear() + "-" + first.getMonthValue() + ":" + stage, null, null,
                    Map.of("titleVi", "Đào tạo: chưa đề nghị đào tạo",
                            "messageVi", open.get("n") + " tài liệu đã ghi nhận rà soát định kỳ trong tháng này nhưng chưa nằm trong yêu cầu đào tạo định kỳ nào được duyệt: " + open.get("numbers")
                                    + ". Yêu cầu cần hoàn tất trước " + com.eqms.util.DateTimeFormatUtils.formatDate(last) + " (SOP.0003 5.3.2)."));
            count++;
        }
        return count;
    }

    /** SOP.0003 5.3.1 (TR-28): once a week, the people who manage the matrix of a department are reminded of the documents whose impact on the matrix is not assessed or not yet in the matrix. */
    private int impactReminders(LocalDate today) {
        if (today.getDayOfWeek() != java.time.DayOfWeek.MONDAY) return 0;
        int count = 0;
        for (Map<String, Object> row : impacts.waitingByDepartment()) {
            // the Department Head, who builds the matrix, and the people who may assess when the head cannot (owner decision 2026-11-28)
            for (UserAccount person : recipients.impactAssessors((UUID) row.get("department_id"))) {
                notifier.sendKeyed("TRAINING_IMPACT_WAITING", person, null, "Training: matrix to update",
                        row.get("pending") + " new or revised document(s) of " + row.get("name") + " have no impact assessment and " + row.get("update_pending")
                                + " need the matrix to be updated (SOP.0003 5.3.1).", "TRAINING_DOCUMENT_IMPACT_ASSESSMENT", (UUID) row.get("department_id"), "impact:" + row.get("department_id") + ":" + weekOf(today), null, null, TrainingVi.of("Đào tạo: ma trận cần cập nhật", row.get("pending") + " tài liệu mới hoặc sửa đổi của " + row.get("name") + " chưa được đánh giá tác động và " + row.get("update_pending") + " tài liệu cần cập nhật ma trận (SOP.0003 5.3.1)."));
                count++;
            }
        }
        return count;
    }

    /**
     * Training reviews (SOP.0003 5.3.11). A review whose items are all settled waits for the person chosen to close it: once it has waited as many days as Training Properties says,
     * that person is reminded every week (a review opened before the choice existed reminds the people of the department who may close it). A review that still has items to do after
     * the other number of days reminds the person who opened it. Only the people concerned are reminded.
     */
    private int reviewReminders(LocalDate today) {
        Map<String, Object> settings = jdbc.queryForMap("select review_ready_reminder_days as ready, review_open_reminder_days as open from training_settings where id = 1");
        int readyDays = ((Number) settings.get("ready")).intValue();
        int openDays = ((Number) settings.get("open")).intValue();
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select r.id, r.review_no, u.id as person_id, u.full_name, a.assignee_user_id,
                   coalesce((select d.id from departments d where lower(trim(d.name)) = lower(trim(u.department)) limit 1),
                            (select hr.department_id from training_person_positions hp join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id = u.id where hp.person_user_id = u.id and hp.valid_to is null limit 1)) as department_id
              from training_personnel_reviews r join app_users u on u.id = r.person_user_id
              left join training_approval_assignments a on a.object_type = 'TRAINING_PERSONNEL_REVIEW' and a.object_id = r.id and a.step_code = 'REVIEW_CLOSE' and a.status = 'PENDING'
             where r.status = 'OPEN'
               and not exists (select 1 from training_personnel_review_items i where i.review_id = r.id and training_review_item_state(i.review_id, i.item_code) = 'PENDING')
               and coalesce((select max(i.done_at) from training_personnel_review_items i where i.review_id = r.id), r.created_at) < now() - make_interval(days => ?)
            """, readyDays)) {
            List<UserAccount> who = new java.util.ArrayList<>();
            if (row.get("assignee_user_id") != null) users.findById((UUID) row.get("assignee_user_id")).ifPresent(who::add);
            else for (UserAccount holder : recipients.holders("training.job_assignment.manage", (UUID) row.get("department_id"))) if (!holder.getId().equals(row.get("person_id"))) who.add(holder);
            for (UserAccount person : who) {
                notifier.sendKeyed("TRAINING_REVIEW_CLOSE_DUE", person, null, "Training: close the review",
                        "Every item of the training review " + row.get("review_no") + " of " + row.get("full_name") + " is settled and it has been waiting for more than " + readyDays + " day(s). Please check it and sign to close it.",
                        "TRAINING_PERSONNEL_REVIEW", (UUID) row.get("id"), "review-ready-due:" + row.get("id") + ":" + person.getId() + ":" + weekOf(today), null, null, TrainingVi.of("Đào tạo: đề nghị đóng rà soát", "Mọi mục của rà soát đào tạo " + row.get("review_no") + " của " + row.get("full_name") + " đã xong và đã chờ hơn " + readyDays + " ngày. Đề nghị kiểm tra và ký để đóng."));
                count++;
            }
        }
        for (Map<String, Object> row : jdbc.queryForList("""
            select r.id, r.review_no, r.created_by, u.full_name from training_personnel_reviews r join app_users u on u.id = r.person_user_id
             where r.status = 'OPEN' and r.created_at < now() - make_interval(days => ?)
               and exists (select 1 from training_personnel_review_items i where i.review_id = r.id and training_review_item_state(i.review_id, i.item_code) = 'PENDING')
            """, openDays)) {
            UserAccount opener = row.get("created_by") == null ? null : users.findById((UUID) row.get("created_by")).orElse(null);
            if (opener == null) continue;
            notifier.sendKeyed("TRAINING_REVIEW_OPEN_DUE", opener, null, "Training: review unfinished",
                    "The training review " + row.get("review_no") + " of " + row.get("full_name") + " has been open for more than " + openDays + " day(s) and still has items to do.",
                    "TRAINING_PERSONNEL_REVIEW", (UUID) row.get("id"), "review-open-due:" + row.get("id") + ":" + weekOf(today), null, null, TrainingVi.of("Đào tạo: rà soát chưa xong", "Rà soát đào tạo " + row.get("review_no") + " của " + row.get("full_name") + " đã mở hơn " + openDays + " ngày và còn mục phải làm."));
            count++;
        }
        return count;
    }

    /**
     * SOP.0003 5.3.7: the results go to QA within the days of Training Properties, counted from the day the last session was held. The morning of the last day the organizer is reminded;
     * after it, once a week while the results have not been sent.
     */
    private int resultsReminders(LocalDate today) {
        Map<String, Object> limit = jdbc.queryForMap("select results_due_days, results_due_day_type from training_settings where id = 1");
        int days = ((Number) limit.get("results_due_days")).intValue();
        String dayType = String.valueOf(limit.get("results_due_day_type"));
        String week = today.get(IsoFields.WEEK_BASED_YEAR) + "-W" + today.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.created_by, max(s.held_on) as held_on
              from training_activities a join training_sessions s on s.activity_id = a.id and s.status = 'PLANNED' and s.held_on is not null
             where a.status = 'IN_PROGRESS' and a.created_by is not null
             group by a.id, a.training_number, training_activity_topics(a.id), a.created_by
            """)) {
            // the due day counts only the working days of the setting (SOP.0003 5.3.7)
            LocalDate dueOn = TrainingWorkingDays.add(((java.sql.Date) row.get("held_on")).toLocalDate(), days, dayType);
            if (dueOn.isAfter(today)) continue;
            row.put("due_on", java.sql.Date.valueOf(dueOn));
            UserAccount organizer = users.findById((UUID) row.get("created_by")).orElse(null);
            if (organizer == null) continue;
            boolean dueToday = today.equals(dueOn);
            notifier.sendKeyed(dueToday ? "TRAINING_RESULTS_DUE_TODAY" : "TRAINING_RESULTS_LATE", organizer, null,
                    dueToday ? "Training: send the results to QA today" : "Training: the results for QA are late",
                    "The results of " + row.get("training_number") + " (" + row.get("training_topics") + ") " + (dueToday ? "are due to QA today" : "were due to QA on " + com.eqms.util.DateTimeFormatUtils.display(row.get("due_on")) + " and have not been sent")
                            + " (SOP.0003 5.3.7).",
                    "TRAINING_ACTIVITY", (UUID) row.get("id"), dueToday ? "results-due:" + row.get("id") + ":" + today : "results-late:" + row.get("id") + ":" + week, null, null, TrainingVi.of(dueToday ? "Đào tạo: gửi kết quả cho QA trong hôm nay" : "Đào tạo: trễ gửi kết quả cho QA", "Kết quả của " + row.get("training_number") + " (" + row.get("training_topics") + ") " + (dueToday ? "phải gửi QA trong hôm nay" : "phải gửi QA ngày " + com.eqms.util.DateTimeFormatUtils.display(row.get("due_on")) + " nhưng chưa được gửi") + " (SOP.0003 5.3.7)."));
            count++;
        }
        return count;
    }

    /**
     * A session whose day has passed and that nobody has opened: no attendance is recorded, so the day it was held is empty and the reminders that follow from it (the list for QA, the results for QA) never start.
     * The organizer and the trainer of the session are reminded the next morning and then once a week until the attendance is recorded or the session is cancelled or postponed (owner decision 17/12/2026,
     * Chapter 4 of EU-GMP: a record is made when the action is done). A self-reading has no roll-call, so it is left out.
     */
    private int attendanceNotRecorded(LocalDate today) {
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select s.id as session_id, s.session_no, s.scheduled_on, s.trainer_user_id, a.id as activity_id, a.training_number, training_activity_topics(a.id) as training_topics, a.created_by
              from training_sessions s join training_activities a on a.id = s.activity_id
             where a.status in ('NOTIFIED', 'IN_PROGRESS') and s.status = 'PLANNED' and s.held_on is null and s.scheduled_on < ? and coalesce(s.method, '') <> 'SELF_READING'
               and exists (select 1 from training_participants p where p.session_id = s.id and p.state = 'INVITED')
            """, java.sql.Date.valueOf(today))) {
            Set<UUID> recipients = new java.util.LinkedHashSet<>();
            if (row.get("created_by") != null) recipients.add((UUID) row.get("created_by"));
            if (row.get("trainer_user_id") != null) recipients.add((UUID) row.get("trainer_user_id"));
            for (UUID id : recipients) {
                UserAccount recipient = users.findById(id).orElse(null);
                if (recipient == null || recipient.getStatus() != UserStatus.Active) continue;
                String day = com.eqms.util.DateTimeFormatUtils.display(row.get("scheduled_on"));
                notifier.sendKeyed("TRAINING_ATTENDANCE_NOT_RECORDED", recipient, null, "Training: record the attendance",
                        "Session " + row.get("session_no") + " of " + row.get("training_number") + " (" + row.get("training_topics") + ") was planned for " + day + " and no attendance is recorded yet. Open the training and record who attended.",
                        "TRAINING_ACTIVITY", (UUID) row.get("activity_id"), "attendance-missing:" + row.get("session_id") + ":" + id + ":" + weekOf(today), null, null,
                        TrainingVi.of("Đào tạo: ghi điểm danh", "Buổi " + row.get("session_no") + " của " + row.get("training_number") + " (" + row.get("training_topics") + ") được lên lịch ngày " + day + " nhưng chưa có điểm danh. Hãy mở đợt đào tạo và ghi ai đã tham dự."));
                count++;
            }
        }
        return count;
    }

    /** A training whose results have waited for QA for more than three days: the people who may confirm it are reminded once a week (the step has no named person). */
    private int confirmationReminders(LocalDate today) {
        int count = 0;
        for (Map<String, Object> row : jdbc.queryForList("""
            select a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.organizer_department_id, a.list_prepared_by
              from training_activities a
             where a.status = 'PENDING_QA_CONFIRMATION'
               and (select max(e.occurred_at) from training_events e where e.activity_id = a.id and e.event_type = 'PENDING_QA_CONFIRMATION') < now() - interval '3 days'
            """)) {
            Set<UUID> apart = row.get("list_prepared_by") == null ? Set.of() : Set.of((UUID) row.get("list_prepared_by"));
            for (UserAccount confirmer : approvals.eligibleUsers("ACTIVITY_COMPLETE", (UUID) row.get("organizer_department_id"), apart)) {
                notifier.sendKeyed("TRAINING_QA_CONFIRM_WAITING", confirmer, null, "Training: results are waiting for QA",
                        "The results of " + row.get("training_number") + " (" + row.get("training_topics") + ") have been waiting for QA to confirm for more than three days.",
                        "TRAINING_ACTIVITY", (UUID) row.get("id"), "qa-confirm-waiting:" + row.get("id") + ":" + confirmer.getId() + ":" + weekOf(today), null, null, TrainingVi.of("Đào tạo: kết quả chờ QA", "Kết quả của " + row.get("training_number") + " (" + row.get("training_topics") + ") đã chờ QA xác nhận hơn ba ngày."));
                count++;
            }
        }
        return count;
    }
}
