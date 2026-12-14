package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Date;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * How far each person of a position is through the effective matrix of the department (PLAN-TR-001 17.11, SOP.0003 5.1, 5.3.8, 5.3.11). The columns are the rows of the
 * matrix that apply to the position; the rows are the people who hold the position. The state of every cell is **calculated here** from the personal training records
 * that are not voided, the open activities and the effective revision of the document: nothing is typed, and the screen only shows it.
 *
 * <pre>
 * NOT_REQUIRED  the row does not apply to the person (kept for the screen; a row of the matrix is always required of the people it names)
 * IN_PROGRESS   the person is on an open activity of the topic and has not been trained yet, or must be trained again
 * QUALIFIED     a valid record exists for the effective revision and the annual training is not due
 * UPDATE_NEEDED trained only on a revision older than the latest one marked Requires Training
 * DUE           the periodic training is due again: the review cycle of the document, 12 months when there is none
 * REQUIRED      no valid record
 * </pre>
 */
@Service
public class TrainingMatrixCompletionService {
    /** A larger matrix or position is refused instead of cut, so the screen never shows an incomplete picture as a complete one. */
    private static final int MAX_PEOPLE = 300;
    private static final int MAX_ROWS = 200;
    private static final Set<String> STATES = Set.of("NOT_REQUIRED", "IN_PROGRESS", "QUALIFIED", "UPDATE_NEEDED", "DUE", "REQUIRED");
    private static final Set<String> GAPS = Set.of("REQUIRED", "UPDATE_NEEDED", "DUE");
    /** States that keep a person on the list of those still to be trained on a row; the list of a row is cut here and says how many more there are. */
    private static final Set<String> OPEN_STATES = Set.of("REQUIRED", "UPDATE_NEEDED", "DUE", "IN_PROGRESS");
    static final int MAX_NAMED_PER_ROW = 30;

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;

    public TrainingMatrixCompletionService(JdbcTemplate jdbc, TrainingAccess access) {
        this.jdbc = jdbc;
        this.access = access;
    }

    private UUID department(UserAccount actor, UUID departmentId) {
        access.require(actor, "training.compliance.view");
        UUID department = departmentId != null ? departmentId : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireScope(actor, department);
        return department;
    }

    /**
     * The choice "All" of the Work Position filter: every row of the effective matrix, with every active person the matrix asks at least one row of (the same people as the Summary). A row that is
     * neither for all employees nor of a position the person holds is Not required for that person.
     */
    public static final UUID ALL_EMPLOYEES = new UUID(0L, 1L);

    /** A row that comes from the matrix of one senior manager (%s is the version id of the row). */
    private static final String SENIOR_MATRIX_ROW = """
        exists (select 1 from training_matrix_versions sv join training_matrices sm on sm.id = sv.matrix_id and sm.scope = 'POSITION'
                  join training_job_roles sp on sp.id = sm.position_id and sp.senior_management where sv.id = %s)""";

    /** Takes the department three times. */
    private static final String EVERY_PERSON = """
        u.status = 'Active' and not EXISTS_SENIOR and exists (select 1 from training_effective_requirements r where r.department_id = ? and not SENIOR_ROW and (
              exists (select 1 from training_matrix_cells c join training_person_positions tp on tp.position_id = c.position_id where c.row_id = r.id and tp.person_user_id = u.id and tp.valid_to is null)
           or (((r.all_employees and (r.row_group <> 'DEPARTMENT_GENERAL' or nullif(trim(u.department), '') is not null)) or r.factory) and (lower(trim(u.department)) = lower(trim((select name from departments where id = ?)))
                or exists (select 1 from training_person_positions tp join training_job_roles p on p.id = tp.position_id where tp.person_user_id = u.id and tp.valid_to is null and p.department_id = ?)))))
        """.replace("EXISTS_SENIOR", TrainingPeople.HOLDS_SENIOR.formatted("u.id")).replace("SENIOR_ROW", SENIOR_MATRIX_ROW.formatted("r.version_id"));

