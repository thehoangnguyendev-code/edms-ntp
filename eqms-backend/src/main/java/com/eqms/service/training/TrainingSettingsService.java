package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * The settings of Training Management in one row (SDS-TR-001 section 4.1): the pass mark, the days to train on a new document, the days to send results,
 * the retention after leaving, and the switch of the link with Document Control. A change needs the version that was read, is checked
 * against the limits of the SOP, and is recorded in the Audit Trail with what changed.
 */
@Service
public class TrainingSettingsService {
    private static final UUID AUDIT_ID = UUID.nameUUIDFromBytes("TRAINING_SETTINGS".getBytes(java.nio.charset.StandardCharsets.UTF_8));

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final AuditTrailService audit;

    public TrainingSettingsService(JdbcTemplate jdbc, TrainingAccess access, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    public record SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault,
                                Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                                Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays,
                                Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                                Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays,
                                Map<String, String> downloadFileNames, String trainingNumberEntryMode, UUID hrDepartmentId, UUID qaDepartmentId, Boolean unitDepartmentsSent,
                                Integer recordPrintReminderMonth, Boolean recordEmailToHead, List<UUID> venueContactUserIds, Integer retrainingLimit) {
        /** Without the number of retrainings after which the head and QA are told: it stays as it is. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays, Map<String, String> downloadFileNames,
                             String trainingNumberEntryMode, UUID hrDepartmentId, UUID qaDepartmentId, Boolean unitDepartmentsSent, Integer recordPrintReminderMonth, Boolean recordEmailToHead, List<UUID> venueContactUserIds) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays,
                    downloadFileNames, trainingNumberEntryMode, hrDepartmentId, qaDepartmentId, unitDepartmentsSent, recordPrintReminderMonth, recordEmailToHead, venueContactUserIds, null);
        }
        /** Without the people who prepare the training room (SOP.0003 5.3.6): they stay as they are. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays, Map<String, String> downloadFileNames,
                             String trainingNumberEntryMode, UUID hrDepartmentId, UUID qaDepartmentId, Boolean unitDepartmentsSent, Integer recordPrintReminderMonth, Boolean recordEmailToHead) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays,
                    downloadFileNames, trainingNumberEntryMode, hrDepartmentId, qaDepartmentId, unitDepartmentsSent, recordPrintReminderMonth, recordEmailToHead, null);
        }
        /** Without the two settings of the personal training record (SOP.0003 5.3.10): they stay as they are. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays, Map<String, String> downloadFileNames,
                             String trainingNumberEntryMode, UUID hrDepartmentId, UUID qaDepartmentId, Boolean unitDepartmentsSent) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays,
                    downloadFileNames, trainingNumberEntryMode, hrDepartmentId, qaDepartmentId, unitDepartmentsSent, null, null);
        }
        /** Without the departments of the training units: they stay as they are. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays, Map<String, String> downloadFileNames, String trainingNumberEntryMode) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays, downloadFileNames, trainingNumberEntryMode, null, null, null);
        }
        /** Without the way the Training Number is given: it stays as it is. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays, Map<String, String> downloadFileNames) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays, downloadFileNames, null, null, null, null);
        }

        /** Without the patterns of the file names: they stay as they are. */
        public SettingsWrite(Integer version, Integer passPercent, Integer documentTrainingDaysDefault, Integer annualRequirementDueMonth, Integer annualRequirementDueDay, Integer absenceRetrainMonths,
                             Integer retentionYearsAfterLeaving, Integer reviewReadyReminderDays, Integer reviewOpenReminderDays, Integer resultsDueDays, String reason, String resultsDueDayType, Integer initialTrainingDays,
                             Boolean warnScheduledAfterDue, Integer selfReadingReminderFirstDays, Integer selfReadingReminderSecondDays, Integer makeupReminderDays) {
            this(version, passPercent, documentTrainingDaysDefault, annualRequirementDueMonth, annualRequirementDueDay, absenceRetrainMonths, retentionYearsAfterLeaving, reviewReadyReminderDays,
                    reviewOpenReminderDays, resultsDueDays, reason, resultsDueDayType, initialTrainingDays, warnScheduledAfterDue, selfReadingReminderFirstDays, selfReadingReminderSecondDays, makeupReminderDays, null, null, null, null, null);
        }
    }

