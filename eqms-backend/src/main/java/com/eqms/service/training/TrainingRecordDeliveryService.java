package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The personal training record of each employee (SOP.0003 5.3.10, option B of the owner, 2026-11-30): the soft file (APD.0014) goes to the head of the unit when the record changes,
 * and the print of the year is recorded. A delivery is a row in training_record_deliveries; nothing here changes a training record.
 */
@Service
public class TrainingRecordDeliveryService {
    private static final Logger log = LoggerFactory.getLogger(TrainingRecordDeliveryService.class);
    /** The most people sent in one run: the rest follow on the next day, so that one run cannot flood the mail server. */
    static final int MAX_PER_RUN = 200;

    private final JdbcTemplate jdbc;
    private final UserAccountRepository users;
    private final TrainingRecordExportService exports;
    private final TrainingNotifier notifier;
    private final AuditTrailService audit;
    private final TrainingAccess access;

    public TrainingRecordDeliveryService(JdbcTemplate jdbc, UserAccountRepository users, TrainingRecordExportService exports, TrainingNotifier notifier, AuditTrailService audit, TrainingAccess access) {
        this.access = access;
        this.jdbc = jdbc;
        this.users = users;
        this.exports = exports;
        this.notifier = notifier;
        this.audit = audit;
    }

    /** Every morning, after the reminders: the records that changed since the last file are sent to the head of the unit of each person. */
    @Scheduled(cron = "0 15 7 * * *", zone = "Asia/Ho_Chi_Minh")
    public void scheduledSend() {
        try {
            sendChangedRecords();
        } catch (Exception failure) {
            log.error("Sending the personal training records failed", failure);
        }
    }

    /** The people whose record has a newer entry than the last file sent. Public so that it can be run by hand and tested. Returns the number of files sent. */
    public int sendChangedRecords() {
        Boolean enabled = jdbc.queryForObject("select record_email_to_head from training_settings where id = 1", Boolean.class);
        if (!Boolean.TRUE.equals(enabled)) return 0;
        List<Map<String, Object>> changed = jdbc.queryForList("""
            select r.person_user_id, max(r.created_at) as newest
              from training_records r
             group by r.person_user_id
            having max(r.created_at) > coalesce((select max(d.records_through) from training_record_deliveries d where d.person_user_id = r.person_user_id and d.kind = 'EMAILED'), '-infinity'::timestamptz)
             order by max(r.created_at) limit ?
            """, MAX_PER_RUN);
        int sent = 0;
        for (Map<String, Object> row : changed) {
            UUID personId = (UUID) row.get("person_user_id");
            OffsetDateTime newest = row.get("newest") instanceof java.sql.Timestamp ts ? ts.toInstant().atOffset(java.time.ZoneOffset.UTC) : (OffsetDateTime) row.get("newest");
            try {
                if (sendOne(personId, newest)) sent++;
            } catch (Exception failure) {
                log.warn("The training record of {} was not sent to the head of the unit: {}", personId, failure.getMessage());
            }
        }
        return sent;
    }

    private boolean sendOne(UUID personId, OffsetDateTime newest) throws Exception {
        UserAccount person = users.findById(personId).orElse(null);
        if (person == null || person.getStatus() != UserStatus.Active) {
            markDone(personId, newest, null, "Not sent: the person is not an active employee");
            return false;
        }
        UserAccount head = headOf(person);
        if (head == null || head.getEmail() == null || head.getEmail().isBlank() || head.getId().equals(person.getId())) {
            markDone(personId, newest, null, "Not sent: the unit has no head with an e-mail address");
            return false;
        }
        byte[] file = exports.renderPersonal(person, null, null, OffsetDateTime.now(), LocalDate.now(TrainingNumberService.ZONE));
        String name = "APD.0014-" + (person.getEmployeeCode() == null || person.getEmployeeCode().isBlank() ? person.getUsername() : person.getEmployeeCode()) + ".docx";
        String subject = "Training record updated: " + person.getFullName();
        String body = "The personal training record (APD.0014) of " + person.getFullName() + " was updated. The file is attached (SOP.0003 5.3.10).";
        // the notifier writes the sentence in the language of the reader (the Vietnamese wording of the event) and attaches the file; the key makes it once for each change
        notifier.sendKeyed("TRAINING_RECORD_UPDATED", head, null, subject, body, "TRAINING_RECORD", personId, "record-updated:" + personId + ":" + newest.toInstant().toEpochMilli(), name, file,
                Map.of("personName", person.getFullName()));
        markDone(personId, newest, head.getId(), "Sent to " + head.getFullName());
        audit.logSystem("TRAINING_RECORD", person.getFullName(), personId, "TRAINING_RECORD_EMAILED", null, null, "The personal training record was e-mailed to the head of the unit, " + head.getFullName());
        return true;
    }

