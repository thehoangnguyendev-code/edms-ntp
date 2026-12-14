package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The log of the copies (SOP.0003 5.3.2 and 5.3.10, TR-43, proposal D-47): a copy of an approved training requirement, or of a job assignment in force, is sent to the departments
 * concerned and received there. Each sending and each receipt is a row that is not changed afterwards. The log records the fact; it does not hold the copy.
 */
@Service
public class TrainingCopyService {
    public static final String REQUIREMENT = "TRAINING_REQUIREMENT";
    public static final String JOB = "TRAINING_JOB_ASSIGNMENT";
    private static final int MAX_DEPARTMENTS = 30;

    public record SendRequest(List<UUID> departmentIds, String note) {}

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final AuditTrailService audit;
    private final TrainingNotifier notifier;
    private final com.eqms.repository.UserAccountRepository users;

    public TrainingCopyService(JdbcTemplate jdbc, TrainingAccess access, AuditTrailService audit, TrainingNotifier notifier, com.eqms.repository.UserAccountRepository users) {
        this.notifier = notifier;
        this.users = users;
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    private record Subject(UUID department, String name, boolean sendable, boolean plantWide) {}

    private static String viewPermission(String type) { return REQUIREMENT.equals(type) ? "training.requirement.view" : "training.job_assignment.view"; }

    /**
     * True when a copy of the object was sent to a department of the person, who then reads it (SOP.0003 5.3.2: the copy is the basis on which the department
     * trains). The person is either in that department and may read this kind of object, or, for a requirement, is its Department Head, whom the sending names.
     */
    static boolean sentTo(JdbcTemplate jdbc, TrainingAccess access, UserAccount actor, String type, UUID id) {
        UUID own = access.has(actor, viewPermission(type)) ? access.departmentOf(actor) : null;
        return Boolean.TRUE.equals(jdbc.queryForObject("""
            select exists(select 1 from training_copy_distributions c join departments d on d.id = c.recipient_department
                           where c.object_type = ? and c.object_id = ? and (c.recipient_department = ?::uuid or (c.object_type = 'TRAINING_REQUIREMENT' and d.department_head_id = ?)))
            """, Boolean.class, type, id, own, actor.getId()));
    }

    private List<UUID> headed(UserAccount actor) {
        return jdbc.queryForList("select id from departments where department_head_id = ?", UUID.class, actor.getId());
    }

    private String sendPermission(String type) { return REQUIREMENT.equals(type) ? "training.requirement.prepare" : "training.job_assignment.manage"; }

    private Subject subject(String type, UUID id) {
        if (REQUIREMENT.equals(type)) {
            return jdbc.queryForList("select department_id, request_no, status, plant_wide from training_requirements where id = ?", id).stream().findFirst()
                    .map(r -> new Subject((UUID) r.get("department_id"), String.valueOf(r.get("request_no")), "EFFECTIVE".equals(r.get("status")), Boolean.TRUE.equals(r.get("plant_wide")))).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        }
        if (JOB.equals(type)) {
            return jdbc.queryForList("select department_id, issue_no, status from training_job_assignments where id = ?", id).stream().findFirst()
                    .map(r -> new Subject((UUID) r.get("department_id"), "JA #" + r.get("issue_no"), "EFFECTIVE".equals(r.get("status")), false)).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        }
        throw new IllegalArgumentException("TRAINING_COPY_TYPE_INVALID");
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, String type, UUID id) {
        boolean received = sentTo(jdbc, access, actor, type, id);
        if (!received) access.require(actor, viewPermission(type));
        Subject subject = subject(type, id);
        // the departments that receive an effective requirement of the whole plant open it, and so see where its copies went
        if (!received && !(subject.plantWide() && (subject.sendable() || access.has(actor, sendPermission(type))))) access.requireScope(actor, subject.department());
        UUID own = access.has(actor, viewPermission(type)) ? access.departmentOf(actor) : null;
        List<UUID> headed = REQUIREMENT.equals(type) ? headed(actor) : List.of();
        boolean maySend = access.has(actor, sendPermission(type)) && (subject.plantWide() || access.inScope(actor, subject.department()));
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList("""
            select c.id, c.recipient_department as department_id, d.name as department_name, c.sent_at, su.full_name as sent_by_name, c.note, c.received_at, ru.full_name as received_by_name,
                   not exists(select 1 from app_users h where h.id = d.department_head_id and h.status = 'Active') as head_missing
              from training_copy_distributions c join departments d on d.id = c.recipient_department join app_users su on su.id = c.sent_by left join app_users ru on ru.id = c.received_by
             where c.object_type = ? and c.object_id = ? order by d.name
            """, type, id));
        // Only a requirement names the Department Head (SOP.0003 5.3.2), so only its copies are told, and reminded, by name.
        boolean reminds = REQUIREMENT.equals(type) && subject.sendable() && maySend;
        for (Map<String, Object> row : rows) {
            boolean waiting = row.get("receivedAt") == null;
            boolean canReceive = waiting && (own != null && own.equals(row.get("departmentId")) || headed.contains((UUID) row.get("departmentId")));
            boolean headMissing = reminds && waiting && Boolean.TRUE.equals(row.get("headMissing"));
            row.put("canReceive", canReceive);
            row.put("headMissing", headMissing);
            row.put("canRemind", reminds && waiting && !canReceive && !headMissing);
        }
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("rows", rows);
        out.put("canSend", subject.sendable() && maySend);
        // What the sender chooses from: each active department with its head. A requirement goes to the head by name, so a department without one cannot be chosen.
        out.put("recipients", subject.sendable() && maySend ? TrainingRows.camel(jdbc.queryForList("""
            select d.id as department_id, d.name as department_name, h.full_name as head_name, h.username as head_username, h.email as head_email,
                   (h.id is not null or ?::boolean) as sendable
              from departments d left join app_users h on h.id = d.department_head_id and h.status = 'Active'
             where d.is_active order by d.name
            """, !REQUIREMENT.equals(type))) : List.of());
        return out;
    }