    /** How a Training Number is given: "AUTO" (the system issues it, the default) or "MANUAL" (the person creating the document types it). */
    @Transactional(readOnly = true)
    public String trainingNumberEntryMode() {
        List<String> rows = jdbc.queryForList("select training_number_entry_mode from training_settings where id=1", String.class);
        return !rows.isEmpty() && "MANUAL".equals(rows.getFirst()) ? "MANUAL" : "AUTO";
    }

    /** The Administrator raises the counter of the Training Numbers of a department and year to the last serial of the paper log (go-live). */
    public record NumberCounterRaise(UUID departmentId, Integer year, Integer lastSerial, String reason) {}

    /**
     * The counters of the Training Numbers: for each department and year, the last serial that was issued (or reserved from a paper log) and the number that comes next. Server side paging.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> numberCounters(UserAccount actor, int page, int limit) {
        access.require(actor, "training.settings.view", "training.settings.manage");
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from training_number_sequences", Long.class);
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList("""
            select s.department_id, d.name as department_name, d.code as department_code, s.year, s.last_serial
              from training_number_sequences s join departments d on d.id = s.department_id
             order by s.year desc, d.name limit ? offset ?
            """, safeLimit, (safePage - 1) * safeLimit));
        for (Map<String, Object> row : rows) {
            row.put("nextNumber", TrainingNumberService.format(String.valueOf(row.get("departmentCode")).trim(), ((Number) row.get("year")).intValue(), ((Number) row.get("lastSerial")).intValue() + 1));
        }
        long count = total == null ? 0 : total;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", rows);
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** Only raises: a counter that goes down could issue a number twice. A reason is required and the change is in the Audit Trail. */
    @Transactional
    public Map<String, Object> raiseNumberCounter(UserAccount actor, NumberCounterRaise request) {
        access.require(actor, "training.settings.manage");
        if (request == null || request.departmentId() == null || request.year() == null || request.lastSerial() == null) throw new IllegalArgumentException("TRAINING_NUMBER_COUNTER_INCOMPLETE");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        int thisYear = LocalDate.now(TrainingNumberService.ZONE).getYear();
        if (request.year() < 2000 || request.year() > thisYear + 1) throw new IllegalArgumentException("TRAINING_NUMBER_COUNTER_YEAR_INVALID");
        if (request.lastSerial() < 1 || request.lastSerial() > 999999) throw new IllegalArgumentException("TRAINING_NUMBER_COUNTER_SERIAL_INVALID");
        List<Map<String, Object>> department = jdbc.queryForList("select name, code from departments where id = ?", request.departmentId());
        if (department.isEmpty()) throw new IllegalArgumentException("TRAINING_DEPARTMENT_NOT_FOUND");
        String code = String.valueOf(department.getFirst().get("code")).trim();
        if (!code.matches("[A-Za-z0-9]{1,40}")) throw new IllegalArgumentException("TRAINING_DEPARTMENT_CODE_INVALID");
        List<Integer> before = jdbc.queryForList("select last_serial from training_number_sequences where department_id = ? and year = ?", Integer.class, request.departmentId(), request.year());
        Integer changed = jdbc.queryForObject("""
            with up as (
              insert into training_number_sequences(department_id, year, last_serial) values (?, ?, ?)
              on conflict (department_id, year) do update set last_serial = excluded.last_serial where training_number_sequences.last_serial < excluded.last_serial
              returning last_serial)
            select count(*) from up
            """, Integer.class, request.departmentId(), request.year(), request.lastSerial());
        if (changed == null || changed == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_NUMBER_COUNTER_CAN_ONLY_RISE");
        audit.logAs(actor, "TRAINING_SETTINGS", "Training Number Counter " + code + " " + request.year(), AUDIT_ID, "TRAINING_NUMBER_COUNTER_RAISED", null, null,
                "Counter of " + department.getFirst().get("name") + " " + request.year() + " raised from " + (before.isEmpty() ? "none" : before.getFirst()) + " to " + request.lastSerial()
                        + ". Next number: " + TrainingNumberService.format(code.toUpperCase(java.util.Locale.ROOT), request.year(), request.lastSerial() + 1) + ". Reason: " + request.reason().trim(),
                com.eqms.util.AuditChanges.with("Reason", request.reason(), com.eqms.util.AuditChanges.of("Last Serial Used (" + code + " " + request.year() + ")",before.isEmpty() ? null : before.getFirst(),request.lastSerial())));
        return numberCounters(actor, 1, 10);
    }

    // ---- values used by other services (no permission: they run for the person who triggered the work) ----

    public boolean warnScheduledAfterDue() { return bool("warn_scheduled_after_due", true); }
    /** The departments that stand for the HR and QA training units (SOP.0003 5.1.1); null when not chosen. */
    public UUID hrDepartmentId() { return departmentSetting("hr_department_id"); }
    public UUID qaDepartmentId() { return departmentSetting("qa_department_id"); }

    private UUID departmentSetting(String column) {
        return jdbc.queryForList("select " + column + " from training_settings where id = 1", UUID.class).stream().filter(java.util.Objects::nonNull).findFirst().orElse(null);
    }
    public int passPercent() { return intValue("pass_percent", 70); }
    public int documentTrainingDaysDefault() { return intValue("document_training_days_default", 10); }

    private int intValue(String column, int fallback) {
        List<Integer> rows = jdbc.queryForList("select " + column + " from training_settings where id=1", Integer.class);
        return rows.isEmpty() || rows.getFirst() == null ? fallback : rows.getFirst();
    }

    private boolean bool(String column, boolean fallback) {
        List<Boolean> rows = jdbc.queryForList("select " + column + " from training_settings where id=1", Boolean.class);
        return rows.isEmpty() || rows.getFirst() == null ? fallback : rows.getFirst();
    }

    // ---- the screen ----

    public Map<String, Object> get(UserAccount actor) {
        access.require(actor, "training.settings.view", "training.settings.manage");
        return read();
    }

    private Map<String, Object> read() {
        var row = jdbc.queryForMap("""
            select pass_percent, document_training_days_default, annual_requirement_due_month, annual_requirement_due_day,
                   absence_retrain_months, retention_years_after_leaving, review_ready_reminder_days, review_open_reminder_days, results_due_days, results_due_day_type, initial_training_days, warn_scheduled_after_due, self_reading_reminder_first_days, self_reading_reminder_second_days, makeup_reminder_days, training_number_entry_mode, hr_department_id, qa_department_id, record_print_reminder_month, record_email_to_head, retraining_limit, version, updated_at
              from training_settings where id=1
            """);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("passPercent", row.get("pass_percent"));
        result.put("documentTrainingDaysDefault", row.get("document_training_days_default"));
        result.put("annualRequirementDueMonth", row.get("annual_requirement_due_month"));
        result.put("annualRequirementDueDay", row.get("annual_requirement_due_day"));
        result.put("absenceRetrainMonths", row.get("absence_retrain_months"));
        result.put("retentionYearsAfterLeaving", row.get("retention_years_after_leaving"));
        result.put("reviewReadyReminderDays", row.get("review_ready_reminder_days"));
        result.put("reviewOpenReminderDays", row.get("review_open_reminder_days"));
        result.put("resultsDueDays", row.get("results_due_days"));
        result.put("resultsDueDayType", row.get("results_due_day_type"));
        result.put("initialTrainingDays", row.get("initial_training_days"));
        result.put("warnScheduledAfterDue", row.get("warn_scheduled_after_due"));
        result.put("selfReadingReminderFirstDays", row.get("self_reading_reminder_first_days"));
        result.put("selfReadingReminderSecondDays", row.get("self_reading_reminder_second_days"));
        result.put("makeupReminderDays", row.get("makeup_reminder_days"));
        result.put("trainingNumberEntryMode", row.get("training_number_entry_mode"));
        result.put("hrDepartmentId", row.get("hr_department_id"));
        result.put("qaDepartmentId", row.get("qa_department_id"));
        result.put("recordPrintReminderMonth", row.get("record_print_reminder_month"));
        result.put("recordEmailToHead", row.get("record_email_to_head"));
        result.put("retrainingLimit", row.get("retraining_limit"));
        result.put("venueContacts", jdbc.queryForList("select u.id, u.full_name, u.employee_code from training_venue_contacts c join app_users u on u.id = c.user_id order by u.full_name").stream()
                .map(r -> Map.of("id", String.valueOf(r.get("id")), "fullName", String.valueOf(r.get("full_name")), "employeeCode", r.get("employee_code") == null ? "" : String.valueOf(r.get("employee_code")))).toList());
        result.put("downloadFileNames", new TrainingFileNames(jdbc).describe());
        result.put("version", row.get("version"));
        result.put("updatedAt", row.get("updated_at"));
        return result;
    }

    @Transactional
    public Map<String, Object> update(UserAccount actor, SettingsWrite request) {
        access.require(actor, "training.settings.manage");
        if (request == null) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        if (request.reason() != null && request.reason().length() > 1000) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        var current = jdbc.queryForMap("select * from training_settings where id=1 for update");
        if (!Objects.equals(((Number) current.get("version")).intValue(), request.version())) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SETTINGS_VERSION_CHANGED");

        int pass = pick(request.passPercent(), current, "pass_percent");
        int days = pick(request.documentTrainingDaysDefault(), current, "document_training_days_default");
        int month = pick(request.annualRequirementDueMonth(), current, "annual_requirement_due_month");
        int day = pick(request.annualRequirementDueDay(), current, "annual_requirement_due_day");
        int absence = pick(request.absenceRetrainMonths(), current, "absence_retrain_months");
        int retention = pick(request.retentionYearsAfterLeaving(), current, "retention_years_after_leaving");
        int readyDays = pick(request.reviewReadyReminderDays(), current, "review_ready_reminder_days");
        int openDays = pick(request.reviewOpenReminderDays(), current, "review_open_reminder_days");
        int resultsDays = pick(request.resultsDueDays(), current, "results_due_days");
        int initialDays = pick(request.initialTrainingDays(), current, "initial_training_days");
        int readFirst = pick(request.selfReadingReminderFirstDays(), current, "self_reading_reminder_first_days");
        int readSecond = pick(request.selfReadingReminderSecondDays(), current, "self_reading_reminder_second_days");
        int makeupDays = pick(request.makeupReminderDays(), current, "makeup_reminder_days");
        String dayType = request.resultsDueDayType() == null ? String.valueOf(current.get("results_due_day_type")) : request.resultsDueDayType();
        if (!TrainingWorkingDays.valid(dayType)) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        String currentEntryMode = current.get("training_number_entry_mode") == null ? "AUTO" : String.valueOf(current.get("training_number_entry_mode"));
        String entryMode = request.trainingNumberEntryMode() == null ? currentEntryMode : request.trainingNumberEntryMode();
        if (!"AUTO".equals(entryMode) && !"MANUAL".equals(entryMode)) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        boolean warnAfterDue = request.warnScheduledAfterDue() == null ? Boolean.TRUE.equals(current.get("warn_scheduled_after_due")) : request.warnScheduledAfterDue();
        if (pass < 1 || pass > 100 || days < 1 || days > 365 || absence < 1 || absence > 60) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        if (resultsDays < 1 || resultsDays > 60) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        // the limits of the column (V674): a person counts as a new employee for 1 to 730 days after the start
        if (initialDays < 1 || initialDays > 730) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        if (readyDays < 1 || readyDays > 60 || openDays < 1 || openDays > 365) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        // two different reminders before the due date of a self-reading: the first (more days) and the second (fewer days)
        if (readFirst < 1 || readFirst > 30 || readSecond < 1 || readSecond > 30 || readSecond >= readFirst) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        if (makeupDays < 1 || makeupDays > 365) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        if (month < 1 || month > 12 || day < 1 || day > 31 || day > LocalDate.of(2025, month, 1).lengthOfMonth()) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        // The SOP keeps training records for at least ten years after the employee leaves: a shorter time is refused.
        if (retention < 10) throw new IllegalArgumentException("TRAINING_RETENTION_TOO_SHORT");

        int currentLimit = current.get("retraining_limit") == null ? 2 : ((Number) current.get("retraining_limit")).intValue();
        int retrainingLimit = request.retrainingLimit() == null ? currentLimit : request.retrainingLimit();
        if (retrainingLimit < 0 || retrainingLimit > 10) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");

        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes = new ArrayList<>();
        change(changes, "Pass mark (%)", current.get("pass_percent"), pass);
        change(changes, "Days to train on a new document", current.get("document_training_days_default"), days);
        change(changes, "Annual requirement due month", current.get("annual_requirement_due_month"), month);
        change(changes, "Annual requirement due day", current.get("annual_requirement_due_day"), day);
        change(changes, "Months of absence before retraining", current.get("absence_retrain_months"), absence);
        change(changes, "Years to keep records after leaving", current.get("retention_years_after_leaving"), retention);
        change(changes, "Days before a review that is ready to close is reminded", current.get("review_ready_reminder_days"), readyDays);
        change(changes, "Days before a review with items to do is reminded", current.get("review_open_reminder_days"), openDays);
        change(changes, "Days to finish a training and send the results to QA", current.get("results_due_days"), resultsDays);
        change(changes, "How the days to send the results to QA are counted", current.get("results_due_day_type"), dayType);
        change(changes, "Days a person counts as a new employee", current.get("initial_training_days"), initialDays);
        change(changes, "Warn when a session is scheduled after the due date", Boolean.TRUE.equals(current.get("warn_scheduled_after_due")) ? "on" : "off", warnAfterDue ? "on" : "off");
        change(changes, "Days before the due date of a self-reading for the first reminder", current.get("self_reading_reminder_first_days"), readFirst);
        change(changes, "Days before the due date of a self-reading for the second reminder", current.get("self_reading_reminder_second_days"), readSecond);
        change(changes, "Days after the due date to remind about a person still absent without a make-up training", current.get("makeup_reminder_days"), makeupDays);
        change(changes, "How the Training Number is given", currentEntryMode, entryMode);
        change(changes, "Retrainings after a failed assessment before the head and QA are told", currentLimit, retrainingLimit);
        // the departments that teach the initial training (SOP.0003 5.1): sent together; a department that is not active is refused
        UUID hrDepartment = (UUID) current.get("hr_department_id"), qaDepartment = (UUID) current.get("qa_department_id");
        if (Boolean.TRUE.equals(request.unitDepartmentsSent())) {
            for (UUID chosen : new UUID[] {request.hrDepartmentId(), request.qaDepartmentId()}) {
                if (chosen != null && Boolean.FALSE.equals(jdbc.queryForObject("select exists(select 1 from departments where id = ? and is_active)", Boolean.class, chosen))) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
            }
            change(changes, "Department that teaches the company rules and safety (HR)", departmentName(hrDepartment), departmentName(request.hrDepartmentId()));
            change(changes, "Department that teaches the general principles of GMP (QA)", departmentName(qaDepartment), departmentName(request.qaDepartmentId()));
            hrDepartment = request.hrDepartmentId();
            qaDepartment = request.qaDepartmentId();
        }
        // the personal training record (SOP.0003 5.3.10): the month QA is reminded to print it, and whether a changed record is e-mailed to the head of the unit
        Integer currentPrintMonth = current.get("record_print_reminder_month") == null ? 1 : ((Number) current.get("record_print_reminder_month")).intValue(); // the column defaults to January
        Integer printMonth = request.recordPrintReminderMonth() == null ? currentPrintMonth : request.recordPrintReminderMonth();
        boolean emailToHead = request.recordEmailToHead() == null ? !Boolean.FALSE.equals(current.get("record_email_to_head")) : request.recordEmailToHead();
        if (printMonth == null || printMonth < 1 || printMonth > 12) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
        change(changes, "Month QA is reminded to print the personal training records", currentPrintMonth, printMonth);
        change(changes, "Send a changed personal training record to the head of the unit", !Boolean.FALSE.equals(current.get("record_email_to_head")) ? "on" : "off", emailToHead ? "on" : "off");
        // the patterns of the names of the downloaded files: only the forms that were sent change; an empty pattern brings back the default
        TrainingFileNames names = new TrainingFileNames(jdbc);
        Map<String, String> patterns = new LinkedHashMap<>(names.saved());
        if (request.downloadFileNames() != null) {
            for (Map.Entry<String, String> e : request.downloadFileNames().entrySet()) {
                String key = e.getKey();
                String value = e.getValue() == null ? "" : e.getValue().trim();
                List<String> problems = TrainingFileNames.problems(key, value);
                if (!problems.isEmpty()) throw new IllegalArgumentException("TRAINING_FILE_NAME_PATTERN_INVALID: " + key + ": " + String.join("; ", problems));
                String before = patterns.getOrDefault(key, TrainingFileNames.form(key).defaultPattern());
                if (value.isEmpty()) patterns.remove(key); else patterns.put(key, value);
                String after = patterns.getOrDefault(key, TrainingFileNames.form(key).defaultPattern());
                change(changes, "File name of " + key, before, after);
            }
        }
        // the people who prepare the training room (SOP.0003 5.3.6): the whole list is sent; a person who is added must have an active account
        List<UUID> venueContacts = null;
        if (request.venueContactUserIds() != null) {
            List<UUID> before = jdbc.queryForList("select user_id from training_venue_contacts", UUID.class);
            List<UUID> wanted = request.venueContactUserIds().stream().filter(Objects::nonNull).distinct().toList();
            if (wanted.size() > 20) throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
            if (!new java.util.HashSet<>(before).equals(new java.util.HashSet<>(wanted))) {
                for (UUID person : wanted) {
                    if (!before.contains(person) && Boolean.FALSE.equals(jdbc.queryForObject("select exists(select 1 from app_users where id = ? and status = 'Active')", Boolean.class, person))) {
                        throw new IllegalArgumentException("TRAINING_SETTINGS_INVALID");
                    }
                }
                change(changes, "People who prepare the training room", personNames(before), personNames(wanted));
                venueContacts = wanted;
            }
        }
        if (changes.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SETTINGS_UNCHANGED");
        if (venueContacts != null) {
            jdbc.update("delete from training_venue_contacts");
            for (UUID person : venueContacts) jdbc.update("insert into training_venue_contacts(user_id, added_by) values (?,?)", person, actor.getId());
        }

        jdbc.update("""
            update training_settings set pass_percent=?, document_training_days_default=?, annual_requirement_due_month=?,
              annual_requirement_due_day=?, absence_retrain_months=?, retention_years_after_leaving=?, review_ready_reminder_days=?, review_open_reminder_days=?, results_due_days=?,
              results_due_day_type=?, initial_training_days=?, warn_scheduled_after_due=?, self_reading_reminder_first_days=?, self_reading_reminder_second_days=?, makeup_reminder_days=?, training_number_entry_mode=?, hr_department_id=?, qa_department_id=?, record_print_reminder_month=?, record_email_to_head=?, download_file_names=cast(? as jsonb), retraining_limit=?, version=version+1, updated_by=?, updated_at=now() where id=1
            """, pass, days, month, day, absence, retention, readyDays, openDays, resultsDays, dayType, initialDays, warnAfterDue, readFirst, readSecond, makeupDays, entryMode, hrDepartment, qaDepartment, printMonth, emailToHead, TrainingFileNames.toJson(patterns), retrainingLimit, actor.getId());
        String reason = request.reason() == null ? "" : request.reason().trim();
        audit.logAs(actor, "TRAINING_SETTINGS", "TRAINING_SETTINGS", AUDIT_ID, "TRAINING_SETTINGS_UPDATED", null, null,
                (reason.isEmpty() ? "" : reason + " | ") + changes.stream().map(c -> c.field() + ": " + c.oldValue() + " -> " + c.newValue()).collect(java.util.stream.Collectors.joining("; ")),
                changes);
        return read();
    }

    private String departmentName(UUID id) {
        return id == null ? "none" : jdbc.queryForList("select name from departments where id = ?", String.class, id).stream().findFirst().orElse("unknown");
    }

    private String personNames(List<UUID> ids) {
        if (ids.isEmpty()) return "none";
        return String.join(", ", ids.stream().map(id -> jdbc.queryForList("select full_name from app_users where id = ?", String.class, id).stream().findFirst().orElse("unknown")).sorted().toList());
    }

    private static int pick(Integer requested, Map<String, Object> current, String column) {
        return requested == null ? ((Number) current.get(column)).intValue() : requested;
    }

    private static void change(List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes, String label, Object before, Object after) {
        if (!Objects.equals(String.valueOf(before), String.valueOf(after))) changes.add(com.eqms.util.AuditChanges.of(label, String.valueOf(before), String.valueOf(after)));
    }
}
