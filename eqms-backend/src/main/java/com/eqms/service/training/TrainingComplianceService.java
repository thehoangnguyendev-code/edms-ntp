package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Who is trained on what the effective matrix of the department requires (SDS-TR-001 section 12). Everything is computed here, from the matrix, the
 * position of each person and the training records that are not voided; the screen only shows it. A requirement is met by a record of the same document
 * (SOP row) or of a topic with the same name; an annual requirement is due again one year after the last record.
 */
@Service
public class TrainingComplianceService {
    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final ObjectMapper json = new ObjectMapper();

    public TrainingComplianceService(JdbcTemplate jdbc, TrainingAccess access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    /**
     * The coverage query for the department that the SQL expression gives: a parameter mark for one department, or a column of an outer query for every department. The Compliance
     * screens and the Training Compliance Report Type share this one definition (REPORT-TRAINING-SOURCES-2026-11-12), so a report can never differ from the screen.
     */
    public static String coverageSql(String departmentExpression) { return coverageSql(departmentExpression, ""); }

    /** Where the people of senior management are left out of a list for a viewer who may not see them (training.senior_status.view); the report has no such viewer, so it shows them. */
    private static final String SENIOR_MARK = "/*SENIOR*/";

    private static String coverageSql(String departmentExpression, String hideSenior) { return BASE.replace(SENIOR_MARK, hideSenior).replace("?::uuid", departmentExpression); }

    private String base(UserAccount actor) { return BASE.replace(SENIOR_MARK, hide(actor)); }

    private String hide(UserAccount actor) { return TrainingPeople.withoutSenior("u.id", actor, access.seesSeniorStatus(actor)); }

    private static final String BASE = """
        with d as (select ?::uuid as id),
        req as (
          select r.id as row_id, r.annual_required, r.all_employees, coalesce(r.topic_text, dd.document_name) as title, dd.document_number as code, r.topic_text as tname,
                 dd.document_number as dnum, c.position_id, r.row_group
            from training_effective_requirements r left join training_matrix_cells c on c.row_id = r.id and not r.factory
            left join documents dd on dd.id = r.document_id
           where r.department_id = (select id from d)),
        people as (
          select u.id as pid, u.full_name, u.employee_code, tp.position_id, p.name as position_name,
                 (coalesce(u.start_date, u.created_at::date) >= current_date - (select initial_training_days from training_settings order by id limit 1)) as is_new,
                 (tp.position_id is null) as no_role, (nullif(trim(u.department), '') is null) as no_dept
            from app_users u left join training_person_positions tp on tp.person_user_id = u.id and tp.valid_to is null left join training_job_roles p on p.id = tp.position_id
           where u.status = 'Active' /*SENIOR*/
             and (lower(trim(u.department)) = lower(trim((select name from departments where id = (select id from d)))) or p.department_id = (select id from d))),
        pairs as (
          -- one row per person and required training BEFORE the state is computed: a requirement for all employees is repeated for every Work Position of its row
          select distinct on (pe.pid, req.row_id) req.row_id, pe.pid, pe.position_id, pe.full_name, pe.employee_code, pe.position_name, pe.is_new, pe.no_role, req.title, req.code, req.annual_required, req.all_employees,
                 req.tname, req.dnum
            from people pe join req on ((req.all_employees and not (pe.no_dept and req.row_group = 'DEPARTMENT_GENERAL')) or req.position_id = pe.position_id)
           order by pe.pid, req.row_id, pe.position_name),
        gaps as (
          select p.*, st.last_done, st.last_revision, st.required_revision, st.status
            from pairs p cross join lateral training_requirement_state(p.pid, p.dnum, p.tname, p.annual_required) st)
        select * from gaps
        """;

    /**
     * The training activities that are planned for a training (a topic, by its name, or a document, by its number): the sessions that are not cancelled, today or later, in an activity that is
     * planned or notified. A person who organizes trainings adds people to one of them with the command of the activity; {@code canAdd} is true while the activity is planned and its list is
     * not confirmed. Quality Assurance gives the training number of the initial and periodic training (SOP.0003 5.3.3); the others are listed only for the department of the person who asks.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> plannedTrainings(UserAccount actor, String topicName, String documentNumber) {
        access.require(actor, "training.compliance.view");
        if ((topicName == null || topicName.isBlank()) && (documentNumber == null || documentNumber.isBlank())) throw new IllegalArgumentException("TRAINING_TOPIC_REQUIRED");
        String topic = topicName == null || topicName.isBlank() ? null : topicName.trim();
        String document = documentNumber == null || documentNumber.isBlank() ? null : documentNumber.trim();
        boolean all = access.readsAllDepartments(actor);
        UUID own = all ? null : access.departmentOf(actor);
        return TrainingRows.camel(jdbc.queryForList("""
            select a.id as activity_id, a.training_number, training_activity_topics(a.id) as training_topics, a.kind, a.status, s.id as session_id, s.session_no, s.scheduled_on,
                   (a.status = 'PLANNED' and a.list_prepared_by is null) as can_add,
                   (select count(*) from training_participants tp where tp.session_id = s.id) as participants
              from training_sessions s join training_activities a on a.id = s.activity_id join training_session_topics st on st.session_id = s.id
             where a.status in ('PLANNED','NOTIFIED') and a.parent_activity_id is null and s.status <> 'CANCELLED' and (s.scheduled_on is null or s.scheduled_on >= current_date)
               and (? or a.organizer_department_id = ?)
               and ((?::text is not null and st.document_number = ?) or (?::text is not null and training_topic_key(st.topic_text) = training_topic_key(?)))
             order by s.scheduled_on nulls last, a.training_number limit 20
            """, all, own == null ? new UUID(0, 0) : own, document, document, topic, topic));
    }

    /** The choice "All departments" of the Summary, for a person who may see every department. */
    public static final UUID ALL_DEPARTMENTS = new UUID(0L, 2L);

    /** The department asked for, checked against what the person may see; {@link #ALL_DEPARTMENTS} only for a person who may see every department. */
    private UUID scope(UserAccount actor, UUID departmentId) {
        if (!ALL_DEPARTMENTS.equals(departmentId)) return department(actor, departmentId);
        access.require(actor, "training.compliance.view");
        if (!access.readsAllDepartments(actor)) throw new SecurityException(TrainingAccess.DENIED);
        return departmentId;
    }

    /** For every department the same coverage query runs once per department, so the totals are the sum of what each department shows. */
    private static String coverageOf(boolean every, String hideSenior) {
        return every ? "(select dep.id as dep_id, dep.name as dep_name, y.* from departments dep cross join lateral (" + coverageSql("dep.id", hideSenior) + ") y) x" : "(" + BASE.replace(SENIOR_MARK, hideSenior) + ") x";
    }

    /** One line per Work Position (and per department when every department is counted); takes the department when one is. */
    private static String positionsSql(boolean every, String hideSenior) {
        return "select x.position_id as id, " + (every ? "max(x.dep_name) as department_name, " : "") + "max(x.position_name) as name, count(distinct x.pid) as people, count(*) as required, "
                + "count(*) filter (where x.status = 'OK') as ok, count(*) filter (where x.status = 'MISSING') as missing, count(*) filter (where x.status = 'UPDATE_NEEDED') as update_needed, count(*) filter (where x.status = 'DUE') as due, "
                + "case when count(*) = 0 then null else round(count(*) filter (where x.status = 'OK') * 100.0 / count(*)) end as percent_trained from " + coverageOf(every, hideSenior)
                + " where x.position_id is not null group by " + (every ? "x.dep_id, " : "") + "x.position_id";
    }

    /** The Work Position table of the Summary: searched, sorted and paged by the server; the lowest coverage first when no column is chosen. */
    @Transactional(readOnly = true)
    public Map<String, Object> summaryPositions(UserAccount actor, UUID departmentId, String search, String sortBy, String sortDirection, int page, int limit) {
        boolean every = ALL_DEPARTMENTS.equals(departmentId);
        UUID department = scope(actor, departmentId);
        List<Object> args = new ArrayList<>();
        if (!every) args.add(department);
        String where = "";
        if (search != null && !search.isBlank()) {
            String like = like(search);
            where = " where eqms_fold(p.name) like eqms_fold(?) escape '\\'" + (every ? " or eqms_fold(p.department_name) like eqms_fold(?) escape '\\'" : "");
            args.add(like);
            if (every) args.add(like);
        }
        String from = " from (" + positionsSql(every, hide(actor)) + ") p" + where;
        Long total = jdbc.queryForObject("select count(*)" + from, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Map<String, String> sortable = new LinkedHashMap<>(Map.of("name", "p.name", "people", "p.people", "missing", "p.missing", "updateNeeded", "p.update_needed", "due", "p.due", "percentTrained", "p.percent_trained"));
        if (every) sortable.put("departmentName", "p.department_name");
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select *" + from + TrainingRows.orderBy(sortBy, sortDirection, sortable, "p.percent_trained nulls last, p.name, p.id") + " limit ? offset ?", args.toArray());
        long count = total == null ? 0 : total;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("data", TrainingRows.camel(rows));
        out.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return out;
    }

    /** The search as a "contains" pattern in which the signs of a pattern are read as text. */
    private static String like(String search) {
        return "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }

    private UUID department(UserAccount actor, UUID departmentId) {
        access.require(actor, "training.compliance.view");
        UUID department = departmentId != null ? departmentId : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireReadScope(actor, department);
        return department;
    }

    /**
     * The training the effective matrix of the department asks for the position of one person, and where the person stands: MISSING (never done), DUE (annual and older than a year) or
     * OK. The caller has already checked who may see the person. A person with no position for training, or a department with no effective matrix, has no rows.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> gapsOfPerson(UUID personId, UUID departmentId) {
        List<Map<String, Object>> rows = departmentId == null ? List.of()
                : jdbc.queryForList("select x.* from (" + BASE + ") x where x.pid = ? order by case x.status when 'MISSING' then 0 when 'UPDATE_NEEDED' then 1 when 'DUE' then 2 else 3 end, x.title", departmentId, personId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("positionName", rows.isEmpty() ? null : rows.getFirst().get("position_name"));
        out.put("required", rows.size());
        out.put("missing", rows.stream().filter((r) -> "MISSING".equals(r.get("status"))).count());
        out.put("updateNeeded", rows.stream().filter((r) -> "UPDATE_NEEDED".equals(r.get("status"))).count());
        out.put("due", rows.stream().filter((r) -> "DUE".equals(r.get("status"))).count());
        out.put("done", rows.stream().filter((r) -> "OK".equals(r.get("status"))).count());
        out.put("gaps", TrainingRows.camel(rows));
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> coverage(UserAccount actor, UUID departmentId, String status, boolean newOnly, String search, String sortBy, String sortDirection, int page, int limit) {
        return coverage(actor, departmentId, status, newOnly, search, null, sortBy, sortDirection, page, limit);
    }

    /** The same list for one required training only (a row of the effective matrix), when {@code rowId} is given. */
    @Transactional(readOnly = true)
    public Map<String, Object> coverage(UserAccount actor, UUID departmentId, String status, boolean newOnly, String search, UUID rowId, String sortBy, String sortDirection, int page, int limit) {
        UUID department = department(actor, departmentId);
        List<Object> args = new ArrayList<>();
        args.add(department);
        // SOP.0003 5.3.4: a person who is away (account Suspended) stays on the list of missing training and is marked; the percentages count the people at work
        String people = base(actor).replace("u.status = 'Active'", "u.status in ('Active', 'Suspended')");
        StringBuilder where = new StringBuilder(" where 1=1");
        if (newOnly) where.append(" and x.is_new");
        if (rowId != null) { where.append(" and x.row_id = ?"); args.add(rowId); }
        if (status != null && !status.isBlank()) {
            if (!List.of("MISSING", "UPDATE_NEEDED", "DUE", "OK").contains(status)) throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
            where.append(" and x.status = ?");
            args.add(status);
        }
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(x.full_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(x.employee_code,'')) like eqms_fold(?) escape '\\' or eqms_fold(x.title) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(x.position_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(x.code,'')) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like); args.add(like); args.add(like); args.add(like);
        }
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from (" + people + ") x" + where, Long.class, args.toArray());
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select x.*, au.avatar, au.status = 'Suspended' as suspended from (" + people + ") x left join app_users au on au.id = x.pid" + where
                + TrainingRows.orderBy(sortBy, sortDirection, Map.of("fullName", "x.full_name", "employeeCode", "x.employee_code", "positionName", "x.position_name", "title", "x.title", "annualRequired", "x.annual_required", "lastDone", "x.last_done", "status", "case x.status when 'MISSING' then 0 when 'UPDATE_NEEDED' then 1 when 'DUE' then 2 else 3 end"),
                "case x.status when 'MISSING' then 0 when 'UPDATE_NEEDED' then 1 when 'DUE' then 2 else 3 end, x.full_name, x.title") + " limit ? offset ?", args.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> summary(UserAccount actor, UUID departmentId) { return summary(actor, departmentId, null); }

    /**
     * The same figures while the Work Position table is searched: what is counted from the requirements (met, not trained, new revision, annual due, people, new employees) is then that of the
     * Work Positions found, the sum of the lines of the table. What is not tied to a Work Position (reviews, trainings of the department, people without a position) stays that of the department.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> summary(UserAccount actor, UUID departmentId, String search) {
        boolean every = ALL_DEPARTMENTS.equals(departmentId);
        UUID department = scope(actor, departmentId);
        String x = coverageOf(every, hide(actor));
        Object[] one = every ? new Object[0] : new Object[]{department};
        String found = x;
        Object[] foundArgs = one;
        if (search != null && !search.isBlank()) {
            String like = like(search);
            found = x + " where x.position_id is not null and (eqms_fold(x.position_name) like eqms_fold(?) escape '\\'" + (every ? " or eqms_fold(x.dep_name) like eqms_fold(?) escape '\\'" : "") + ")";
            List<Object> args = new ArrayList<>(java.util.Arrays.asList(one));
            args.add(like);
            if (every) args.add(like);
            foundArgs = args.toArray();
        }
        String inDepartment = every ? "exists (select 1 from departments z where lower(trim(z.name)) = lower(trim(u.department)))"
                : "lower(trim(u.department)) = lower(trim((select name from departments where id = ?)))";
        String organizer = every ? "true" : "organizer_department_id = ?";
        Map<String, Object> row = jdbc.queryForMap("select count(*) as required, count(*) filter (where x.status = 'OK') as ok, count(*) filter (where x.status = 'MISSING') as missing, "
                + "count(*) filter (where x.status = 'UPDATE_NEEDED') as update_needed, count(*) filter (where x.status = 'DUE') as due, count(distinct x.pid) as people from " + found, foundArgs);
        Map<String, Object> out = new LinkedHashMap<>(TrainingRows.camel(row));
        long required = ((Number) row.get("required")).longValue();
        out.put("percentTrained", required == 0 ? null : Math.round(((Number) row.get("ok")).doubleValue() * 1000 / required) / 10.0);
        out.put("hasEffectiveMatrix", jdbc.queryForObject("select count(*) from training_effective_requirements where " + (every ? "true" : "department_id = ?"), Integer.class, one) > 0);
        // people whose department is not one of the dictionary are in no list of a department: they are named so that User Management can correct them
        out.put("peopleWithoutDepartment", jdbc.queryForObject("select count(*) from app_users u where u.status = 'Active' and u.employee_code is not null and trim(u.employee_code) <> '' and not exists (select 1 from departments x where lower(trim(x.name)) = lower(trim(u.department))) and not exists (select 1 from training_person_positions sp join training_job_roles sr on sr.id = sp.position_id and sr.holder_user_id = u.id where sp.person_user_id = u.id and sp.valid_to is null)", Integer.class));
        Map<String, Object> fresh = jdbc.queryForMap("select count(distinct x.pid) filter (where x.is_new) as new_employees, count(distinct x.pid) filter (where x.is_new and x.status <> 'OK') as new_with_gaps from " + found, foundArgs);
        out.put("newEmployees", fresh.get("new_employees"));
        out.put("newEmployeesWithGaps", fresh.get("new_with_gaps"));
        out.put("peopleWithoutPosition", jdbc.queryForObject("select count(*) from app_users u where u.status = 'Active' and " + inDepartment + " and not exists (select 1 from training_person_positions tp where tp.person_user_id = u.id and tp.valid_to is null)", Integer.class, one));
        out.put("generatedAt", java.time.OffsetDateTime.now().toString());
        Map<String, Object> version = every ? null : jdbc.queryForList("select v.version_no, v.effective_at from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and m.scope = 'DEPARTMENT' and v.status = 'EFFECTIVE'", department).stream().findFirst().orElse(null);
        if (version != null) { out.put("matrixVersionNo", version.get("version_no")); out.put("matrixEffectiveAt", iso(version.get("effective_at"))); }
        out.put("positions", TrainingRows.camel(jdbc.queryForList(positionsSql(every, hide(actor)) + " order by percent_trained nulls last, name", one)));
        // people whose account is Suspended (long leave, illness) are not in the figures above: no make-up training until the account is Active again (D-SRM-6); they are counted here so that nobody is lost from sight
        out.put("suspendedPeople", jdbc.queryForObject("select count(*) from app_users u where u.status = 'Suspended' and u.employee_code is not null and trim(u.employee_code) <> '' and " + inDepartment + hide(actor), Integer.class, one));
        out.put("openReviews", jdbc.queryForObject("select count(*) from training_personnel_reviews r join app_users u on u.id = r.person_user_id where r.status = 'OPEN' and " + inDepartment + hide(actor), Integer.class, one));
        out.put("overdueActivities", jdbc.queryForObject("select count(*) from training_activities where " + organizer + " and due_date < current_date and status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION')", Integer.class, one));
        // Lines of the approved requirements of the department moved later than the month after the approved one (SOP.0003 5.3.6): not blocked, shown here.
        out.put("linesBeyondSopWindow", jdbc.queryForObject("select count(*) from training_requirement_lines l join training_requirements r on r.id = l.requirement_id where " + (every ? "true" : "r.department_id = ?") + " and r.status = 'EFFECTIVE' and l.postponed_from is not null and l.planned_month > l.postponed_from + interval '1 month'", Integer.class, one));
        out.put("dueSoonActivities", jdbc.queryForObject("select count(*) from training_activities where " + organizer + " and due_date between current_date and current_date + 14 and status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION')", Integer.class, one));
        return out;
    }

    /** The required trainings of the department that somebody has not done or must repeat, with how many people each one concerns; the Gap List chooses one of them. */
    @Transactional(readOnly = true)
    public Map<String, Object> gapTrainings(UserAccount actor, UUID departmentId) {
        UUID department = department(actor, departmentId);
        List<Map<String, Object>> rows = jdbc.queryForList("select x.row_id as id, max(x.code) as code, max(x.title) as title, count(distinct x.pid) as people, count(*) filter (where x.status = 'MISSING') as missing, count(*) filter (where x.status = 'UPDATE_NEEDED') as update_needed, count(*) filter (where x.status = 'DUE') as due "
                + "from (" + base(actor) + ") x where x.status <> 'OK' group by x.row_id order by count(distinct x.pid) desc, max(x.title)", department);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("data", TrainingRows.camel(rows));
        out.put("generatedAt", java.time.OffsetDateTime.now().toString());
        jdbc.queryForList("select v.version_no, v.effective_at from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and m.scope = 'DEPARTMENT' and v.status = 'EFFECTIVE'", department).stream().findFirst().ifPresent((v) -> {
            out.put("matrixVersionNo", v.get("version_no"));
            out.put("matrixEffectiveAt", iso(v.get("effective_at")));
        });
        return out;
    }
    /** A timestamp column as an ISO instant, so every reader parses it the same way. */
    public static String iso(Object value) {
        return value == null ? null : value instanceof java.sql.Timestamp t ? t.toInstant().toString() : value.toString();
    }
}