    /**
     * The copies sent to the department of the person, with the ones still to be received first, paged and sorted by the server. A person sees only the kinds
     * of copy the person may read: the kinds are decided before the query, so the count and the pages are of what the person may see. The filters only narrow
     * that list: search, objectType, state (PENDING or RECEIVED), fromDepartment, sentFrom/sentTo and receivedFrom/receivedTo.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> mine(UserAccount actor, String sortBy, String sortDirection, int page, int limit) {
        return mine(actor, sortBy, sortDirection, page, limit, Map.of());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> mine(UserAccount actor, String sortBy, String sortDirection, int page, int limit, Map<String, String> filters) {
        List<UUID> headed = headed(actor);
        if (headed.isEmpty()) access.require(actor, "training.requirement.view", "training.job_assignment.view");
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        UUID own = access.departmentOf(actor);
        List<String> kinds = new ArrayList<>();
        if (access.has(actor, viewPermission(REQUIREMENT))) kinds.add(REQUIREMENT);
        if (access.has(actor, viewPermission(JOB))) kinds.add(JOB);
        Map<String, Object> result = new LinkedHashMap<>();
        boolean ofOwn = own != null && !kinds.isEmpty();
        if (!ofOwn && headed.isEmpty()) {
            result.put("data", List.of());
            result.put("pagination", Map.of("page", 1, "limit", safeLimit, "total", 0, "totalPages", 1));
            return result;
        }
        String from = """
              from training_copy_distributions c join app_users su on su.id = c.sent_by left join app_users ru on ru.id = c.received_by
              left join training_requirements rq on c.object_type = 'TRAINING_REQUIREMENT' and rq.id = c.object_id
              left join training_job_assignments ja on c.object_type = 'TRAINING_JOB_ASSIGNMENT' and ja.id = c.object_id
              left join departments d on d.id = coalesce(rq.department_id, ja.department_id)
             where\s""";
        List<Object> args = new ArrayList<>();
        List<String> reach = new ArrayList<>();
        if (ofOwn) {
            reach.add("(c.recipient_department = ? and c.object_type in (" + String.join(",", kinds.stream().map(k -> "?").toList()) + "))");
            args.add(own);
            args.addAll(kinds);
        }
        if (!headed.isEmpty()) {
            reach.add("(c.object_type = 'TRAINING_REQUIREMENT' and c.recipient_department in (" + String.join(",", headed.stream().map(k -> "?").toList()) + "))");
            args.addAll(headed);
        }
        String reference = "case c.object_type when 'TRAINING_REQUIREMENT' then rq.request_no else 'JA #' || ja.issue_no end";
        TrainingListFilter extra = new TrainingListFilter()
                .equal("c.object_type", filters.get("objectType"))
                .contains(filters.get("search"), reference, "d.name", "su.full_name", "ru.full_name", "c.note")
                .timeRange("c.sent_at", filters.get("sentFrom"), filters.get("sentTo"))
                .timeRange("c.received_at", filters.get("receivedFrom"), filters.get("receivedTo"));
        if ("PENDING".equals(filters.get("state"))) extra.raw("c.received_at is null");
        if ("RECEIVED".equals(filters.get("state"))) extra.raw("c.received_at is not null");
        String source = filters.get("fromDepartment");
        if (source != null && !source.isBlank()) extra.raw("lower(trim(d.name)) = lower(trim(?))", source);
        from += "(" + String.join(" or ", reach) + ")" + extra.and();
        args.addAll(extra.args());
        Long total = jdbc.queryForObject("select count(*)" + from, Long.class, args.toArray());
        long count = total == null ? 0 : total;
        args.add(safeLimit);
        args.add((long) (safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList("""
            select c.id, c.object_type, c.object_id, c.sent_at, c.note, c.received_at, su.full_name as sent_by_name, ru.full_name as received_by_name,
                   case c.object_type when 'TRAINING_REQUIREMENT' then rq.request_no else 'JA #' || ja.issue_no end as object_name, d.name as from_department
            """ + from + TrainingRows.orderBy(sortBy, sortDirection, Map.of("type", "c.object_type", "reference", "object_name", "fromDepartment", "d.name", "sentBy", "su.full_name", "sent", "c.sent_at",
                        "note", "c.note", "state", "c.received_at", "receivedBy", "ru.full_name", "received", "c.received_at"),
                "c.received_at is not null, c.sent_at desc") + " limit ? offset ?", args.toArray()));
        for (Map<String, Object> row : rows) row.put("canReceive", row.get("receivedAt") == null);
        result.put("data", rows);
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    @Transactional
    public Map<String, Object> send(UserAccount actor, String type, UUID id, SendRequest request) {
        access.require(actor, sendPermission(type));
        Subject subject = subject(type, id);
        if (!subject.plantWide()) access.requireScope(actor, subject.department());
        if (!subject.sendable()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_NOT_APPROVED");
        List<UUID> departments = request == null || request.departmentIds() == null ? List.of() : request.departmentIds();
        Set<UUID> unique = new HashSet<>(departments);
        if (unique.isEmpty() || unique.size() > MAX_DEPARTMENTS) throw new IllegalArgumentException("TRAINING_COPY_DEPARTMENTS_INVALID");
        String note = request.note() == null || request.note().isBlank() ? null : request.note().trim();
        if (note != null && note.length() > 500) throw new IllegalArgumentException("TRAINING_NOTE_TOO_LONG");
        // All are checked before the first one is written: a refused sending sends nothing.
        for (UUID department : unique) {
            Integer exists = jdbc.queryForObject("select count(*) from departments where id = ?", Integer.class, department);
            if (exists == null || exists == 0) throw new IllegalArgumentException("TRAINING_COPY_DEPARTMENTS_INVALID");
            if (REQUIREMENT.equals(type) && !Boolean.TRUE.equals(jdbc.queryForObject(
                    "select exists(select 1 from departments d join app_users h on h.id = d.department_head_id and h.status = 'Active' where d.id = ?)", Boolean.class, department))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_NO_HEAD");
            }
        }
        // The Audit Trail names every department the copy went to, with the head who was told of it.
        List<String> sentTo = new ArrayList<>();
        for (UUID department : unique) {
            int added = jdbc.update("insert into training_copy_distributions(id, object_type, object_id, recipient_department, sent_by, note) values (?,?,?,?,?,?) on conflict do nothing",
                    UUID.randomUUID(), type, id, department, actor.getId(), note);
            if (added == 0) continue;
            if (REQUIREMENT.equals(type)) tellHead(actor, id, subject.name(), department, "copy:" + id + ":" + department);
            sentTo.add(jdbc.queryForObject("""
                select d.name || coalesce(' (' || h.full_name || ')', '') from departments d
                  left join app_users h on h.id = d.department_head_id and h.status = 'Active' and ?::boolean where d.id = ?
                """, String.class, REQUIREMENT.equals(type), department));
        }
        java.util.Collections.sort(sentTo);
        String names = String.join("; ", sentTo);
        if (!sentTo.isEmpty()) audit.logAs(actor, type, subject.name(), id, "TRAINING_COPY_SENT", null, null, "Sent to " + names + (note == null ? "" : ". " + note),
                note == null ? java.util.List.of(TrainingStore.change("Departments Sent To", null, names)) : java.util.List.of(TrainingStore.change("Departments Sent To", null, names), TrainingStore.change("Note", null, note)));
        return list(actor, type, id);
    }

    /** SOP.0003 5.3.2: the Department Head is told that a copy of an approved requirement was sent to the department. False when the department has no active head. */
    private boolean tellHead(UserAccount actor, UUID requirementId, String requestNo, UUID department, String dedupeKey) {
        Map<String, Object> row = jdbc.queryForMap("select name, department_head_id from departments where id = ?", department);
        UserAccount head = row.get("department_head_id") == null ? null : users.findById((UUID) row.get("department_head_id")).orElse(null);
        if (head == null || head.getStatus() != com.eqms.entity.UserStatus.Active) return false;
        notifier.sendKeyed("TRAINING_REQUIREMENT_COPY_SENT", head, actor, "Training: requirement copy",
                "A copy of the training requirement " + requestNo + " was sent to " + row.get("name") + ". Open Copies Received and confirm that it arrived.",
                "TRAINING_COPY", requirementId, dedupeKey, null, null,
                Map.of("requestNo", requestNo, "departmentName", String.valueOf(row.get("name"))));
        return true;
    }