    /**
     * The choices of the Work Position filter. For a department: the positions that have a row in its effective matrix, and first "All". For senior management:
     * each senior manager's own matrix (SOP.0003 5.3.1), named by the title; the holder is added only when two share a title.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> positions(UserAccount actor, UUID departmentId, boolean senior) {
        if (senior) return seniorPositions(actor);
        UUID department = department(actor, departmentId);
        List<Map<String, Object>> out = new java.util.ArrayList<>();
        Map<String, Object> all = new LinkedHashMap<>();
        all.put("id", ALL_EMPLOYEES);
        all.put("code", "ALL");
        all.put("name", "All Work Positions");
        all.put("rowCount", jdbc.queryForObject("select count(*) from training_effective_requirements r where r.department_id = ? and not " + SENIOR_MATRIX_ROW.formatted("r.version_id"), Integer.class, department));
        all.put("peopleCount", jdbc.queryForObject("select count(*) from app_users u where " + EVERY_PERSON + TrainingPeople.withoutSenior("u.id", actor, access.seesSeniorStatus(actor)), Integer.class, department, department, department));
        out.add(all);
        out.addAll(TrainingRows.camel(jdbc.queryForList("""
            select p.id, p.code, p.name, count(distinct r.id) as row_count,
                   (select count(*) from training_person_positions tp join app_users u on u.id = tp.person_user_id where tp.position_id = p.id and tp.valid_to is null and u.status = 'Active' /*SENIOR*/) as people_count
              from training_matrices m join training_matrix_versions v on v.matrix_id = m.id and v.status = 'EFFECTIVE'
              join training_matrix_rows r on r.version_id = v.id join training_matrix_cells c on c.row_id = r.id join training_job_roles p on p.id = c.position_id
             where m.department_id = ? and m.scope in ('DEPARTMENT','POSITION') and not p.senior_management group by p.id, p.code, p.name order by p.name
            """.replace("/*SENIOR*/", TrainingPeople.withoutSenior("u.id", actor, access.seesSeniorStatus(actor))), department)));
        return out;
    }

    private List<Map<String, Object>> seniorPositions(UserAccount actor) {
        access.require(actor, "training.compliance.view");
        boolean sees = access.seesSeniorStatus(actor);
        List<Map<String, Object>> found = TrainingRows.camel(jdbc.queryForList("""
            select p.id, p.code, coalesce(h.name, p.name) as name, p.name as full_name, p.department_id, count(distinct r.id) as row_count, 1 as people_count, p.holder_user_id
              from training_matrices m join training_matrix_versions v on v.matrix_id = m.id and v.status = 'EFFECTIVE'
              join training_matrix_rows r on r.version_id = v.id
              join training_job_roles p on p.id = m.position_id and p.senior_management and p.is_active left join positions h on h.id = p.hr_position_id
             where m.scope = 'POSITION' group by p.id, p.code, h.name, p.name, p.department_id, p.holder_user_id order by 3, 4
            """));
        List<Map<String, Object>> out = found.stream()
                .filter(x -> sees || actor.getId().equals(x.get("holderUserId")))
                .filter(x -> access.inScope(actor, (UUID) x.get("departmentId")))
                .toList();
        Map<Object, Long> titles = out.stream().collect(java.util.stream.Collectors.groupingBy(x -> x.get("name"), java.util.stream.Collectors.counting()));
        out.forEach(x -> {
            if (titles.get(x.get("name")) > 1) x.put("name", x.get("fullName"));
            x.remove("fullName");
            x.remove("holderUserId");
        });
        return out;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> completion(UserAccount actor, UUID departmentId, UUID positionId, String search, String status, boolean gapsOnly, int page, int limit, int columnPage, int columnLimit) {
        UUID department = department(actor, departmentId);
        if (positionId == null) throw new IllegalArgumentException("TRAINING_POSITION_REQUIRED");
        if (status != null && !status.isBlank() && !STATES.contains(status)) throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        int safeColumnLimit = Math.min(Math.max(columnLimit, 1), MAX_ROWS), safeColumnPage = Math.max(columnPage, 1);

        Map<String, Object> out = new LinkedHashMap<>();
        Map<String, Object> version = jdbc.queryForList("""
            select v.id, v.version_no, v.effective_at from training_matrix_versions v join training_matrices m on m.id = v.matrix_id
             where m.department_id = ? and v.status = 'EFFECTIVE' and (m.scope = 'DEPARTMENT' or m.position_id = ?)
             order by (m.position_id is null), m.code limit 1
            """, department, positionId).stream().findFirst().orElse(null);
        out.put("hasEffectiveMatrix", version != null);
        if (version == null) return empty(out, safePage, safeLimit, safeColumnPage, safeColumnLimit);
        out.put("matrixVersionNo", version.get("version_no"));
        out.put("matrixEffectiveAt", TrainingComplianceService.iso(version.get("effective_at")));
        out.put("generatedAt", java.time.OffsetDateTime.now().toString());

        List<Map<String, Object>> rows = jdbc.queryForList("""
            select r.id as row_id, r.row_no, r.row_group, r.annual_required, r.all_employees, r.factory, d.document_number as code, coalesce(r.topic_text, d.document_name) as title,
                   r.topic_text as tname, d.document_number as dnum, d.id as doc_id,
                   (select dr.revision_number from document_revisions dr where dr.document_id = d.id and dr.status_code = 'EFFECTIVE' order by dr.effective_date desc nulls last limit 1) as eff_rev,
                   (select dr.requires_training from document_revisions dr where dr.document_id = d.id and dr.status_code = 'EFFECTIVE' order by dr.effective_date desc nulls last limit 1) as eff_requires
              from training_effective_requirements r left join training_matrix_cells c on c.row_id = r.id and c.position_id = ?
              left join documents d on d.id = r.document_id
             where r.department_id = ? and (?::boolean or c.row_id is not null or r.factory) and not (?::boolean and SENIOR_ROW)
             order by case r.row_group when 'FACTORY_GENERAL' then 0 when 'DEPARTMENT_GENERAL' then 1 else 2 end, r.row_no
            """.replace("SENIOR_ROW", SENIOR_MATRIX_ROW.formatted("r.version_id")), positionId, department, ALL_EMPLOYEES.equals(positionId), ALL_EMPLOYEES.equals(positionId));
        if (rows.size() > MAX_ROWS) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "TRAINING_MATRIX_TOO_LARGE");

        List<Object> args = new ArrayList<>();
        String like = null;
        StringBuilder sql;
        if (ALL_EMPLOYEES.equals(positionId)) {
            args.add(department); args.add(department); args.add(department);
            sql = new StringBuilder("select u.id as pid, u.full_name, u.employee_code, (nullif(trim(u.department), '') is null) as no_dept from app_users u where " + EVERY_PERSON
                    + TrainingPeople.withoutSenior("u.id", actor, access.seesSeniorStatus(actor)));
        } else {
            args.add(positionId);
            sql = new StringBuilder("""
                select u.id as pid, u.full_name, u.employee_code from training_person_positions tp join app_users u on u.id = tp.person_user_id
                 where tp.position_id = ? and tp.valid_to is null and u.status = 'Active'
                """);
            sql.append(TrainingPeople.withoutSenior("u.id", actor, access.seesSeniorStatus(actor)));
        }
        if (search != null && !search.isBlank()) {
            like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            sql.append(" and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code,'')) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like);
        }
        sql.append(" order by u.full_name limit ").append(MAX_PEOPLE + 1);
        List<Map<String, Object>> people = jdbc.queryForList(sql.toString(), args.toArray());
        if (people.size() > MAX_PEOPLE) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "TRAINING_MATRIX_TOO_LARGE");

        // One set-based read of the facts for every person and row; the state is decided below, in one place.
        Map<String, Map<String, Object>> facts = new LinkedHashMap<>();
        if (!people.isEmpty() && !rows.isEmpty()) {
            List<UUID> pids = people.stream().map(p -> (UUID) p.get("pid")).toList();
            String peopleMarks = String.join(",", java.util.Collections.nCopies(pids.size(), "?"));
            List<UUID> rowIds = rows.stream().map(r -> (UUID) r.get("row_id")).toList();
            String rowMarks = String.join(",", java.util.Collections.nCopies(rowIds.size(), "?"));
            List<Object> factArgs = new ArrayList<>(pids);
            factArgs.addAll(pids);
            factArgs.addAll(rowIds);
            // The open activities of these people are read once (materialized): looked up per cell, they were most of the time of the grid.
            String factSql = """
                with open_topics as materialized (
                  select p.person_user_id, a.id as activity_id, t.document_number, training_topic_key(t.topic_text) as topic_key
                    from training_participants p join training_activities a on a.id = p.activity_id join training_session_topics t on t.session_id = p.session_id
                   where p.person_user_id in (%s) and a.status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION') and p.state <> 'ABSENT')
                select pe.pid, ro.row_id, st.status, st.last_done, st.last_revision as last_rev, oa.activity_id
                  from (select u.id as pid from app_users u where u.id in (%s)) pe
                  cross join (select r.id as row_id, r.topic_text as tname, d.document_number as dnum, r.annual_required as annual from training_matrix_rows r
                               left join documents d on d.id = r.document_id
                               where r.id in (%s)) ro
                  cross join lateral training_requirement_state(pe.pid, ro.dnum, ro.tname, ro.annual) st
                  left join lateral (select o.activity_id from open_topics o
                                      where o.person_user_id = pe.pid and ((ro.dnum is not null and o.document_number = ro.dnum) or (ro.tname is not null and o.topic_key = training_topic_key(ro.tname)))
                                      limit 1) oa on true
                """.formatted(peopleMarks, peopleMarks, rowMarks);
            for (Map<String, Object> f : jdbc.queryForList(factSql, factArgs.toArray())) {
                facts.put(f.get("pid") + "|" + f.get("row_id"), f);
            }
        }

        // Under All, a row that is not for all employees counts only for those who hold a Work Position it is ticked for.
        java.util.Set<String> ofPosition = new java.util.HashSet<>();
        if (ALL_EMPLOYEES.equals(positionId) && !people.isEmpty() && !rows.isEmpty()) {
            List<UUID> ids = people.stream().map(p -> (UUID) p.get("pid")).toList();
            List<Object> cellArgs = new ArrayList<>(ids);
            rows.forEach(r -> cellArgs.add(r.get("row_id")));
            for (Map<String, Object> held : jdbc.queryForList("""
                    select tp.person_user_id, c.row_id from training_person_positions tp join training_matrix_cells c on c.position_id = tp.position_id
                     where tp.valid_to is null and tp.person_user_id in (%s) and c.row_id in (%s)
                    """.formatted(String.join(",", java.util.Collections.nCopies(ids.size(), "?")), String.join(",", java.util.Collections.nCopies(rows.size(), "?"))), cellArgs.toArray())) {
                ofPosition.add(held.get("person_user_id") + "|" + held.get("row_id"));
            }
        }

        // People with a training review still open (new employee, return after absence, transfer): the grid says so next to the name.
        Map<UUID, List<String>> reviews = new java.util.HashMap<>();
        if (!people.isEmpty()) {
            List<UUID> ids = people.stream().map(p -> (UUID) p.get("pid")).toList();
            for (Map<String, Object> rv : jdbc.queryForList("select person_user_id, kind from training_personnel_reviews where status = 'OPEN' and person_user_id in (" + String.join(",", java.util.Collections.nCopies(ids.size(), "?")) + ")", ids.toArray())) {
                reviews.computeIfAbsent((UUID) rv.get("person_user_id"), k -> new ArrayList<>()).add(String.valueOf(rv.get("kind")));
            }
        }
        List<Map<String, Object>> data = new ArrayList<>();
        // Totals over every person of the position who matches the search, before the state filter and the paging, so they are the whole picture of the position.
        Map<String, Map<String, Object>> rowSummary = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) rowSummary.put(String.valueOf(row.get("row_id")), newRowSummary());
        int peopleReady = 0, peopleWithGap = 0;
        for (Map<String, Object> person : people) {
            Map<String, Object> cells = new LinkedHashMap<>();
            int required = 0, done = 0;
            boolean hasStatus = status == null || status.isBlank();
            boolean hasGap = false;
            for (Map<String, Object> row : rows) {
                String pair = person.get("pid") + "|" + row.get("row_id");
                // the general rows of a department are not for a person whose account has no department (a director kept under the QA department, DEC-TRAINING-2026-12-12-01)
                boolean applies = !ALL_EMPLOYEES.equals(positionId) || (Boolean.TRUE.equals(row.get("all_employees")) && !(Boolean.TRUE.equals(person.get("no_dept")) && "DEPARTMENT_GENERAL".equals(row.get("row_group")))) || Boolean.TRUE.equals(row.get("factory")) || ofPosition.contains(pair);
                Map<String, Object> fact = applies ? facts.get(pair) : null;
                LocalDate lastDone = fact == null || fact.get("last_done") == null ? null : ((Date) fact.get("last_done")).toLocalDate();
                String state = !applies ? "NOT_REQUIRED" : state(fact == null ? "MISSING" : (String) fact.get("status"), fact != null && fact.get("activity_id") != null);
                countInRow(rowSummary.get(String.valueOf(row.get("row_id"))), person, state);
                if (!"NOT_REQUIRED".equals(state)) required++;
                if ("QUALIFIED".equals(state)) done++;
                if (GAPS.contains(state)) hasGap = true;
                if (!hasStatus && state.equals(status)) hasStatus = true;
                Map<String, Object> cell = new LinkedHashMap<>();
                cell.put("status", state);
                cell.put("lastDoneOn", lastDone == null ? null : lastDone.toString());
                cell.put("lastRevision", fact == null ? null : fact.get("last_rev"));
                cell.put("activityId", fact == null ? null : fact.get("activity_id"));
                cells.put(String.valueOf(row.get("row_id")), cell);
            }
            if (required > 0 && done == required) peopleReady++;
            if (hasGap) peopleWithGap++;
            if (!hasStatus || (gapsOnly && !hasGap)) continue;
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("personId", person.get("pid"));
            entry.put("fullName", person.get("full_name"));
            entry.put("employeeCode", person.get("employee_code"));
            entry.put("done", done);
            entry.put("required", required);
            // SOP.0003 5.3.8: the work assignment is made when the person has completed every item of the matrix of the position.
            entry.put("eligibleForAssignment", required > 0 && done == required);
            entry.put("openReviews", reviews.getOrDefault((UUID) person.get("pid"), List.of()));
            entry.put("cells", cells);
            data.add(entry);
        }

        out.put("positionColumns", positionColumns(department, positionId, rows, people, data, (search != null && !search.isBlank()) || (status != null && !status.isBlank()) || gapsOnly));
        int from = (safePage - 1) * safeLimit;
        out.put("data", data.subList(Math.min(from, data.size()), Math.min(from + safeLimit, data.size())));
        out.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", data.size(), "totalPages", Math.max(1, (data.size() + safeLimit - 1) / safeLimit)));
        int columnFrom = (safeColumnPage - 1) * safeColumnLimit;
        List<Map<String, Object>> columns = new ArrayList<>();
        for (Map<String, Object> row : rows.subList(Math.min(columnFrom, rows.size()), Math.min(columnFrom + safeColumnLimit, rows.size()))) {
            Map<String, Object> column = new LinkedHashMap<>();
            column.put("rowId", row.get("row_id"));
            column.put("group", row.get("row_group"));
            column.put("code", row.get("code"));
            column.put("title", row.get("title"));
            column.put("annual", row.get("annual_required"));
            column.put("currentRevision", row.get("eff_rev"));
            columns.add(column);
        }
        out.put("columns", columns);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("people", people.size());
        summary.put("ready", peopleReady);
        summary.put("withGap", peopleWithGap);
        summary.put("rows", rowSummary);
        out.put("summary", summary);
        out.put("columnPagination", Map.of("page", safeColumnPage, "limit", safeColumnLimit, "total", rows.size(), "totalPages", Math.max(1, (rows.size() + safeColumnLimit - 1) / safeColumnLimit)));
        return out;
    }

    /** The states of the people of one Work Position on one row, the one that most needs work first. */
    private static final List<String> WORST_FIRST = List.of("REQUIRED", "UPDATE_NEEDED", "DUE", "IN_PROGRESS", "QUALIFIED");

    /**
     * The columns of the matrix as the forms of APD.0011 and APD.0118 lay it out: one per Work Position, not one per person. A cell says how the people who hold
     * the position stand on the row. A row asks a position when it is ticked for it, is for all employees, or is a general row of the whole plant.
     */
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> positionColumns(UUID department, UUID chosen, List<Map<String, Object>> rows, List<Map<String, Object>> people, List<Map<String, Object>> shown, boolean filtered) {
        if (rows.isEmpty()) return List.of();
        boolean all = ALL_EMPLOYEES.equals(chosen);
        Map<UUID, Map<String, Object>> byId = new LinkedHashMap<>();
        shown.forEach(e -> byId.put((UUID) e.get("personId"), e));
        Map<UUID, List<UUID>> holders = new java.util.HashMap<>();
        if (!byId.isEmpty()) {
            for (Map<String, Object> held : jdbc.queryForList("select tp.person_user_id, tp.position_id from training_person_positions tp join app_users u on u.id = tp.person_user_id"
                    + " where tp.valid_to is null and tp.person_user_id in (" + String.join(",", java.util.Collections.nCopies(byId.size(), "?")) + ") order by u.full_name", byId.keySet().toArray())) {
                holders.computeIfAbsent((UUID) held.get("position_id"), k -> new ArrayList<>()).add((UUID) held.get("person_user_id"));
            }
        }
        java.util.Set<String> ticked = new java.util.HashSet<>();
        java.util.Set<UUID> wanted = new java.util.LinkedHashSet<>();
        for (Map<String, Object> c : jdbc.queryForList("select position_id, row_id from training_matrix_cells where row_id in (" + String.join(",", java.util.Collections.nCopies(rows.size(), "?")) + ")",
                rows.stream().map(r -> r.get("row_id")).toArray())) {
            ticked.add(c.get("position_id") + "|" + c.get("row_id"));
            wanted.add((UUID) c.get("position_id"));
        }
        wanted.addAll(holders.keySet());
        if (!all) wanted = new java.util.LinkedHashSet<>(List.of(chosen));
        if (wanted.isEmpty()) return List.of();
        List<Object> args = new ArrayList<>(wanted);
        String where = " where p.id in (" + String.join(",", java.util.Collections.nCopies(wanted.size(), "?")) + ")";
        if (all) {
            where += " and p.department_id = ? and not p.senior_management";
            args.add(department);
        }
        List<Map<String, Object>> columns = new ArrayList<>();
        for (Map<String, Object> position : jdbc.queryForList("select p.id, coalesce(h.name, p.name) as name from training_job_roles p left join positions h on h.id = p.hr_position_id and p.senior_management" + where + " order by p.name", args.toArray())) {
            UUID positionId = (UUID) position.get("id");
            List<UUID> members = holders.getOrDefault(positionId, List.of());
            if (filtered && members.isEmpty()) continue;
            Map<String, Object> cells = new LinkedHashMap<>();
            int required = 0, done = 0;
            for (Map<String, Object> row : rows) {
                String rowId = String.valueOf(row.get("row_id"));
                boolean tickedHere = ticked.contains(positionId + "|" + row.get("row_id"));
                if (!tickedHere && !Boolean.TRUE.equals(row.get("all_employees")) && !Boolean.TRUE.equals(row.get("factory"))) continue;
                List<Map<String, Object>> standing = new ArrayList<>();
                int qualified = 0;
                String worst = null;
                for (UUID personId : members) {
                    Map<String, Object> entry = byId.get(personId);
                    String state = String.valueOf(((Map<String, Map<String, Object>>) entry.get("cells")).get(rowId).get("status"));
                    if ("NOT_REQUIRED".equals(state)) continue;
                    if ("QUALIFIED".equals(state)) qualified++;
                    if (worst == null || WORST_FIRST.indexOf(state) < WORST_FIRST.indexOf(worst)) worst = state;
                    Map<String, Object> named = new LinkedHashMap<>();
                    named.put("personId", personId);
                    named.put("fullName", entry.get("fullName"));
                    named.put("employeeCode", entry.get("employeeCode"));
                    named.put("status", state);
                    standing.add(named);
                }
                Map<String, Object> cell = new LinkedHashMap<>();
                // nobody holds the position: the row still asks it, as the tick on the form does
                cell.put("status", worst);
                cell.put("done", qualified);
                cell.put("total", standing.size());
                cell.put("people", standing);
                cells.put(rowId, cell);
                if (!standing.isEmpty()) {
                    required++;
                    if (qualified == standing.size()) done++;
                }
            }
            Map<String, Object> column = new LinkedHashMap<>();
            column.put("positionId", positionId);
            column.put("name", position.get("name"));
            column.put("peopleCount", members.size());
            // whether the matrix itself asks anything of this position, apart from its rows for all employees
            column.put("ticked", rows.stream().anyMatch(r -> ticked.contains(positionId + "|" + r.get("row_id"))));
            column.put("done", done);
            column.put("required", required);
            column.put("cells", cells);
            columns.add(column);
        }
        return columns;
    }

    private static Map<String, Object> newRowSummary() {
        Map<String, Object> counts = new LinkedHashMap<>();
        for (String state : STATES) counts.put(state, 0);
        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("counts", counts);
        summary.put("open", new ArrayList<Map<String, Object>>());
        summary.put("moreOpen", 0);
        return summary;
    }

    /** Counts the state of one person on one row and names the person when the row is still open for them (up to {@link #MAX_NAMED_PER_ROW}). */
    @SuppressWarnings("unchecked")
    static void countInRow(Map<String, Object> rowSummary, Map<String, Object> person, String state) {
        Map<String, Object> counts = (Map<String, Object>) rowSummary.get("counts");
        counts.put(state, ((Integer) counts.get(state)) + 1);
        if (!OPEN_STATES.contains(state)) return;
        List<Map<String, Object>> open = (List<Map<String, Object>>) rowSummary.get("open");
        if (open.size() >= MAX_NAMED_PER_ROW) {
            rowSummary.put("moreOpen", ((Integer) rowSummary.get("moreOpen")) + 1);
            return;
        }
        Map<String, Object> named = new LinkedHashMap<>();
        named.put("personId", person.get("pid"));
        named.put("fullName", person.get("full_name"));
        named.put("employeeCode", person.get("employee_code"));
        named.put("status", state);
        open.add(named);
    }

    /**
     * Everything behind one cell of the grid: the requirement, the state with the facts that explain it, the records of the person for it (voided ones marked) and the open trainings the person is on.
     * It uses the same rules as the grid, so the two never disagree.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> cellDetail(UserAccount actor, UUID departmentId, UUID personId, UUID rowId) {
        UUID department = department(actor, departmentId);
        if (personId == null || rowId == null) throw new IllegalArgumentException("TRAINING_POSITION_REQUIRED");
        if (!personId.equals(actor.getId()) && !access.seesSeniorStatus(actor)
                && Boolean.TRUE.equals(jdbc.queryForObject("select " + TrainingPeople.HOLDS_SENIOR.formatted("?::uuid"), Boolean.class, personId))) throw new SecurityException(TrainingAccess.DENIED);
        Map<String, Object> row = jdbc.queryForList("""
            select r.id as row_id, r.row_group, r.annual_required, d.document_number as code, coalesce(r.topic_text, d.document_name) as title, r.topic_text as tname, d.document_number as dnum,
                   (select dr.revision_number from document_revisions dr where dr.document_id = d.id and dr.status_code = 'EFFECTIVE' order by dr.effective_date desc nulls last limit 1) as eff_rev,
                   (select dr.requires_training from document_revisions dr where dr.document_id = d.id and dr.status_code = 'EFFECTIVE' order by dr.effective_date desc nulls last limit 1) as eff_requires
              from training_effective_requirements r
              left join documents d on d.id = r.document_id
             where r.department_id = ? and r.id = ? and ((r.all_employees and (r.row_group <> 'DEPARTMENT_GENERAL' or exists (select 1 from app_users x where x.id = ? and nullif(trim(x.department), '') is not null))) or exists (select 1 from training_matrix_cells c join training_person_positions tp on tp.position_id = c.position_id and tp.person_user_id = ? and tp.valid_to is null where c.row_id = r.id))
            """, department, rowId, personId, personId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> person = jdbc.queryForList("""
            select u.id, u.full_name, u.employee_code, u.department, (select string_agg(p.name, ', ') from training_person_positions tp join training_job_roles p on p.id = tp.position_id where tp.person_user_id = u.id and tp.valid_to is null) as positions
              from app_users u where u.id = ?
            """, personId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        String match = "((?::text is not null and rec.document_number = ?) or (?::text is not null and training_topic_key(rec.topic_text) = training_topic_key(?)))";
        List<Map<String, Object>> records = TrainingRows.camel(jdbc.queryForList("""
            select rec.id, rec.record_no, rec.training_number, rec.activity_id, rec.completed_on, rec.document_revision, rec.method, rec.result, (v.id is not null) as voided, v.reason as void_reason
              from training_records rec left join training_record_voids v on v.record_id = rec.id
             where rec.person_user_id = ? and """ + match + " order by rec.completed_on desc, rec.record_no desc limit 20", personId, row.get("dnum"), row.get("dnum"), row.get("tname"), row.get("tname")));
        List<Map<String, Object>> open = TrainingRows.camel(jdbc.queryForList("""
            select distinct a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.status, a.due_date, s.scheduled_on
              from training_participants p join training_activities a on a.id = p.activity_id join training_sessions s on s.id = p.session_id join training_session_topics st on st.session_id = s.id
             where p.person_user_id = ? and a.status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION') and p.state <> 'ABSENT'
               and ((?::text is not null and st.document_number = ?) or (?::text is not null and training_topic_key(st.topic_text) = training_topic_key(?)))
             order by a.due_date nulls last limit 5
            """, personId, row.get("dnum"), row.get("dnum"), row.get("tname"), row.get("tname")));
        Map<String, Object> last = records.stream().filter(r -> !Boolean.TRUE.equals(r.get("voided"))).findFirst().orElse(null);
        LocalDate lastDone = last == null ? null : LocalDate.parse(String.valueOf(last.get("completedOn")).substring(0, 10));
        String lastRevision = last == null ? null : (String) last.get("documentRevision");
        Map<String, Object> standing = jdbc.queryForMap("select status, required_revision, period_months from training_requirement_state(?, ?, ?, ?)",
                personId, row.get("dnum"), row.get("tname"), Boolean.TRUE.equals(row.get("annual_required")));
        String state = state((String) standing.get("status"), !open.isEmpty());
        int periodMonths = ((Number) standing.get("period_months")).intValue();
        boolean annual = Boolean.TRUE.equals(row.get("annual_required"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("person", TrainingRows.camel(person));
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("code", row.get("code"));
        req.put("title", row.get("title"));
        req.put("group", row.get("row_group"));
        req.put("annual", annual);
        req.put("sop", row.get("dnum") != null);
        req.put("currentRevision", row.get("eff_rev"));
        out.put("requirement", req);
        out.put("state", state);
        // The sentence that explains the state is written by the screen, in its language, from these facts.
        out.put("requiredRevision", standing.get("required_revision"));
        out.put("periodMonths", periodMonths);
        out.put("dueRequestNo", "DUE".equals(state) && lastDone != null && row.get("dnum") != null
                ? jdbc.queryForList("select request_no from training_periodic_requirement_due(?, ?, ?)", String.class, personId, row.get("dnum"), java.sql.Date.valueOf(lastDone)).stream().findFirst().orElse(null)
                : null);
        out.put("lastDoneOn", lastDone == null ? null : lastDone.toString());
        out.put("lastRevision", lastRevision);
        out.put("lastTrainingNumber", last == null ? null : last.get("trainingNumber"));
        out.put("lastActivityId", last == null ? null : last.get("activityId"));
        out.put("nextDueOn", annual && lastDone != null ? lastDone.plusMonths(periodMonths).toString() : null);
        out.put("records", records);
        out.put("openTrainings", open);
        return out;
    }

    /** What a cell shows for the standing of training_requirement_state: a person on an open training of the topic who is not up to date is In Progress. */
    static String state(String standing, boolean openActivity) {
        if ("OK".equals(standing)) return "QUALIFIED";
        if (openActivity) return "IN_PROGRESS";
        return "MISSING".equals(standing) ? "REQUIRED" : standing;
    }

    private static Map<String, Object> empty(Map<String, Object> out, int page, int limit, int columnPage, int columnLimit) {
        out.put("data", List.of());
        out.put("columns", List.of());
        out.put("positionColumns", List.of());
        out.put("summary", Map.of("people", 0, "ready", 0, "withGap", 0, "rows", Map.of()));
        out.put("pagination", Map.of("page", page, "limit", limit, "total", 0, "totalPages", 1));
        out.put("columnPagination", Map.of("page", columnPage, "limit", columnLimit, "total", 0, "totalPages", 1));
        return out;
    }
}
