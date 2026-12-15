package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.AuditTrailService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Work Positions of Training (SOP.0003 5.2 and 5.3.8): a duty under a department, for example "QC - Microbiology", under the title (Position of the Dictionaries) that the person has. The training
 * matrix has one column for each Work Position and a job assignment (APD.0024) gives a Work Position to a person. The code and the department of a Work Position never change; a Work Position that a person
 * holds now cannot be deactivated.
 */
@Service
public class TrainingJobRoleService {
    private static final String TYPE = "TRAINING_JOB_ROLE";
    private static final String[] READERS = {"training.admin.manage", "training.matrix.view", "training.matrix.manage", "training.job_assignment.view", "training.job_assignment.manage"};
    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final AuditTrailService audit;

    public TrainingJobRoleService(JdbcTemplate jdbc, TrainingAccess access, AuditTrailService audit, UserAccountRepository users, TrainingNotifier notifier) {
        this.users = users;
        this.notifier = notifier;
        this.jdbc = jdbc;
        this.access = access;
        this.audit = audit;
    }

    private final UserAccountRepository users;
    private final TrainingNotifier notifier;

    public record SaveRequest(String code, String name, UUID departmentId, UUID titlePositionId, String description, String jurisdiction, Boolean active, Integer version) {}

    private static final String SELECT = """
        select r.id, r.code, r.name, r.department_id, d.name as department_name, r.title_position_id, tp.name as title_position_name, r.description, r.jurisdiction, r.is_active as active, r.version,
               (select count(*) from training_person_positions pp where pp.position_id = r.id and pp.valid_to is null) as holders,
               (select count(*) from training_effective_requirements mr
                 where mr.department_id = r.department_id and (mr.all_employees or exists (select 1 from training_matrix_cells c where c.row_id = mr.id and c.position_id = r.id))) as effective_topics
          from training_job_roles r join departments d on d.id = r.department_id left join positions tp on tp.id = r.title_position_id
        """;

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, String search, String status, UUID departmentId, UUID titlePositionId, String sortBy, String sortDirection, int page, int limit) {
        access.require(actor, READERS);
        // the hidden positions of the matrices of senior management are not Work Positions anyone keeps here
        TrainingListFilter filter = new TrainingListFilter().raw("r.holder_user_id is null").contains(search, "r.code", "r.name", "d.name", "tp.name", "r.description")
                .equal("r.department_id", departmentId).equal("r.title_position_id", titlePositionId);
        // A status the screen does not know is ignored rather than turned into SQL.
        if ("Active".equalsIgnoreCase(status)) filter.raw("r.is_active");
        else if ("Inactive".equalsIgnoreCase(status)) filter.raw("not r.is_active");
        String from = " from training_job_roles r join departments d on d.id = r.department_id left join positions tp on tp.id = r.title_position_id ";
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*)" + from + filter.where(), Long.class, filter.args().toArray());
        List<Object> args = new ArrayList<>(filter.args());
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList(SELECT + filter.where()
                + TrainingRows.orderBy(sortBy, sortDirection, Map.of("code", "r.code", "name", "r.name", "department", "d.name", "title", "tp.name", "active", "r.is_active"), "r.name") + " limit ? offset ?", args.toArray()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", rows);
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** The active Work Positions of a department (or of all), for the matrix, the job assignment and the filters. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> options(UserAccount actor, UUID departmentId) {
        access.require(actor, READERS);
        TrainingListFilter filter = new TrainingListFilter().raw("r.is_active").raw("r.holder_user_id is null").equal("r.department_id", departmentId);
        return TrainingRows.camel(jdbc.queryForList("select r.id, r.code, r.name, r.department_id, d.name as department_name, tp.name as title_position_name"
                + " from training_job_roles r join departments d on d.id = r.department_id left join positions tp on tp.id = r.title_position_id" + filter.where() + " order by d.name, r.name", filter.args().toArray()));
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UserAccount actor, UUID id) {
        access.require(actor, READERS);
        return TrainingRows.camel(jdbc.queryForList(SELECT + " where r.id = ?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED)));
    }

    /**
     * The training that a Work Position requires: the rows of the effective training matrix of its department (APD.0011) that are ticked for this Work Position. The matrix is where this is
     * written and approved (a new version, signed); this only reads it. {@code draftVersionId} is the version being prepared, if there is one.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> requirements(UserAccount actor, UUID id) {
        access.require(actor, READERS);
        Map<String, Object> role = jdbc.queryForList("select id, department_id from training_job_roles where id = ?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID department = (UUID) role.get("department_id");
        if (!access.inScope(actor, department)) throw new SecurityException(TrainingAccess.DENIED);
        Map<String, Object> out = new LinkedHashMap<>();
        List<Map<String, Object>> effective = jdbc.queryForList("select v.id, v.version_no, m.code from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and (m.scope = 'DEPARTMENT' or m.position_id = ?) and v.status = 'EFFECTIVE' order by (m.position_id is null)", department, id);
        List<Map<String, Object>> draft = jdbc.queryForList("select v.id from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and (m.scope = 'DEPARTMENT' or m.position_id = ?) and v.status in ('DRAFT','PENDING_REVIEW') order by (m.position_id is null), v.version_no desc", department, id);
        out.put("draftVersionId", draft.isEmpty() ? null : draft.getFirst().get("id"));
        if (effective.isEmpty()) {
            out.put("effectiveVersionId", null);
            out.put("items", List.of());
            return out;
        }
        out.put("effectiveVersionId", effective.getFirst().get("id"));
        out.put("matrixCode", effective.getFirst().get("code"));
        out.put("versionNo", effective.getFirst().get("version_no"));
        out.put("items", TrainingRows.camel(jdbc.queryForList("""
            select r.row_no, r.row_group, r.annual_required, coalesce(r.topic_text, d.document_name) as title, d.document_number as code, (r.document_id is not null) as is_document
              from training_effective_requirements r left join training_matrix_cells c on c.row_id = r.id and c.position_id = ?
              left join documents d on d.id = r.document_id
             where r.department_id = ? and (c.row_id is not null or r.all_employees) order by r.factory desc, r.row_no
            """, id, department)));
        return out;
    }

    @Transactional
    public Map<String, Object> save(UserAccount actor, UUID id, SaveRequest request) {
        access.require(actor, "training.admin.manage");
        if (request == null || request.name() == null || request.name().isBlank() || request.name().trim().length() > 120) throw new IllegalArgumentException("TRAINING_TITLE_REQUIRED");
        if (request.titlePositionId() != null && jdbc.queryForObject("select count(*) from positions where id = ? and is_active", Integer.class, request.titlePositionId()) == 0) throw new IllegalArgumentException("TRAINING_POSITION_INVALID");
        UUID roleId = id;
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        // what the Audit Trail shows of a Work Position, before the change (empty for a new one)
        Map<String, String> before = id == null ? Map.of() : auditValues(id);
        if (id == null) {
            if (request.code() == null || !request.code().trim().matches("[A-Za-z0-9._-]{1,40}")) throw new IllegalArgumentException("TRAINING_JOB_ROLE_INVALID");
            if (request.departmentId() == null || jdbc.queryForObject("select count(*) from departments where id = ?", Integer.class, request.departmentId()) == 0) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
            if (jdbc.queryForObject("select count(*) from training_job_roles where lower(code) = lower(?)", Integer.class, request.code().trim()) > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_JOB_ROLE_CODE_USED");
            if (jdbc.queryForObject("select count(*) from training_job_roles where department_id = ? and lower(name) = lower(?)", Integer.class, request.departmentId(), request.name().trim()) > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_JOB_ROLE_NAME_USED");
            roleId = UUID.randomUUID();
            jdbc.update("insert into training_job_roles(id, department_id, title_position_id, code, name, description, jurisdiction, created_by, updated_by) values (?,?,?,?,?,?,?,?,?)", roleId, request.departmentId(), request.titlePositionId(),
                    request.code().trim().toUpperCase(Locale.ROOT), request.name().trim(), blank(request.description()), blank(request.jurisdiction()), actor.getId(), actor.getId());
        } else {
            Map<String, Object> current = jdbc.queryForList("select * from training_job_roles where id = ? and holder_user_id is null for update", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
            if (request.version() == null || request.version() != ((Number) current.get("version")).intValue()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_JOB_ROLE_VERSION_CHANGED");
            boolean wasActive = Boolean.TRUE.equals(current.get("is_active"));
            boolean active = request.active() == null ? wasActive : request.active();
            if (!active && wasActive && jdbc.queryForObject("select count(*) from training_person_positions where position_id = ? and valid_to is null", Integer.class, id) > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_JOB_ROLE_IN_USE");
            if (jdbc.queryForObject("select count(*) from training_job_roles where department_id = ? and lower(name) = lower(?) and id <> ?", Integer.class, current.get("department_id"), request.name().trim(), id) > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_JOB_ROLE_NAME_USED");
            jdbc.update("update training_job_roles set name=?, title_position_id=?, description=?, jurisdiction=?, is_active=?, version=version+1, updated_by=?, updated_at=now() where id=?", request.name().trim(), request.titlePositionId(),
                    blank(request.description()), blank(request.jurisdiction()), active, actor.getId(), id);
        }
        auditValues(roleId).forEach((field, after) -> {
            String old = before.get(field);
            if (!java.util.Objects.equals(old, after)) changes.add(new AuditTrailChangeResponse(field, old, after));
        });
        audit.logAs(actor, TYPE, request.name().trim(), roleId, id == null ? "TRAINING_JOB_ROLE_CREATED" : "TRAINING_JOB_ROLE_UPDATED", null, null, request.name().trim(), changes);
        if (id != null && !java.util.Objects.equals(before.get("Description"), blank(request.description()))) tellHeadToReviewMatrix(actor, roleId);
        return TrainingRows.camel(jdbc.queryForList(SELECT + " where r.id = ?", roleId).getFirst());
    }

    /** SOP.0003 5.3.1: the training matrix is updated when the job description of a position changes; the head of the department, who prepares it, is told once for each change. */
    private void tellHeadToReviewMatrix(UserAccount actor, UUID roleId) {
        Map<String, Object> role = jdbc.queryForList("""
            select r.name, r.version, d.name as department_name, d.department_head_id as head_id
              from training_job_roles r join departments d on d.id = r.department_id where r.id = ?
            """, roleId).stream().findFirst().orElse(null);
        if (role == null || role.get("head_id") == null || actor.getId().equals(role.get("head_id"))) return;
        UserAccount head = users.findById((UUID) role.get("head_id")).orElse(null);
        if (head == null || head.getStatus() != com.eqms.entity.UserStatus.Active) return;
        String position = String.valueOf(role.get("name")), department = String.valueOf(role.get("department_name"));
        notifier.sendKeyed("TRAINING_JOB_DESCRIPTION_CHANGED", head, actor, "Training: job description changed",
                "The job description of the Work Position " + position + " (" + department + ") changed. Review the training matrix of the department and update it if needed (SOP.0003 5.3.1).",
                "TRAINING_MATRIX_LIST", roleId, "job-description:" + roleId + ":" + role.get("version"), null, null,
                Map.of("titleVi", "Đào tạo: mô tả công việc đã thay đổi",
                        "messageVi", "Mô tả công việc của Vị trí làm việc " + position + " (" + department + ") đã thay đổi. Rà soát ma trận đào tạo của bộ phận và cập nhật nếu cần (SOP.0003 5.3.1)."));
    }

    /** The fields of a Work Position as the Audit Trail names and writes them (the job title by its name, never by its id); an empty field is null. */
    private Map<String, String> auditValues(UUID id) {
        Map<String, Object> r = jdbc.queryForList("""
            select r.code, r.name, d.name as department, tp.name as job_title, r.description, r.jurisdiction, r.is_active
              from training_job_roles r join departments d on d.id = r.department_id left join positions tp on tp.id = r.title_position_id where r.id = ?
            """, id).stream().findFirst().orElse(Map.of());
        Map<String, String> out = new LinkedHashMap<>();
        if (r.isEmpty()) return out;
        out.put("Code", text(r.get("code")));
        out.put("Name", text(r.get("name")));
        out.put("Department", text(r.get("department")));
        out.put("Job Title", text(r.get("job_title")));
        out.put("Description", text(r.get("description")));
        out.put("Jurisdiction", text(r.get("jurisdiction")));
        out.put("Status", Boolean.TRUE.equals(r.get("is_active")) ? "Active" : "Inactive");
        return out;
    }

    private static String text(Object value) {
        return value == null ? null : String.valueOf(value);
    }

    /** The Audit Trail of a Work Position is read by whoever may open its screen (Training Administration). */
    @Transactional(readOnly = true)
    public void requireAdministration(UserAccount actor, UUID id) {
        access.require(actor, "training.admin.manage");
        if (jdbc.queryForList("select id from training_job_roles where id = ?", id).isEmpty()) throw new SecurityException(TrainingAccess.DENIED);
    }

    private static String blank(String text) {
        return text == null || text.isBlank() ? null : text.trim();
    }
}