    private UserAccount headOf(UserAccount person) {
        if (person.getDepartment() == null) return null;
        List<UUID> heads = jdbc.queryForList("select department_head_id from departments where lower(trim(name)) = lower(trim(?)) and department_head_id is not null", UUID.class, person.getDepartment());
        return heads.isEmpty() ? null : users.findById(heads.getFirst()).orElse(null);
    }

    private void markDone(UUID personId, OffsetDateTime newest, UUID sentTo, String note) {
        jdbc.update("insert into training_record_deliveries(id, person_user_id, kind, records_through, sent_to_user_id, note) values (?,?,?,?,?,?)",
                UUID.randomUUID(), personId, "EMAILED", newest, sentTo, note);
    }

    /** QA sends the changed records now, without waiting for the morning run (SOP.0003 5.3.10). */
    public Map<String, Object> sendNow(UserAccount actor) {
        access.require(actor, "training.record.export");
        return Map.of("sent", sendChangedRecords());
    }

    /**
     * The list of what was printed or e-mailed (SOP.0003 5.3.10), one page, searched, filtered and sorted by the server: only the people of the departments the actor may see
     * (all of them with the scope of all departments). `kind` is PRINTED or EMAILED; `year` is the year of a print.
     */
    public Map<String, Object> page(UserAccount actor, String search, String kind, Integer year, String sortBy, String sortDirection, int page, int limit) {
        access.require(actor, "training.record.export");
        StringBuilder where = new StringBuilder(" where true");
        List<Object> args = new java.util.ArrayList<>();
        if (!access.allDepartments(actor)) {
            where.append(" and lower(trim(coalesce(u.department,''))) = lower(trim(?))");
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
        }
        if ("PRINTED".equals(kind) || "EMAILED".equals(kind)) { where.append(" and d.kind = ?"); args.add(kind); }
        if (year != null) { where.append(" and d.record_year = ?"); args.add(year); }
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code,'')) like eqms_fold(?) escape '\\'"
                    + " or eqms_fold(coalesce(u.department,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(h.full_name,'')) like eqms_fold(?) escape '\\')");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        String column = switch (sortBy == null ? "doneAt" : sortBy) {
            case "person" -> "u.full_name";
            case "department" -> "u.department";
            case "kind" -> "d.kind";
            case "year" -> "d.record_year";
            case "sentTo" -> "h.full_name";
            case "recordsThrough" -> "d.records_through";
            default -> "d.done_at";
        };
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        String from = " from training_record_deliveries d join app_users u on u.id = d.person_user_id left join app_users h on h.id = d.sent_to_user_id left join app_users b on b.id = d.done_by";
        Long total = jdbc.queryForObject("select count(*)" + from + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        List<Object> pageArgs = new java.util.ArrayList<>(args);
        pageArgs.add(safeLimit);
        pageArgs.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select d.id, d.person_user_id, u.full_name as person_name, u.employee_code, u.department, d.kind, d.record_year, d.records_through, d.done_at, d.note,"
                + " h.full_name as sent_to_name, b.full_name as done_by_name" + from + where + " order by " + column + " " + direction + " nulls last, d.done_at desc, d.id limit ? offset ?", pageArgs.toArray());
        for (Map<String, Object> row : rows) {
            row.put("records_through", row.get("records_through") == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(row.get("records_through")));
            row.put("done_at", com.eqms.util.DateTimeFormatUtils.formatDateTime(row.get("done_at")));
        }
        long count = total == null ? 0 : total;
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** The batch print of a department and year was downloaded: the record of every person in it counts as printed for that year. */
    public void markPrinted(UUID actorId, UUID batchId, String departmentName, int year) {
        jdbc.update("""
            insert into training_record_deliveries(id, person_user_id, kind, record_year, done_by, batch_id, note)
            select gen_random_uuid(), u.id, 'PRINTED', ?, ?, ?, 'Batch print of ' || ? || ' ' || ?
              from app_users u where """ + TrainingPeople.IN_DEPARTMENT_NAMED + " and exists (select 1 from training_records r where r.person_user_id = u.id and r.completed_on <= ?)", year, actorId, batchId, departmentName, year, departmentName, departmentName, java.sql.Date.valueOf(LocalDate.of(year, 12, 31)));
    }
}
