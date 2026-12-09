package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.ElectronicSignatureService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Personal training records, "My Training", the Training Number Allocation Log and the correction of a record by voiding (SDS-TR-001 sections 3.1, 4.5, 9.3). A record
 * is only ever written by the completion of an activity; it is never edited. A wrong record is voided with a reason and a signature and stays in the list.
 */
@Service
public class TrainingRecordService {
    private final JdbcTemplate jdbc;
    private final TrainingShadow shadow;
    private final TrainingAccess access;
    private final TrainingStore store;
    private final ElectronicSignatureService signatures;

    public TrainingRecordService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, ElectronicSignatureService signatures, TrainingShadow shadow) {
        this.jdbc = jdbc;
        this.shadow = shadow;
        this.access = access;
        this.store = store;
        this.signatures = signatures;
    }

    private static final String RECORD_SELECT = """
        select r.id, r.record_no, r.person_user_id, r.full_name, r.employee_code, r.department, r.position, r.training_number, r.topic_text, r.document_number,
               r.document_revision, r.completed_on, r.created_at as recorded_at, r.method, r.result, r.source, r.activity_id,
               v.voided_at, v.reason as void_reason, vu.full_name as voided_by_name, pu.avatar as avatar
          from training_records r left join training_record_voids v on v.record_id = r.id left join app_users vu on vu.id = v.voided_by
          left join app_users pu on pu.id = r.person_user_id
        """;

    /** The records of the person who is logged in, never of another person. */
    @Transactional(readOnly = true)
    public Map<String, Object> myRecords(UserAccount actor, String search, String sortDirection, int page, int limit) {
        access.require(actor, "training.self.view");
        return page(" where r.person_user_id = ?", List.of(actor.getId()), search, "r.completed_on", sortDirection, page, limit);
    }

    /**
     * One of my own invitations, for the screen where an employee reads the training and confirms the reading (self-reading, TRAINING-SELFREAD-MANDATORY-2026-10-31, owner choice "own screen for the employee",
     * UAT 2026-10-31). Needs only {@code training.self.view} and is only for the person invited: the activity itself is not opened to the employee (it lists the other people and their results). The answer holds what the
     * employee needs: the training, the document, the links to read, the due date and the person's own line. It changes nothing.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> myParticipation(UserAccount actor, UUID participantId) {
        access.require(actor, "training.self.view");
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select p.id as participant_id, p.state, p.result, p.sign_mode, p.read_confirmed_at, a.id as activity_id, a.training_number, a.status, a.kind, a.due_date,
                   a.document_number, a.document_name, a.revision_number, a.revision_id, training_activity_topics(a.id) as training_topics,
                   s.id as session_id, s.method, s.scheduled_on, s.status as session_status
              from training_participants p join training_activities a on a.id = p.activity_id join training_sessions s on s.id = p.session_id
             where p.id = ? and p.person_user_id = ?
            """, participantId, actor.getId());
        if (rows.isEmpty()) throw new SecurityException(TrainingAccess.DENIED);
        Map<String, Object> out = TrainingRows.camel(rows.getFirst());
        out.put("materials", TrainingRows.camel(jdbc.queryForList("""
            select m.id, m.title, m.link_url, m.original_name from training_materials m where m.activity_id = ? and m.purpose = 'CONTENT' and m.removed_at is null order by m.created_at
            """, rows.getFirst().get("activity_id"))));
        boolean open = Set.of("NOTIFIED", "IN_PROGRESS").contains(String.valueOf(rows.getFirst().get("status")));
        out.put("canConfirmRead", open && "INVITED".equals(rows.getFirst().get("state")) && "SELF_READING".equals(rows.getFirst().get("method")) && "PLANNED".equals(rows.getFirst().get("session_status")));
        return out;
    }

    /** Records of other people: the own department, or all departments with {@code training.scope.all}. */
    @Transactional(readOnly = true)
    public Map<String, Object> records(UserAccount actor, String search, UUID personId, String documentNumber, String trainingNumber, boolean includeVoided,
                                       String sortBy, String sortDirection, int page, int limit) {
        return records(actor, search, personId, documentNumber, trainingNumber, includeVoided, sortBy, sortDirection, page, limit, Map.of());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> records(UserAccount actor, String search, UUID personId, String documentNumber, String trainingNumber, boolean includeVoided,
                                       String sortBy, String sortDirection, int page, int limit, Map<String, String> more) {
        access.require(actor, "training.record.view");
        StringBuilder where = new StringBuilder(" where 1=1");
        List<Object> args = new ArrayList<>();
        if (!access.readsAllDepartments(actor)) {
            where.append(" and lower(trim(r.department)) = lower(trim(?))");
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
        }
        if (personId != null) { where.append(" and r.person_user_id = ?"); args.add(personId); }
        if (documentNumber != null && !documentNumber.isBlank()) { where.append(" and lower(r.document_number) = lower(?)"); args.add(documentNumber.trim()); }
        if (trainingNumber != null && !trainingNumber.isBlank()) { where.append(" and eqms_fold(r.training_number) like eqms_fold(?) escape '\\'"); args.add("%" + escape(trainingNumber.trim().toLowerCase(Locale.ROOT)) + "%"); }
        if (!includeVoided) where.append(" and v.id is null");
        TrainingListFilter extra = new TrainingListFilter().equal("r.method", more.get("method")).equal("r.result", more.get("result")).equal("r.source", more.get("source"))
                .contains(more.get("position"), "r.position").contains(more.get("topic"), "r.topic_text")
                .dateRange("r.completed_on", more.get("completedFrom"), more.get("completedTo")).timeRange("r.created_at", more.get("recordedFrom"), more.get("recordedTo"));
        if (more.get("department") != null && !more.get("department").isBlank()) extra.raw("lower(trim(r.department)) = lower(trim(?))", more.get("department"));
        where.append(extra.and());
        args.addAll(extra.args());
        String column = switch (sortBy == null ? "completedOn" : sortBy) {
            case "completedOn" -> "r.completed_on";
            case "trainingNumber" -> "r.training_number";
            case "fullName" -> "r.full_name";
            case "documentNumber" -> "r.document_number";
            case "topicText" -> "r.topic_text";
            case "documentRevision" -> "r.document_revision";
            case "method" -> "r.method";
            case "result" -> "r.result";
            case "source" -> "r.source";
            case "department" -> "r.department";
            case "position" -> "r.position";
            case "employeeCode" -> "r.employee_code";
            case "recordedAt" -> "r.created_at";
            default -> throw new IllegalArgumentException("TRAINING_SORT_NOT_ALLOWED");
        };
        return page(where.toString(), args, search, column, sortDirection, page, limit);
    }

    private Map<String, Object> page(String where, List<Object> baseArgs, String search, String column, String sortDirection, int page, int limit) {
        List<Object> args = new ArrayList<>(baseArgs);
        StringBuilder sql = new StringBuilder(where);
        if (search != null && !search.isBlank()) {
            String like = "%" + escape(search.trim().toLowerCase(Locale.ROOT)) + "%";
            sql.append(" and (eqms_fold(r.topic_text) like eqms_fold(?) escape '\\' or eqms_fold(r.training_number) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.document_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(r.full_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.employee_code,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.department,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.position,'')) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like);
        }
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from training_records r left join training_record_voids v on v.record_id = r.id" + sql, Long.class, args.toArray());
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        List<Map<String, Object>> rows = jdbc.queryForList(RECORD_SELECT + sql + " order by " + column + " " + direction + ", r.record_no desc limit ? offset ?", args.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** What is waiting for the person: trainings to read or attend. (Steps to sign are in {@code /training/me/approvals}.) */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> myTasks(UserAccount actor) {
        access.require(actor, "training.self.view");
        return TrainingRows.camel(jdbc.queryForList("""
            select p.id as participant_id, a.id as activity_id, a.training_number, training_activity_topics(a.id) as training_topics, a.status, a.due_date, s.method, s.scheduled_on, p.state, p.result,
                   (select string_agg(t.topic_text, '; ') from training_session_topics t where t.session_id = s.id) as topics
              from training_participants p join training_activities a on a.id = p.activity_id join training_sessions s on s.id = p.session_id
             where p.person_user_id = ? and a.status in ('NOTIFIED','IN_PROGRESS') and p.state = 'INVITED' and s.status = 'PLANNED'
             order by coalesce(a.due_date, s.scheduled_on) nulls last limit 100
            """, actor.getId()));
    }

    /** The department of the signed-in person as the department lists show it (id and exact name); both null when the person has no department in the dictionary. */
    @Transactional(readOnly = true)
    public Map<String, Object> myDepartment(UserAccount actor) {
        UUID id = access.departmentOf(actor);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("id", id);
        result.put("name", id == null ? null : jdbc.queryForObject("select name from departments where id = ?", String.class, id));
        return result;
    }

    /** The Training Number log of a department and year: every number issued, including cancelled ones, and the session count (FRM.0044). */
    @Transactional(readOnly = true)
    public Map<String, Object> numberAllocationLog(UserAccount actor, UUID departmentId, Integer year, String search, String sortBy, String sortDirection, int page, int limit) {
        return numberAllocationLog(actor, departmentId, year, search, sortBy, sortDirection, page, limit, Map.of());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> numberAllocationLog(UserAccount actor, UUID departmentId, Integer year, String search, String sortBy, String sortDirection, int page, int limit, Map<String, String> more) {
        access.require(actor, "training.compliance.view", "training.activity.view");
        UUID department = departmentId != null ? departmentId : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireScope(actor, department);
        int y = year != null ? year : java.time.LocalDate.now(TrainingNumberService.ZONE).getYear();
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        String like = search == null || search.isBlank() ? null : "%" + search.trim().toLowerCase(java.util.Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        String filter = like == null ? "" : " and (eqms_fold(a.training_number) like eqms_fold(?) escape '\\' or eqms_fold(training_activity_topics(a.id)) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(a.document_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(a.cancel_reason,'')) like eqms_fold(?) escape '\\')";
        List<Object> args = new ArrayList<>(List.of(department, y));
        if (like != null) { args.add(like); args.add(like); args.add(like); args.add(like); }
        TrainingListFilter extra = new TrainingListFilter().equal("a.kind", more.get("kind")).equal("a.status", more.get("status")).equal("a.kind_reason", more.get("kindReason"))
                .timeRange("a.created_at", more.get("issuedFrom"), more.get("issuedTo"));
        filter = filter + extra.and();
        args.addAll(extra.args());
        Long total = jdbc.queryForObject("select count(*) from training_activities a where a.organizer_department_id=? and a.year=?" + filter, Long.class, args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(safeLimit);
        pageArgs.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select a.id as activity_id, a.training_number, a.created_at, a.kind, a.status, training_activity_topics(a.id) as training_topics, a.document_number, a.revision_number, a.cancel_reason,
                   (select d.name from departments d where d.id = a.organizer_department_id) as department_name,
                   (select count(*) from training_sessions s where s.activity_id = a.id and s.status <> 'CANCELLED') as sessions,
                   (select count(*) from training_events e where e.activity_id = a.id and e.event_type = 'SESSION_POSTPONED') as postponements,
                   (select string_agg(s.postpone_reason, '; ' order by s.session_no) from training_sessions s where s.activity_id = a.id and nullif(trim(s.postpone_reason), '') is not null) as postpone_reasons
              from training_activities a where a.organizer_department_id=? and a.year=?""" + filter
                + TrainingRows.orderBy(sortBy, sortDirection, Map.of("date", "a.created_at", "number", "a.serial", "kind", "a.kind", "title", "training_activity_topics(a.id)", "document", "a.document_number", "sessions", "sessions", "status", "a.status", "department", "department_name"),
                "a.serial, a.suffix nulls first") + " limit ? offset ?", pageArgs.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        result.put("year", y);
        return result;
    }

    public record VoidRequest(String reason, String signatureToken) {}

    /**
     * Voids one record: the row itself is never changed; a void row is added with the reason and the signature. The person who voids is not the person who
     * confirmed the activity that wrote the record.
     */
    @Transactional
    public Map<String, Object> voidRecord(UserAccount actor, UUID recordId, VoidRequest request) {
        return shadow.around(actor, "TRAINING_RECORD", recordId, "VOID", true, () -> voidRecordInner(actor, recordId, request));
    }

    private Map<String, Object> voidRecordInner(UserAccount actor, UUID recordId, VoidRequest request) {
        // who may void (the permission, the department of the activity, and not the person who confirmed it) is decided by the Hybrid engine (TrainingShadow, TRAINING_RECORD)
        Map<String, Object> record = jdbc.queryForList("select * from training_records where id=?", recordId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> activity = store.activity((UUID) record.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (request.signatureToken() == null || request.signatureToken().isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        Integer already = jdbc.queryForObject("select count(*) from training_record_voids where record_id=?", Integer.class, recordId);
        if (already != null && already > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_RECORD_ALREADY_VOIDED");
        UUID signature = signatures.createEntitySignature("TRAINING_RECORD", recordId, record.get("training_number") + " #" + record.get("record_no"), actor,
                request.signatureToken(), "TRAINING_RECORD_VOIDED", request.reason().trim(), null, null, null).getId();
        jdbc.update("insert into training_record_voids(id, record_id, reason, voided_by, signature_id) values (?,?,?,?,?)", UUID.randomUUID(), recordId, request.reason().trim(), actor.getId(), signature);
        store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "RECORD_VOIDED",
                Map.of("recordNo", String.valueOf(record.get("record_no")), "reason", request.reason().trim()), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_RECORD_VOIDED", null, null, "Record #" + record.get("record_no") + " of " + record.get("full_name") + ": " + request.reason().trim(),
                com.eqms.util.AuditChanges.with("Reason", request.reason(), com.eqms.util.AuditChanges.of("Record #" + record.get("record_no") + " \u203a Voided","No","Yes")));
        return TrainingRows.camel(jdbc.queryForList(RECORD_SELECT + " where r.id=?", recordId).getFirst());
    }

    private static String escape(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
