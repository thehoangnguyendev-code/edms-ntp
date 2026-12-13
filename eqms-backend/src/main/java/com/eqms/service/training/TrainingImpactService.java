package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.ElectronicSignatureService;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The effect of a new or revised document on the training matrix (SOP.0003 5.3.1). Every department on the Distribution List of a document is one line of the queue: the head of the department
 * assesses the training impact, names the positions that must be trained on the document and updates the matrix, before the training is developed and implemented. An assessment is signed and never
 * changed; "matrix update needed" stays open until an effective matrix of the department contains the document, which the server checks. A department that needs training then sends Document Control
 * the list of the people to be trained ({@link TrainingRequiredListService}). Whether a revision requires training is not typed by anybody: it follows from the assessments.
 */
@Service
public class TrainingImpactService {
    static final String TYPE = "TRAINING_IMPACT_ASSESSMENT";
    static final Set<String> OUTCOMES = Set.of("MATRIX_UPDATE_NEEDED", "MATRIX_ALREADY_COVERS", "NO_TRAINING_IMPACT");
    /** What the screen sends when training is needed: the server resolves it to MATRIX_UPDATE_NEEDED or MATRIX_ALREADY_COVERS by what the effective matrix holds for the positions named. */
    static final String TRAINING_NEEDED = "TRAINING_NEEDED";
    /** The outcomes that mean the department needs training on the document. */
    static final Set<String> NEEDS_TRAINING = Set.of("MATRIX_UPDATE_NEEDED", "MATRIX_ALREADY_COVERS");

    public record AssessRequest(String outcome, String reason, List<UUID> positionIds, String signatureToken) {}

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final TrainingStore store;
    private final ElectronicSignatureService signatures;
    private final ObjectMapper json = new ObjectMapper();
    /** Opens or closes the training of the document as the assessments say; absent in a unit test of the rules. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingDocumentIntegrationService integration;

    public TrainingImpactService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, ElectronicSignatureService signatures) {
        this.jdbc = jdbc;
        this.access = access;
        this.store = store;
        this.signatures = signatures;
    }

    /** The statuses of the training activity in which the impact can still be assessed: before the participants are notified (SOP.0003 5.3.1: before the training is developed and implemented). */
    static final Set<String> ASSESSABLE = Set.of("RESERVED", "PLANNED", "PENDING_APPROVAL");
    private static final String ASSESSABLE_SQL = ASSESSABLE.stream().sorted().map(s -> "'" + s + "'").collect(java.util.stream.Collectors.joining(", "));

    /**
     * The training activity of a revision, the one definition used everywhere: the latest activity of the revision that is not cancelled and is not the child of another. The lines of the queue
     * (assess, the list of the people) and the Distribution List of the revision both read the activity this way, so the two never disagree about it.
     */
    public static final String ACTIVITY_OF_REVISION = "select a.status from training_activities a where a.revision_id = ? and a.parent_activity_id is null and a.status <> 'CANCELLED' order by a.created_at desc limit 1";

    /**
     * SQL (one parameter, the revision id) that says whether the training of the revision has begun: its activity is past the statuses in which the impact can still be assessed, that is, the participants
     * were notified or it went on further. Once it has, the impact, the list of the people and the Distribution List of the revision cannot be changed (SOP.0003 5.3.4).
     */
    public static String trainingBegunSql() {
        return "select exists (select 1 from (" + ACTIVITY_OF_REVISION + ") act where act.status not in (" + ASSESSABLE_SQL + "))";
    }

    /**
     * One line for each department of the Distribution List of a document or revision. {@code impact_status}: PENDING (not assessed), MATRIX_UPDATE_PENDING (the assessment says the matrix must be
     * updated and no effective matrix of the department has the document), DONE. {@code assessable}: the revision is not final and the participants of its training are not notified.
     * {@code list_pending}: the department needs training and has not sent Document Control the current list of the people (only for assessments made through the Distribution List).
     */
    static final String BASE = """
        select dist.id, dist.document_id, dist.revision_id, doc.document_number, doc.document_name, rev.revision_number, rev.status_code as revision_status,
               act.id as activity_id, act.training_number, act.status as activity_status, act.kind_reason,
               case when act.id is null then null else training_activity_topics(act.id) end as training_topics,
               d.id as assessing_department_id, d.name as department_name, (dist.department_id = doc.department_id) as owner_department, dist.added_at as created_at,
               x.outcome, x.assessed_at, ux.full_name as assessed_by_name, x.reason as assessment_reason, (x.distribution_id is not null) as new_style,
               case when x.id is null then 'PENDING'
                    when x.outcome = 'MATRIX_UPDATE_NEEDED' and not exists (select 1 from training_effective_requirements r where r.department_id = d.id and r.document_id = dist.document_id) then 'MATRIX_UPDATE_PENDING'
                    else 'DONE' end as impact_status,
               coalesce(x.outcome in ('MATRIX_UPDATE_NEEDED', 'MATRIX_ALREADY_COVERS'), false) as needs_training,
               ((rev.id is null or rev.status_code not in ('EFFECTIVE', 'OBSOLETED', 'CLOSED_CANCELLED')) and (act.id is null or act.status in (@ASSESSABLE@))) as assessable,
               coalesce(rp.n, 0) as required_count, sub.submitted_at as list_submitted_at,
               (x.distribution_id is not null and coalesce(x.outcome in ('MATRIX_UPDATE_NEEDED', 'MATRIX_ALREADY_COVERS'), false) and (sub.people_hash is null or sub.people_hash <> rp.hash)) as list_pending
          from document_distribution dist
          join documents doc on doc.id = dist.document_id and not doc.is_template
          join departments d on d.id = dist.department_id
          left join document_revisions rev on rev.id = dist.revision_id
          left join lateral (select a.* from training_activities a where a.document_id = dist.document_id and a.parent_activity_id is null and a.status <> 'CANCELLED'
                                and a.revision_id is not distinct from dist.revision_id order by a.created_at desc limit 1) act on true
          left join lateral (select i.* from training_impact_assessments i
                              where i.distribution_id = dist.id
                                 or (i.distribution_id is null and act.id is not null and i.activity_id = act.id and coalesce(i.department_id, act.organizer_department_id) = dist.department_id)
                              order by i.assessed_at desc limit 1) x on true
          left join app_users ux on ux.id = x.assessed_by
          left join lateral (select count(*) as n, md5(coalesce(string_agg(p.person_user_id::text, ',' order by p.person_user_id::text), '')) as hash from training_required_people p where p.distribution_id = dist.id) rp on true
          left join lateral (select s.submitted_at, s.people_hash from training_list_submissions s where s.distribution_id = dist.id order by s.submitted_at desc limit 1) sub on true
         where (rev.id is null or rev.status_code <> 'CLOSED_CANCELLED') and not (coalesce(rev.status_code, '') = 'OBSOLETED' and x.id is null)
        """.replace("@ASSESSABLE@", ASSESSABLE_SQL);