    /**
     * Tells the current Department Head again that a copy of a requirement has not been confirmed. The row of the sending is not changed; the reminder is written
     * to the Audit Trail. It is for a notice that did not arrive and for a head who was named after the copy was sent.
     */
    @Transactional
    public Map<String, Object> remind(UserAccount actor, UUID copyId) {
        Map<String, Object> copy = jdbc.queryForList("select * from training_copy_distributions where id = ? for update", copyId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        String type = String.valueOf(copy.get("object_type"));
        UUID id = (UUID) copy.get("object_id"), department = (UUID) copy.get("recipient_department");
        if (!REQUIREMENT.equals(type)) throw new IllegalArgumentException("TRAINING_COPY_TYPE_INVALID");
        access.require(actor, sendPermission(type));
        Subject subject = subject(type, id);
        if (!subject.plantWide()) access.requireScope(actor, subject.department());
        if (!subject.sendable()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_NOT_APPROVED");
        if (copy.get("received_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_ALREADY_RECEIVED");
        if (!tellHead(actor, id, subject.name(), department, null)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_NO_HEAD");
        String name = jdbc.queryForObject("select name from departments where id = ?", String.class, department);
        audit.logAs(actor, type, subject.name(), id, "TRAINING_COPY_REMINDED", null, null, "Department " + name,
                java.util.List.of(TrainingStore.change("Reminder Sent To", null, name)));
        return list(actor, type, id);
    }

    @Transactional
    public Map<String, Object> receive(UserAccount actor, UUID copyId) {
        Map<String, Object> copy = jdbc.queryForList("select * from training_copy_distributions where id = ? for update", copyId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        String type = String.valueOf(copy.get("object_type"));
        UUID id = (UUID) copy.get("object_id");
        // Only a person of the department the copy was sent to, or its head, confirms that it arrived.
        boolean head = REQUIREMENT.equals(type) && headed(actor).contains((UUID) copy.get("recipient_department"));
        if (!head) access.require(actor, viewPermission(type));
        UUID own = access.departmentOf(actor);
        if (!head && (own == null || !own.equals(copy.get("recipient_department")))) throw new SecurityException(TrainingAccess.DENIED);
        if (copy.get("received_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_COPY_ALREADY_RECEIVED");
        jdbc.update("update training_copy_distributions set received_by = ?, received_at = now() where id = ?", actor.getId(), copyId);
        String department = jdbc.queryForObject("select name from departments where id = ?", String.class, copy.get("recipient_department"));
        audit.logAs(actor, type, subject(type, id).name(), id, "TRAINING_COPY_RECEIVED", null, null, "Department " + department,
                java.util.List.of(TrainingStore.change("Department", null, department)));
        // The reader of a received copy sees the log of the object, so the scope check of list() would refuse a person of another department; answer with the row alone.
        return Map.of("received", true);
    }
}