    /** One line of the queue by the id of the line of the Distribution List; the person is not told whether it exists when they may not see it. */
    Map<String, Object> line(UUID distributionId) {
        List<Map<String, Object>> rows = jdbc.queryForList("select l.* from (" + BASE + ") l where l.id = ?", distributionId);
        if (rows.isEmpty()) throw new SecurityException(TrainingAccess.DENIED);
        return rows.getFirst();
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ what the other parts ask

    /**
     * True when the person may open at least one Document Impact Assessment line of this document (the read of {@link #detail}: permission to see the matrix and the scope of the assessing
     * department). The Audit Trail tab of a line shows the entries of its document, so whoever may open the line reads them (owner 2026-12-04: "whoever can open it sees its audit trail").
     */
    @Transactional(readOnly = true)
    public boolean canOpenALineOf(UserAccount actor, UUID documentId) {
        if (actor == null || documentId == null || !access.has(actor, "training.matrix.view", "training.matrix.manage")) return false;
        for (UUID department : jdbc.queryForList("select distinct l.assessing_department_id from (" + BASE + ") l where l.document_id = ? and l.assessing_department_id is not null", UUID.class, documentId)) {
            if (access.inScope(actor, department)) return true;
        }
        return false;
    }

    /**
     * What stops the participants of a training from being notified: a department of the document has not assessed its impact on the matrix (TRAINING_IMPACT_NOT_ASSESSED), or the assessment says the
     * matrix must be updated and no effective matrix of the department has the document yet (TRAINING_MATRIX_NOT_UPDATED). SOP.0003 5.3.1: the department assesses the impact, names the positions and
     * updates the matrix before the training is developed and implemented; and a department that needs training has not sent its list of people (TRAINING_DEPARTMENT_LIST_NOT_SENT, SOP.0003 5.3.4).
     * Null when nothing stops it, and for a training that does not come from a document.
     */
    @Transactional(readOnly = true)
    public String notifyBlocker(UUID activityId) {
        List<String> rows = jdbc.queryForList("select l.impact_status from (" + BASE + ") l where l.activity_id = ?", String.class, activityId);
        if (rows.contains("PENDING")) return "TRAINING_IMPACT_NOT_ASSESSED";
        if (rows.contains("MATRIX_UPDATE_PENDING")) return "TRAINING_MATRIX_NOT_UPDATED";
        // SOP.0003 5.3.4: every department that needs training has sent Document Control the list of its people before the training goes on
        List<String> notSent = jdbc.queryForList("select l.department_name from (" + BASE + ") l where l.activity_id = ? and l.list_pending", String.class, activityId);
        if (!notSent.isEmpty()) return "TRAINING_DEPARTMENT_LIST_NOT_SENT";
        return null;
    }

    /** The lines of a document or revision whose department has not assessed yet. */
    @Transactional(readOnly = true)
    public List<UUID> unassessedLines(UUID documentId, UUID revisionId) {
        return jdbc.queryForList("select l.id from (" + BASE + ") l where l.document_id = ? and l.revision_id is not distinct from ? and l.impact_status = 'PENDING' order by l.department_name", UUID.class, documentId, revisionId);
    }

    /** What the departments of a revision still have to do before its approval can be completed, in words; empty when nothing. */
    @Transactional(readOnly = true)
    public List<String> readinessProblems(UUID documentId, UUID revisionId) {
        List<String> notAssessed = jdbc.queryForList("select l.department_name from (" + BASE + ") l where l.document_id = ? and l.revision_id is not distinct from ? and l.impact_status = 'PENDING' order by l.department_name",
                String.class, documentId, revisionId);
        List<String> notSent = jdbc.queryForList("select l.department_name from (" + BASE + ") l where l.document_id = ? and l.revision_id is not distinct from ? and l.list_pending order by l.department_name",
                String.class, documentId, revisionId);
        List<String> out = new ArrayList<>();
        if (!notAssessed.isEmpty()) out.add("The department(s) " + String.join(", ", notAssessed) + " have not assessed the impact of this document on the training matrix (SOP.0003 5.3.1).");
        if (!notSent.isEmpty()) out.add("The department(s) " + String.join(", ", notSent) + " need training and have not sent Document Control the list of the people to be trained (SOP.0003 5.3.4).");
        return out;
    }

    /** The departments of an activity that need training and sent their list: one map each with the department, its head (the proposed trainer) and the line, the owner department first. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> linesNeedingTraining(UUID activityId) {
        return jdbc.queryForList("""
            select l.assessing_department_id as department_id, l.department_name, l.id as distribution_id,
                   (select u.id from app_users u join departments dd on dd.department_head_id = u.id where dd.id = l.assessing_department_id and u.status = 'Active') as head_id
              from (""" + BASE + """
                   ) l
             where l.activity_id = ? and l.needs_training and l.new_style and exists (select 1 from training_list_submissions s where s.distribution_id = l.id)
             order by l.owner_department desc, l.department_name
            """, activityId);
    }

    /** Whether any department of the document or revision needs training, from the latest assessment of each. */
    @Transactional(readOnly = true)
    public boolean anyNeedsTraining(UUID documentId, UUID revisionId) {
        Integer n = jdbc.queryForObject("select count(*) from (" + BASE + ") l where l.document_id = ? and l.revision_id is not distinct from ? and l.needs_training", Integer.class, documentId, revisionId);
        return n != null && n > 0;
    }

    /** For the Distribution List: where each line stands (the {@code id} is the line of the list). */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> states(UUID documentId, UUID revisionId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("select l.* from (" + BASE + ") l where l.document_id = ? and l.revision_id is not distinct from ?", documentId, revisionId)) {
            String impact = String.valueOf(row.get("impact_status"));
            boolean listPending = Boolean.TRUE.equals(row.get("list_pending"));
            Map<String, Object> state = new LinkedHashMap<>();
            state.put("id", row.get("id"));
            state.put("impactStatus", impact);
            state.put("outcome", row.get("outcome"));
            state.put("assessedAt", row.get("assessed_at") == null ? null : String.valueOf(row.get("assessed_at")));
            state.put("assessedByName", row.get("assessed_by_name"));
            state.put("needsTraining", Boolean.TRUE.equals(row.get("needs_training")));
            state.put("requiredCount", row.get("required_count"));
            state.put("listSubmittedAt", row.get("list_submitted_at") == null ? null : String.valueOf(row.get("list_submitted_at")));
            state.put("listPending", listPending);
            state.put("activityId", row.get("activity_id"));
            state.put("activityStatus", row.get("activity_status"));
            state.put("trainingNumber", row.get("training_number"));
            state.put("stage", "PENDING".equals(impact) ? "ASSESSMENT_PENDING" : listPending ? "LIST_PENDING" : "MATRIX_UPDATE_PENDING".equals(impact) ? "MATRIX_PENDING" : "DONE");
            out.add(state);
        }
        return out;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ the queue

    private UUID department(UserAccount actor, UUID departmentId) {
        access.require(actor, "training.matrix.view", "training.matrix.manage");
        UUID department = departmentId != null ? departmentId : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireScope(actor, department);
        return department;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID departmentId, String status, String search, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, departmentId, status, null, search, sortBy, sortDirection, page, limit);
    }

    /** {@code activityStatus} is the Training Status: the status of the training activity of the line (a machine value of the activity lifecycle). An unknown value is refused. */
    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID departmentId, String status, String activityStatus, String search, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, departmentId, status, activityStatus, search, false, sortBy, sortDirection, page, limit);
    }

    /** {@code waitingForMe}: the lines of the person's own department that can still be acted on; nothing for a person who may not assess. */
    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID departmentId, String status, String activityStatus, String search, boolean waitingForMe, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, departmentId, status, activityStatus, search, waitingForMe, null, sortBy, sortDirection, page, limit);
    }

    /**
     * The values of the filter "Action Needed" (a machine value, never the words on the screen): the same values as the column of that name ({@code next_action}), so that what the filter offers is what the
     * column shows. ASSESSABLE (every line the department can still act on) is kept for the callers that asked for it before.
     */
    static final Set<String> NEEDS = Set.of("ASSESSABLE", "DEVIATION", "ASSESS", "UPDATE_MATRIX", "SEND_LIST", "AWAITING_ASSESSMENT", "AWAITING_LIST");

    /** The condition of the lines whose {@code next_action} is the value; the same rules as the column, written once for the filter. {@code mine}: the person manages the matrix of this very department. */
    static String needsCondition(String needs, boolean mine) {
        String assessable = "l.assessable and ";
        return switch (needs) {
            case "ASSESSABLE" -> " and l.assessable and (l.impact_status <> 'DONE' or l.list_pending)";
            case "DEVIATION" -> " and not l.assessable and l.impact_status <> 'DONE'";
            case "ASSESS" -> " and " + assessable + "l.impact_status = 'PENDING'" + (mine ? "" : " and false");
            case "AWAITING_ASSESSMENT" -> " and " + assessable + "l.impact_status = 'PENDING'" + (mine ? " and false" : "");
            case "SEND_LIST" -> " and " + assessable + "l.impact_status <> 'PENDING' and l.list_pending" + (mine ? "" : " and false");
            case "AWAITING_LIST" -> " and " + assessable + "l.impact_status <> 'PENDING' and l.list_pending" + (mine ? " and false" : "");
            case "UPDATE_MATRIX" -> " and " + assessable + "l.impact_status = 'MATRIX_UPDATE_PENDING' and not l.list_pending";
            default -> throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
        };
    }

    /**
     * {@code needs}: ASSESSABLE = the department can still act (assess the impact, send the list of the people, update the matrix); DEVIATION = not done and the training was already
     * implemented, so it can no longer be assessed here (a deviation from SOP.0003 5.3.1). It does not depend on who asks. Null or blank = no filter.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID departmentId, String status, String activityStatus, String search, boolean waitingForMe, String needs, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, departmentId, false, status, activityStatus, search, waitingForMe, needs, sortBy, sortDirection, page, limit);
    }

    /**
     * {@code allDepartments}: the lines of every department in one list, only for a person who holds the all-department scope ({@link TrainingAccess#SCOPE_ALL}); anybody else is refused, whatever
     * the screen offered. The department of the line is a column of the list.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, UUID departmentId, boolean allDepartments, String status, String activityStatus, String search, boolean waitingForMe, String needs, String sortBy, String sortDirection, int page, int limit) {
        // DEC-TRAINING-2026-12-01-02: the lines of any department can be looked at in the list (read only); the own department is the default, and what a line opens is checked per line (canOpen)
        access.require(actor, "training.matrix.view", "training.matrix.manage");
        boolean manage = access.has(actor, "training.matrix.manage");
        UUID own = access.departmentOf(actor);
        List<Object> args = new ArrayList<>();
        StringBuilder where;
        // the line is a line of the person's own department that the person may act on (the same rule as next_action), as SQL for every line of the list
        String mineSql;
        if (allDepartments) {
            if (!access.allDepartments(actor)) throw new SecurityException(TrainingAccess.DENIED);
            where = new StringBuilder(" where true");
            mineSql = manage && own != null ? "l.assessing_department_id = '" + own + "'::uuid" : "false";
        } else {
            UUID department = departmentId != null ? departmentId : own;
            if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
            args.add(department);
            where = new StringBuilder(" where l.assessing_department_id = ?");
            mineSql = manage && department.equals(own) ? "true" : "false";
        }
        if (waitingForMe) {
            where.append(" and ").append(mineSql).append(" and l.assessable and (l.impact_status <> 'DONE' or l.list_pending)");
        }
        if (needs != null && !needs.isBlank()) {
            if (!NEEDS.contains(needs)) throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
            where.append(switch (needs) {
                case "ASSESS", "SEND_LIST" -> needsCondition(needs, true) + " and " + mineSql;
                case "AWAITING_ASSESSMENT", "AWAITING_LIST" -> needsCondition(needs, false) + " and not " + mineSql;
                default -> needsCondition(needs, true);
            });
        }
        if (status != null && !status.isBlank()) {
            if (!List.of("PENDING", "MATRIX_UPDATE_PENDING", "DONE", "OPEN").contains(status)) throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
            if ("OPEN".equals(status)) where.append(" and l.impact_status <> 'DONE'");
            else { where.append(" and l.impact_status = ?"); args.add(status); }
        }
        if (activityStatus != null && !activityStatus.isBlank()) {
            if (!List.of("RESERVED", "PLANNED", "PENDING_APPROVAL", "NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION", "COMPLETED", "CANCELLED").contains(activityStatus)) throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
            where.append(" and l.activity_status = ?");
            args.add(activityStatus);
        }
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(coalesce(l.training_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(l.document_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(l.document_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(l.training_topics,'')) like eqms_fold(?) escape '\\')");
            for (int i = 0; i < 4; i++) args.add(like);
        }
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from (" + BASE + ") l" + where, Long.class, args.toArray());
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select l.* from (" + BASE + ") l" + where
                + TrainingRows.orderBy(sortBy, sortDirection, Map.of("trainingNumber", "l.training_number", "documentNumber", "l.document_number", "documentName", "l.document_name", "revisionNumber", "l.revision_number", "activityStatus", "l.activity_status", "departmentName", "l.department_name",
                        "impactStatus", "l.impact_status", "assessedAt", "l.assessed_at", "createdAt", "l.created_at"),
                        // what the department can still act on comes first, then what became a deviation, then what is done
                        "case when l.assessable and (l.impact_status <> 'DONE' or l.list_pending) then 0 when l.impact_status <> 'DONE' then 1 else 2 end, case l.impact_status when 'PENDING' then 0 when 'MATRIX_UPDATE_PENDING' then 1 else 2 end, l.created_at desc, l.id")
                + " limit ? offset ?", args.toArray());
        for (Map<String, Object> row : rows) decorate(actor, row);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    /**
     * What the person may do with one line and what is left to do on it. SOP.0003 5.3.1: the department itself assesses the impact on its matrix; another department can be looked at (all-department
     * scope) but not assessed. {@code can_open}: the person may open the detail of the line (own department, or all departments).
     */
    private void decorate(UserAccount actor, Map<String, Object> row) {
        boolean manage = access.has(actor, "training.matrix.manage");
        UUID own = access.departmentOf(actor);
        boolean assessable = Boolean.TRUE.equals(row.get("assessable"));
        boolean mine = manage && own != null && own.equals(row.get("assessing_department_id")) && assessable;
        String impact = String.valueOf(row.get("impact_status"));
        boolean listPending = Boolean.TRUE.equals(row.get("list_pending"));
        row.put("can_open", access.inScope(actor, (UUID) row.get("assessing_department_id")));
        row.put("can_assess", mine);
        row.put("can_send_list", mine && Boolean.TRUE.equals(row.get("needs_training")));
        // the training was implemented before the impact was assessed or the matrix updated: a deviation from SOP.0003 5.3.1, handled outside this screen (the Deviation module comes later)
        row.put("deviation", !assessable && !"DONE".equals(impact));
        // what is left to do on the line, as a machine value (the screen says it in words): the person's own step, or somebody else's
        row.put("next_action", !assessable && !"DONE".equals(impact) ? "DEVIATION"
                : "PENDING".equals(impact) ? (mine ? "ASSESS" : "AWAITING_ASSESSMENT")
                : assessable && listPending ? (mine ? "SEND_LIST" : "AWAITING_LIST")
                : "MATRIX_UPDATE_PENDING".equals(impact) ? "UPDATE_MATRIX" : "NONE");
    }

    /** How many documents of the department still wait for an impact assessment or for the matrix to be updated. */
    @Transactional(readOnly = true)
    public Map<String, Object> summary(UserAccount actor, UUID departmentId) {
        UUID department = department(actor, departmentId);
        Long pending = jdbc.queryForObject("select count(*) from (" + BASE + ") l where l.assessing_department_id = ? and l.assessable and l.impact_status = 'PENDING'", Long.class, department);
        Long update = jdbc.queryForObject("select count(*) from (" + BASE + ") l where l.assessing_department_id = ? and l.assessable and l.impact_status = 'MATRIX_UPDATE_PENDING'", Long.class, department);
        return Map.of("pending", pending == null ? 0 : pending, "matrixUpdatePending", update == null ? 0 : update);
    }

    /** For the reminder: the departments that have documents waiting, with how many. Not tied to a person; the reminder tells only those who hold the permission. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> waitingByDepartment() {
        return jdbc.queryForList("""
            select l.assessing_department_id as department_id, l.department_name as name, count(*) filter (where l.impact_status = 'PENDING') as pending,
                   count(*) filter (where l.impact_status = 'MATRIX_UPDATE_PENDING') as update_pending
              from (""" + BASE + """
                   ) l
             where l.assessable and l.impact_status <> 'DONE' group by l.assessing_department_id, l.department_name
            """);
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ one line

    private UUID assessingDepartment(UserAccount actor, Map<String, Object> line) {
        access.require(actor, "training.matrix.view", "training.matrix.manage");
        UUID department = (UUID) line.get("assessing_department_id");
        access.requireScope(actor, department);
        return department;
    }

    /** What the person needs to assess: the document, whether an effective matrix of the department already has it and for which positions, and the positions of the department. */
    @Transactional(readOnly = true)
    public Map<String, Object> context(UserAccount actor, UUID distributionId) {
        Map<String, Object> line = line(distributionId);
        UUID department = assessingDepartment(actor, line);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("distributionId", distributionId);
        out.put("activityId", line.get("activity_id"));
        out.put("departmentId", department);
        out.put("departmentName", line.get("department_name"));
        out.put("ownerDepartment", Boolean.TRUE.equals(line.get("owner_department")));
        out.put("trainingNumber", line.get("training_number"));
        out.put("documentNumber", line.get("document_number"));
        out.put("documentName", line.get("document_name"));
        out.put("revisionNumber", line.get("revision_number"));
        UUID documentId = (UUID) line.get("document_id");
        List<Map<String, Object>> matrix = jdbc.queryForList("select v.id, v.version_no from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and m.scope = 'DEPARTMENT' and v.status = 'EFFECTIVE'", department);
        out.put("effectiveMatrix", matrix.isEmpty() ? null : TrainingRows.camel(matrix.getFirst()));
        List<String> inMatrix = jdbc.queryForList("""
            select distinct p.name from training_matrix_rows r join training_matrix_cells c on c.row_id = r.id join training_job_roles p on p.id = c.position_id
              join training_matrix_versions v on v.id = r.version_id and v.status = 'EFFECTIVE' join training_matrices m on m.id = v.matrix_id and m.scope in ('DEPARTMENT','POSITION')
             where m.department_id = ? and r.document_id = ? order by p.name
            """, String.class, department, documentId);
        // the document may be only in the matrix of a senior management position of the department
        boolean rowExists = !inMatrix.isEmpty() || !matrix.isEmpty() && Boolean.TRUE.equals(jdbc.queryForObject("select exists (select 1 from training_matrix_rows r where r.version_id = ? and r.document_id = ?)", Boolean.class, matrix.getFirst().get("id"), documentId));
        out.put("inEffectiveMatrix", rowExists);
        out.put("positionsInMatrix", inMatrix);
        out.put("positions", TrainingRows.camel(jdbc.queryForList("select id, name from training_job_roles where is_active and department_id = ? order by name", department)));
        out.put("latest", TrainingRows.camel(jdbc.queryForList("""
            select i.outcome, i.reason, i.positions, i.assessed_at, u.full_name as assessed_by_name from training_impact_assessments i join app_users u on u.id = i.assessed_by
             where i.distribution_id = ? or (i.distribution_id is null and i.activity_id = ? and coalesce(i.department_id, (select organizer_department_id from training_activities where id = i.activity_id)) = ?)
             order by i.assessed_at desc limit 5
            """, distributionId, line.get("activity_id"), department)));
        return out;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ the departments of a training (DEC-TRAINING-2026-12-02-01)

    /**
     * The departments of the Distribution List that the training of a document belongs to, for the training screen: where each department stands (not assessed, matrix to update, done), whether it
     * needs training, how many people it listed, whether its list was sent, and whether the person may open the line (own department or all departments). A department is only listed for a person who may
     * see the activity (the caller checks); the detail of another department stays closed to them. Empty for a training that does not come from a document.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> departmentLines(UserAccount actor, UUID activityId) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> row : jdbc.queryForList("select l.* from (" + BASE + ") l where l.activity_id = ? order by l.owner_department desc, l.department_name", activityId)) {
            String impact = String.valueOf(row.get("impact_status"));
            boolean listPending = Boolean.TRUE.equals(row.get("list_pending"));
            UUID department = (UUID) row.get("assessing_department_id");
            Map<String, Object> line = new LinkedHashMap<>();
            line.put("id", row.get("id"));
            line.put("departmentName", row.get("department_name"));
            line.put("ownerDepartment", Boolean.TRUE.equals(row.get("owner_department")));
            line.put("impactStatus", impact);
            line.put("outcome", row.get("outcome"));
            line.put("needsTraining", Boolean.TRUE.equals(row.get("needs_training")));
            line.put("requiredCount", row.get("required_count"));
            line.put("listSubmittedAt", row.get("list_submitted_at") == null ? null : String.valueOf(row.get("list_submitted_at")));
            line.put("listPending", listPending);
            line.put("stage", "PENDING".equals(impact) ? "ASSESSMENT_PENDING" : listPending ? "LIST_PENDING" : "MATRIX_UPDATE_PENDING".equals(impact) ? "MATRIX_PENDING" : "DONE");
            boolean canOpen = department != null && access.inScope(actor, department);
            line.put("canOpen", canOpen);
            // the matrix the department must update, opened from its card while the line waits for it
            line.put("matrixVersionId", canOpen && "MATRIX_UPDATE_PENDING".equals(impact) ? matrixVersionToOpen(department) : null);
            out.add(line);
        }
        return out;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------ the detail of one line (DEC-TRAINING-2026-12-01-02)

    /** The line of the queue as the detail screen shows it. The person must be allowed to open it: own department, or all departments; another department is only listed. */
    @Transactional(readOnly = true)
    public Map<String, Object> detail(UserAccount actor, UUID distributionId) {
        Map<String, Object> line = line(distributionId);
        UUID department = assessingDepartment(actor, line);
        decorate(actor, line);
        Map<String, Object> out = new LinkedHashMap<>(TrainingRows.camel(line));
        out.put("positionNames", jdbc.queryForList("""
            select e->>'name' from jsonb_array_elements(coalesce((select i.positions from training_impact_assessments i where i.distribution_id = ? order by i.assessed_at desc limit 1), '[]'::jsonb)) e order by 1
            """, String.class, distributionId));
        List<Map<String, Object>> matrix = jdbc.queryForList("select v.version_no from training_matrix_versions v join training_matrices m on m.id = v.matrix_id where m.department_id = ? and m.scope = 'DEPARTMENT' and v.status = 'EFFECTIVE'", department);
        out.put("effectiveMatrixVersion", matrix.isEmpty() ? null : matrix.getFirst().get("version_no"));
        out.put("matrixVersionId", matrixVersionToOpen(department));
        return out;
    }

    /** The version of the department's matrix to open to update it: the one being prepared or approved if there is one, otherwise the one in use; null when the department has no matrix. */
    private UUID matrixVersionToOpen(UUID department) {
        List<UUID> ids = jdbc.queryForList("""
            select v.id from training_matrix_versions v join training_matrices m on m.id = v.matrix_id
             where m.department_id = ? and m.scope = 'DEPARTMENT' and v.status in ('DRAFT', 'PENDING_REVIEW', 'EFFECTIVE')
             order by case when v.status = 'EFFECTIVE' then 1 else 0 end, v.created_at desc limit 1
            """, UUID.class, department);
        return ids.isEmpty() ? null : ids.getFirst();
    }

    private static final String OF_THE_LINE = " (i.distribution_id = ? or (i.distribution_id is null and i.activity_id = ? and coalesce(i.department_id, (select organizer_department_id from training_activities where id = i.activity_id)) = ?)) ";

    private Map<String, Object> pageOf(List<Map<String, Object>> rows, Long total, int page, int limit) {
        long count = total == null ? 0 : total;
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        result.put("pagination", Map.of("page", page, "limit", limit, "total", count, "totalPages", Math.max(1, (count + limit - 1) / limit)));
        return result;
    }

    /** Every assessment of the line, the latest first: the answer, the Work Positions, the reason (the basis of a signed "no training impact"), who and when, and whether a list was replaced by it. */
    @Transactional(readOnly = true)
    public Map<String, Object> assessments(UserAccount actor, UUID distributionId, int page, int limit) {
        Map<String, Object> line = line(distributionId);
        UUID department = assessingDepartment(actor, line);
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Object[] of = {distributionId, line.get("activity_id"), department};
        Long total = jdbc.queryForObject("select count(*) from training_impact_assessments i where" + OF_THE_LINE, Long.class, of);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select i.id, i.outcome, i.reason, i.assessed_at, u.full_name as assessed_by_name, (i.signature_id is not null) as signed,
                   (select string_agg(e->>'name', ', ' order by e->>'name') from jsonb_array_elements(i.positions) e) as position_names,
                   exists (select 1 from training_required_people_history h where h.assessment_id = i.id) as has_previous_list
              from training_impact_assessments i join app_users u on u.id = i.assessed_by where""" + OF_THE_LINE + " order by i.assessed_at desc, i.id limit ? offset ?",
                distributionId, line.get("activity_id"), department, safeLimit, (safePage - 1) * safeLimit);
        return pageOf(rows, total, safePage, safeLimit);
    }

    /** The list of people that an assessment replaced (the snapshot taken when that assessment was saved); empty when there was no list. */
    @Transactional(readOnly = true)
    public Map<String, Object> assessmentPeople(UserAccount actor, UUID distributionId, UUID assessmentId) {
        Map<String, Object> line = line(distributionId);
        UUID department = assessingDepartment(actor, line);
        Boolean belongs = jdbc.queryForObject("select exists (select 1 from training_impact_assessments i where i.id = ? and" + OF_THE_LINE + ")", Boolean.class, assessmentId, distributionId, line.get("activity_id"), department);
        if (!Boolean.TRUE.equals(belongs)) throw new SecurityException(TrainingAccess.DENIED);
        List<String> found = jdbc.queryForList("select people::text from training_required_people_history where assessment_id = ?", String.class, assessmentId);
        return Map.of("people", found.isEmpty() ? List.of() : parseList(found.getFirst()));
    }

    /** Every list sent to Document Control, the latest first. */
    @Transactional(readOnly = true)
    public Map<String, Object> submissions(UserAccount actor, UUID distributionId, int page, int limit) {
        Map<String, Object> line = line(distributionId);
        assessingDepartment(actor, line);
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from training_list_submissions where distribution_id = ?", Long.class, distributionId);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select s.id, s.submitted_at, u.full_name as submitted_by_name, jsonb_array_length(s.people) as people_count, (s.signature_id is not null) as signed
              from training_list_submissions s join app_users u on u.id = s.submitted_by where s.distribution_id = ? order by s.submitted_at desc, s.id limit ? offset ?
            """, distributionId, safeLimit, (safePage - 1) * safeLimit);
        return pageOf(rows, total, safePage, safeLimit);
    }

    /** The people of one list that was sent, as they were when it was sent. */
    @Transactional(readOnly = true)
    public Map<String, Object> submissionPeople(UserAccount actor, UUID distributionId, UUID submissionId) {
        Map<String, Object> line = line(distributionId);
        assessingDepartment(actor, line);
        List<String> found = jdbc.queryForList("select people::text from training_list_submissions where id = ? and distribution_id = ?", String.class, submissionId, distributionId);
        if (found.isEmpty()) throw new SecurityException(TrainingAccess.DENIED);
        return Map.of("people", parseList(found.getFirst()));
    }

    private List<Object> parseList(String text) {
        try { return json.readValue(text, new com.fasterxml.jackson.core.type.TypeReference<List<Object>>() {}); }
        catch (JsonProcessingException e) { throw new IllegalStateException(e); }
    }

    /**
     * The Work Positions of the department that can be named in the assessment, one page at a time: the search (name or code), the sort and the paging are done here, so a department with many
     * positions is not sent whole. {@code inMatrix} tells whether the effective matrix of the department already has the document for that position.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> positions(UserAccount actor, UUID distributionId, String search, String sortBy, String sortDirection, int page, int limit) {
        Map<String, Object> line = line(distributionId);
        UUID department = assessingDepartment(actor, line);
        List<Object> args = new ArrayList<>();
        String inMatrix = """
            exists (select 1 from training_matrix_cells c join training_matrix_rows r on r.id = c.row_id join training_matrix_versions v on v.id = r.version_id
                     where v.status = 'EFFECTIVE' and v.matrix_id in (select m.id from training_matrices m where m.department_id = p.department_id and m.scope in ('DEPARTMENT','POSITION')) and r.document_id = ? and c.position_id = p.id)
            """;
        args.add(line.get("document_id"));
        List<Object> filterArgs = new ArrayList<>();
        filterArgs.add(department);
        StringBuilder where = new StringBuilder(" where p.is_active and p.department_id = ?");
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(p.name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(p.code,'')) like eqms_fold(?) escape '\\')");
            filterArgs.add(like);
            filterArgs.add(like);
        }
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from training_job_roles p" + where, Long.class, filterArgs.toArray());
        args.addAll(filterArgs);
        args.add(safeLimit);
        args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("select p.id, p.code, p.name, " + inMatrix + " as in_matrix from training_job_roles p" + where
                + TrainingRows.orderBy(sortBy, sortDirection, Map.of("name", "p.name", "code", "p.code", "inMatrix", "in_matrix"), "p.name")
                + " limit ? offset ?", args.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", TrainingRows.camel(rows));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    @Transactional
    public Map<String, Object> assess(UserAccount actor, UUID distributionId, AssessRequest request) {
        // the line is locked: two heads of the same department, or the Officer taking the department off the list, cannot interleave with the assessment
        jdbc.queryForList("select id from document_distribution where id = ? for update", distributionId);
        Map<String, Object> line = line(distributionId);
        UUID department = (UUID) line.get("assessing_department_id");
        UUID documentId = (UUID) line.get("document_id");
        UUID revisionId = (UUID) line.get("revision_id");
        access.require(actor, "training.matrix.manage");
        // only a person of the department assesses (SOP.0003 5.3.1); the permission to see every department lets a person look, not assess
        if (!access.inOwnDepartment(actor, department)) throw new SecurityException(TrainingAccess.DENIED);
        if (!Boolean.TRUE.equals(line.get("assessable"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_IMPACT_AFTER_NOTICE");
        if (request == null || request.outcome() == null || !(OUTCOMES.contains(request.outcome()) || TRAINING_NEEDED.equals(request.outcome()))) throw new IllegalArgumentException("TRAINING_IMPACT_OUTCOME_INVALID");
        // SOP.0003 5.3.1: training is needed (the positions are named) or it is not required, and then the basis (e.g. the impact assessment of Change Control) is written; nothing else is asked for
        String reason = request.reason() == null ? "" : request.reason().trim();
        if ("NO_TRAINING_IMPACT".equals(request.outcome()) && reason.isEmpty()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        // Owner decision 2026-12-01 (DEC-TRAINING-2026-12-01-01): the assessment is signed only when it says that no training is required (the decision that leaves a controlled document untrained, with its basis in
        // the reason of the signature). "Training is needed" is not signed here: the list of the people the department sends to Document Control is signed, and the matrix update is signed by its approvers.
        boolean signed = "NO_TRAINING_IMPACT".equals(request.outcome());
        if (signed && (request.signatureToken() == null || request.signatureToken().isBlank())) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        Set<UUID> wanted = new LinkedHashSet<>(request.positionIds() == null ? List.<UUID>of() : request.positionIds());
        List<Map<String, Object>> chosen = new ArrayList<>();
        for (UUID positionId : wanted) {
            List<Map<String, Object>> found = jdbc.queryForList("select id, name from training_job_roles where id = ? and is_active and department_id = ?", positionId, department);
            if (found.isEmpty()) throw new IllegalArgumentException("TRAINING_IMPACT_POSITION_INVALID");
            chosen.add(Map.of("id", String.valueOf(positionId), "name", String.valueOf(found.getFirst().get("name"))));
        }
        String outcome = request.outcome();
        if (TRAINING_NEEDED.equals(outcome)) {
            // one answer for the person: training is needed for these positions. The system tells whether the effective matrix already has the document for all of them (nothing to update) or not (the matrix must be updated)
            if (chosen.isEmpty()) throw new IllegalArgumentException("TRAINING_IMPACT_POSITION_REQUIRED");
            String marks = String.join(",", java.util.Collections.nCopies(chosen.size(), "?"));
            List<Object> args = new ArrayList<>(List.of(department, documentId));
            for (Map<String, Object> position : chosen) args.add(UUID.fromString(String.valueOf(position.get("id"))));
            Long covered = jdbc.queryForObject("""
                select count(distinct c.position_id) from training_matrix_cells c join training_matrix_rows r on r.id = c.row_id join training_matrix_versions v on v.id = r.version_id
                 where v.status = 'EFFECTIVE' and v.matrix_id in (select m.id from training_matrices m where m.department_id = ? and m.scope in ('DEPARTMENT','POSITION')) and r.document_id = ? and c.position_id in (""" + marks + ")", Long.class, args.toArray());
            outcome = covered != null && covered == chosen.size() ? "MATRIX_ALREADY_COVERS" : "MATRIX_UPDATE_NEEDED";
        }
        if ("MATRIX_UPDATE_NEEDED".equals(outcome) && chosen.isEmpty()) throw new IllegalArgumentException("TRAINING_IMPACT_POSITION_REQUIRED");
        if ("MATRIX_ALREADY_COVERS".equals(outcome) && !Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists (select 1 from training_effective_requirements r where r.department_id = ? and r.document_id = ?)", Boolean.class, department, documentId))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_IMPACT_NOT_IN_MATRIX");
        }
        UUID id = UUID.randomUUID();
        String number = String.valueOf(line.get("document_number"));
        UUID signature = !signed ? null : signatures.createEntitySignature(TYPE, id, number + " impact on the matrix (" + line.get("department_name") + ")", actor, request.signatureToken(), "TRAINING_IMPACT_ASSESSED",
                "Training Management: impact of the document on the training matrix", null, null, null).getId();
        String positions;
        try { positions = json.writeValueAsString(chosen); } catch (JsonProcessingException e) { throw new IllegalStateException(e); }
        jdbc.update("insert into training_impact_assessments(id, activity_id, outcome, reason, positions, assessed_by, signature_id, department_id, distribution_id) values (?,?,?,?,cast(? as jsonb),?,?,?,?)",
                id, line.get("activity_id"), outcome, reason, positions, actor.getId(), signature, department, distributionId);
        boolean needs = NEEDS_TRAINING.contains(outcome);
        // DEC-TRAINING-2026-12-01-02: the list this assessment replaces is kept (immutable), linked to the new assessment
        jdbc.update("""
            insert into training_required_people_history(id, distribution_id, assessment_id, people, taken_by)
            select gen_random_uuid(), ?, ?, jsonb_agg(jsonb_build_object('fullName', u.full_name, 'email', u.email, 'employeeCode', u.employee_code, 'source', p.source, 'reason', p.reason) order by u.full_name), ?
              from training_required_people p join app_users u on u.id = p.person_user_id where p.distribution_id = ? having count(*) > 0
            """, distributionId, id, actor.getId(), distributionId);
        // the people to be trained: those who hold the positions named (the head changes the list and sends it to Document Control); nobody when the department needs no training
        jdbc.update("delete from training_required_people where distribution_id = ? and (source = 'POSITION' or ?)", distributionId, !needs);
        if (needs && !chosen.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(chosen.size(), "?"));
            List<Object> args = new ArrayList<>();
            args.add(distributionId);
            args.add(actor.getId());
            for (Map<String, Object> position : chosen) args.add(UUID.fromString(String.valueOf(position.get("id"))));
            args.add(department);
            args.add(department);
            jdbc.update("""
                insert into training_required_people(id, distribution_id, person_user_id, source, created_by)
                select gen_random_uuid(), ?, u.id, 'POSITION', ? from training_person_positions pp join app_users u on u.id = pp.person_user_id
                 where pp.valid_to is null and u.status in ('Active', 'Suspended') and pp.position_id in (""" + marks + """
                )
                   and """ + TrainingRequiredListService.OF_THE_DEPARTMENT + """
                on conflict (distribution_id, person_user_id) do nothing
                """, args.toArray());
        }
        // whether the revision requires training, and the training itself (its number, its activity), follow from the assessments of all the departments
        UUID activityId = integration == null ? (UUID) line.get("activity_id") : integration.refreshTraining(documentId, revisionId, actor);
        List<AuditTrailChangeResponse> changes = new ArrayList<>(List.of(
                new AuditTrailChangeResponse("Department", null, String.valueOf(line.get("department_name"))),
                new AuditTrailChangeResponse("Impact on the training matrix", null, outcome.replace('_', ' ').toLowerCase(Locale.ROOT)),
                new AuditTrailChangeResponse("Positions to be trained", null, chosen.isEmpty() ? "none" : String.join(", ", chosen.stream().map(c -> String.valueOf(c.get("name"))).toList()))));
        if (!reason.isEmpty()) changes.add(new AuditTrailChangeResponse("Reason", null, reason));
        String comment = "Impact of " + number + " on the training matrix of " + line.get("department_name") + " assessed by " + actor.getFullName();
        if (activityId != null) {
            Map<String, Object> activity = store.activity(activityId).orElse(null);
            if (activity != null) {
                store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "IMPACT_ASSESSED", Map.of("outcome", outcome, "department", String.valueOf(line.get("department_name"))), actor.getId());
                store.auditActivity(actor, activity, "TRAINING_IMPACT_ASSESSED", null, null, comment, changes);
            }
        }
        store.auditService().logAs(actor, "DOCUMENT", number, documentId, "TRAINING_IMPACT_ASSESSED", null, null, comment, changes);
        return context(actor, distributionId);
    }
}
