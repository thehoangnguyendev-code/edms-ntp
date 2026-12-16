package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ElectronicSignatureService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The training requirement (APD.0118, SOP.0003 section 5.2): the plan of the trainings of a year. One person prepares it, a second reviews and a third approves,
 * each with a signature and each chosen from the people eligible for the step. After approval the plan is frozen; the QA person records what was done: the
 * activity opened for a line, a postponement to the next month with its reason, and the QA comment and signature once the training is completed.
 */
@Service
public class TrainingRequirementService {
    private String personName(UUID userId) {
        List<String> names = userId == null ? List.of() : jdbc.queryForList("select full_name from app_users where id=?", String.class, userId);
        return names.isEmpty() ? String.valueOf(userId) : names.getFirst();
    }

    private static final String TYPE = "TRAINING_REQUIREMENT";

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final TrainingApprovalService approvals;
    private final TrainingShadow shadow;
    private final ElectronicSignatureService signatures;
    private final AuditTrailService audit;
    private final TrainingActivityService activities;
    private final TrainingNotifier notifier;
    private final TrainingPreparers preparers;
    private final com.eqms.repository.UserAccountRepository users;

    /** The code of a record is made by the rule of Training Administration (Code Rules). */
    @org.springframework.beans.factory.annotation.Autowired
    private TrainingCodeService codes;

    public TrainingRequirementService(JdbcTemplate jdbc, TrainingAccess access, TrainingApprovalService approvals, ElectronicSignatureService signatures, AuditTrailService audit,
                                      TrainingActivityService activities, TrainingNotifier notifier, com.eqms.repository.UserAccountRepository users, TrainingShadow shadow, TrainingPreparers preparers) {
        this.jdbc = jdbc;
        this.access = access;
        this.approvals = approvals;
        this.shadow = shadow;
        this.signatures = signatures;
        this.audit = audit;
        this.activities = activities;
        this.notifier = notifier;
        this.preparers = preparers;
        this.users = users;
    }

    public record CreateRequest(Integer year, String kind, LocalDate dueBy, LocalDate reviewCompletedOn) {}
    /** periodicReviewId: the periodic review a SOP of a periodic requirement was taken from, if it was taken from one. */
    public record LineRequest(LocalDate plannedMonth, String topicText, UUID documentId, UUID periodicReviewId) {
        public LineRequest(LocalDate plannedMonth, String topicText, UUID documentId) { this(plannedMonth, topicText, documentId, null); }
    }
    /** The reviewer and the approver are chosen while the requirement is a draft and are saved with it (as for a document revision). */
    public record SaveRequest(Integer version, LocalDate dueBy, List<LineRequest> lines, UUID reviewerUserId, UUID approverUserId) {
        public SaveRequest(Integer version, LocalDate dueBy, List<LineRequest> lines) { this(version, dueBy, lines, null, null); }
    }
    public record SubmitRequest(Integer version, String signatureToken) {}
    public record SignRequest(Integer version, String signatureToken) {}
    public record RejectRequest(Integer version, String reason, String signatureToken) {}
    public record TransferRequest(Integer version, UUID userId, String reason) {}
    public record PostponeRequest(String reason) {}
    public record QaRequest(String comment, String signatureToken) {}

    // ----------------------------------------------------------------------------------------------------------------------------- reading

    /** More filters of the list; dates are ISO yyyy-MM-dd and both days of a range are included. */
    public record ListFilters(String kind, UUID departmentId, String dueFrom, String dueTo, String createdFrom, String createdTo, boolean waitingForMe, UUID reviewerId, UUID approverId) {
        public static final ListFilters NONE = new ListFilters(null, null, null, null, null, null);
        /** Only the requirements that wait for the person who asks. */
        public static final ListFilters WAITING = new ListFilters(null, null, null, null, null, null, true, null, null);
        public ListFilters(String kind, UUID departmentId, String dueFrom, String dueTo, String createdFrom, String createdTo) {
            this(kind, departmentId, dueFrom, dueTo, createdFrom, createdTo, false, null, null);
        }
    }

    /**
     * The requirements a person may see: all departments for those who read them all, otherwise the own department and the requirements of the whole plant: each of them for
     * those who may prepare requirements and for the persons named on it, and for everybody else once it is effective (SOP.0003 5.3.2).
     */
    private TrainingListFilter visibleTo(UserAccount actor) {
        TrainingListFilter filter = new TrainingListFilter();
        if (!access.readsAllDepartments(actor)) {
            UUID own = access.departmentOf(actor);
            UUID department = own == null ? new UUID(0, 0) : own;
            if (access.has(actor, "training.requirement.prepare")) filter.raw("(r.department_id = ? or r.plant_wide)", department);
            else filter.raw("(r.department_id = ? or (r.plant_wide and (r.status = 'EFFECTIVE' or ? in (r.reviewer_user_id, r.approver_user_id))))", department, actor.getId());
        }
        return filter;
    }

    /** The people the list can be filtered by (the reviewers and approvers of the requirements this person may see), and how many wait for this person. */
    @Transactional(readOnly = true)
    public Map<String, Object> listPeople(UserAccount actor) {
        access.require(actor, "training.requirement.view", "training.requirement.prepare", "training.requirement.review", "training.requirement.approve");
        Map<String, Object> result = new LinkedHashMap<>();
        for (String role : List.of("reviewer", "approver")) {
            TrainingListFilter filter = visibleTo(actor);
            String where = filter.where();
            result.put(role + "s", jdbc.queryForList("select u.id, u.full_name as name from app_users u where u.id in (select r." + role + "_user_id from training_requirements r" + where + ") order by u.full_name, u.id", filter.args().toArray()));
        }
        for (String[] step : new String[][] {{"pendingReview", "PENDING_REVIEW", "reviewer"}, {"pendingApproval", "PENDING_APPROVAL", "approver"}}) {
            TrainingListFilter filter = visibleTo(actor);
            filter.equal("r.status", step[1]).equal("r." + step[2] + "_user_id", actor.getId());
            String where = filter.where();
            result.put(step[0], jdbc.queryForObject("select count(*) from training_requirements r" + where, Long.class, filter.args().toArray()));
        }
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, Integer year, String status, String search, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, year, status, search, ListFilters.NONE, sortBy, sortDirection, page, limit);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, Integer year, String status, String search, ListFilters more, String sortBy, String sortDirection, int page, int limit) {
        access.require(actor, "training.requirement.view", "training.requirement.prepare", "training.requirement.review", "training.requirement.approve");
        ListFilters extra = more == null ? ListFilters.NONE : more;
        TrainingListFilter filter = visibleTo(actor);
        filter.equal("r.reviewer_user_id", extra.reviewerId()).equal("r.approver_user_id", extra.approverId());
        if (extra.waitingForMe()) filter.raw(TrainingWaiting.requirement("r"), actor.getId(), actor.getId());
        filter.equal("r.year", year).equal("r.status", status).equal("r.kind", extra.kind()).equal("r.department_id", extra.departmentId())
                .contains(search, "r.request_no", "(select dd.name from departments dd where dd.id = r.department_id)", "(select u.full_name from app_users u where u.id = r.created_by)")
                .dateRange("r.due_by", extra.dueFrom(), extra.dueTo()).timeRange("r.created_at", extra.createdFrom(), extra.createdTo());
        String where = filter.where();
        List<Object> args = filter.args();
        Long total = jdbc.queryForObject("select count(*) from training_requirements r" + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        args.add(safeLimit); args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select r.id, r.request_no, r.year, r.kind, r.status, r.due_by, r.department_id, r.plant_wide, r.reviewer_user_id, r.approver_user_id, d.name as department_name, r.created_at, (select u.full_name from app_users u where u.id = r.created_by) as created_by_name,
                   (select count(*) from training_requirement_lines l where l.requirement_id = r.id) as line_count
              from training_requirements r join departments d on d.id = r.department_id""" + where + TrainingRows.orderBy(sortBy, sortDirection, Map.of("requestNo", "r.request_no", "createdByName", "(select u.full_name from app_users u where u.id = r.created_by)", "year", "r.year", "kind", "r.kind", "department", "d.name", "lines", "line_count", "dueBy", "r.due_by", "status", "r.status", "createdAt", "r.created_at"),
                    "r.year desc, r.request_no desc") + " limit ? offset ?", args.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        List<Map<String, Object>> data = TrainingRows.camel(rows);
        // What the person may do with each row, decided here, so the menu of the list shows only what the server would accept.
        for (int i = 0; i < rows.size(); i++) {
            Map<String, Object> caps = capabilities(actor, rows.get(i));
            Map<String, Object> actions = new LinkedHashMap<>();
            actions.put("edit", caps.get("edit"));
            actions.put("review", caps.get("review"));
            actions.put("approve", caps.get("approve"));
            actions.put("track", Boolean.TRUE.equals(caps.get("postpone")) || Boolean.TRUE.equals(caps.get("openActivity")) || Boolean.TRUE.equals(caps.get("qaSign")));
            actions.put("print", "EFFECTIVE".equals(rows.get(i).get("status")));
            data.get(i).put("actions", actions);
        }
        result.put("data", data);
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UserAccount actor, UUID id) {
        return detail(actor, visible(actor, id));
    }

    /**
     * The requirement for reading on screen and as a printed form: also by a department that was sent a copy of it (SOP.0003 5.3.2). Everything else (the changes,
     * the Audit Trail) keeps asking {@link #get}, which a copy does not open.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> open(UserAccount actor, UUID id) {
        Map<String, Object> r = jdbc.queryForList("select * from training_requirements where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        boolean own = access.has(actor, "training.requirement.view", "training.requirement.prepare", "training.requirement.review", "training.requirement.approve") && withinReach(actor, r);
        if (!own && !TrainingCopyService.sentTo(jdbc, access, actor, TYPE, id)) throw new SecurityException(TrainingAccess.DENIED);
        Map<String, Object> out = detail(actor, r);
        if (!own) out.put("copyReader", true);
        return out;
    }

    private Map<String, Object> detail(UserAccount actor, Map<String, Object> r) {
        UUID id = (UUID) r.get("id");
        Map<String, Object> out = TrainingRows.camel(r);
        out.put("departmentName", jdbc.queryForObject("select name from departments where id=?", String.class, r.get("department_id")));
        for (String column : List.of("created_by", "prepared_by", "reviewed_by", "approved_by", "rejected_by")) {
            out.put(column.replace("_by", "ByName").replaceAll("_(\\w)", "$1"), r.get(column) == null ? null : jdbc.queryForObject("select full_name from app_users where id=?", String.class, r.get(column)));
        }
        out.put("missingMandatory", "ANNUAL".equals(r.get("kind")) ? mandatoryMissing((UUID) r.get("id")) : List.of());
        // the documents reviewed in the month of a periodic requirement that is not yet effective and that no requirement holds: a note, not a block
        out.put("reviewedNotIncluded", "SOP_PERIODIC".equals(r.get("kind")) && !"EFFECTIVE".equals(r.get("status")) && r.get("review_completed_on") != null
                ? waitingReviews(YearMonth.from(((java.sql.Date) r.get("review_completed_on")).toLocalDate()).toString()).stream().map(row -> row.get("code") + " — " + row.get("name")).toList()
                : List.of());
        out.put("lines", TrainingRows.camel(jdbc.queryForList("""
            select l.id, l.line_no, l.planned_month, l.topic_text, l.document_id, l.periodic_review_id, l.activity_id, l.postponed_from, l.postpone_reason, l.qa_comment, l.qa_signed_at, l.qa_signature_id,
                   coalesce(l.topic_text, d.document_name) as title, d.document_number as code,
                   a.training_number, a.status as activity_status, a.completed_on as executed_on, qu.full_name as qa_signed_by_name,
                   case when a.status = 'COMPLETED' then 'DONE'
                        when a.id is not null and a.status <> 'CANCELLED' then 'IN_PROGRESS'
                        when l.planned_month + interval '1 month' <= current_date then 'OVERDUE'
                        when l.postponed_from is not null then 'POSTPONED'
                        else 'PLANNED' end as line_status,
                   (l.postponed_from is not null and l.planned_month > l.postponed_from + interval '1 month') as beyond_sop_window
              from training_requirement_lines l left join documents d on d.id = l.document_id
              left join training_activities a on a.id = l.activity_id left join app_users qu on qu.id = l.qa_signed_by
             where l.requirement_id = ? order by l.line_no
            """, id)));
        out.put("approvers", TrainingRows.camel(approvals.assignments(TYPE, id)));
        out.put("reviewerUser", participant((UUID) r.get("reviewer_user_id")));
        out.put("approverUser", participant((UUID) r.get("approver_user_id")));
        out.put("capabilities", withEngine(actor, r, capabilities(actor, r)));
        out.put("workflow", TrainingWorkflows.requirement((String) r.get("status")));
        return out;
    }

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.authorization.EngineCapabilities engineCapabilities;

    /** The buttons follow the decision of the Hybrid engine (EngineCapabilities); the keys that name no action stay as the hints were. */
    private Map<String, Object> withEngine(UserAccount actor, Map<String, Object> row, Map<String, Object> caps) {
        return engineCapabilities == null ? caps : engineCapabilities.apply(actor, "TRAINING_REQUIREMENT", (UUID) row.get("id"), caps,
                Map.of("submit", "SUBMIT", "review", "REVIEW", "approve", "APPROVE", "reject", "REJECT"), Map.of());
    }

    private Map<String, Object> capabilities(UserAccount actor, Map<String, Object> r) {
        String status = String.valueOf(r.get("status"));
        UUID department = (UUID) r.get("department_id");
        boolean prepare = canPrepare(actor, r);
        boolean assignedReview = assigned(actor, (UUID) r.get("id"), "REQUIREMENT_REVIEW");
        boolean assignedApprove = assigned(actor, (UUID) r.get("id"), "REQUIREMENT_APPROVE");
        Map<String, Object> caps = new LinkedHashMap<>();
        boolean mine = TrainingPreparers.isPreparer(actor, r.get("prepared_by"));
        caps.put("edit", prepare && mine && "DRAFT".equals(status));
        caps.put("submit", prepare && mine && "DRAFT".equals(status));
        caps.put("transfer", "DRAFT".equals(status) && access.has(actor, "training.admin.manage"));
        caps.put("review", "PENDING_REVIEW".equals(status) && assignedReview);
        caps.put("approve", "PENDING_APPROVAL".equals(status) && assignedApprove);
        caps.put("reject", Boolean.TRUE.equals(caps.get("review")) || Boolean.TRUE.equals(caps.get("approve")));
        caps.put("postpone", prepare && "EFFECTIVE".equals(status));
        caps.put("openActivity", "EFFECTIVE".equals(status) && access.has(actor, "training.activity.organize") && access.has(actor, "training.code.allocate") && access.inScope(actor, department));
        caps.put("qaSign", "EFFECTIVE".equals(status) && access.has(actor, "training.activity.close") && access.inScope(actor, department));
        return caps;
    }

    private boolean assigned(UserAccount actor, UUID id, String step) {
        return jdbc.queryForObject("select count(*) from training_approval_assignments where object_type=? and object_id=? and step_code=? and status='PENDING' and assignee_user_id=?",
                Integer.class, TYPE, id, step, actor.getId()) > 0;
    }

    /** The contents SOP.0003 5.3.2 names that no line of the requirement covers (a note for the preparer, not a block). */
    private List<String> mandatoryMissing(UUID requirementId) {
        return jdbc.queryForList("""
            select m.name from training_annual_mandatory_topics m
             where m.active and not exists (select 1 from training_requirement_lines l left join documents d on d.id = l.document_id
                                             where l.requirement_id = ? and lower(coalesce(l.topic_text, d.document_name, '')) like '%' || lower(m.keyword) || '%')
             order by m.name
            """, String.class, requirementId);
    }

    /**
     * The documents whose periodic review was recorded without change and that are in no periodic requirement yet: effective, their effective revision asks for training (SOP.0003 5.3.2).
     * One line for the latest review of a document in a month; month is yyyy-MM or null for every month.
     */
    private List<Map<String, Object>> waitingReviews(String month) {
        return jdbc.queryForList("""
            select pr.id as review_id, x.id as document_id, x.document_number as code, x.document_name as name, v.revision_number as version, pr.reviewed_on, x.valid_until,
                   to_char(pr.reviewed_on, 'YYYY-MM') as month
              from document_periodic_reviews pr join documents x on x.id = pr.document_id
                   join document_revisions v on v.document_id = x.id and v.status_code = 'EFFECTIVE' and v.requires_training
             where pr.outcome = 'NO_CHANGE' and x.status_code = 'ACTIVE' and not x.is_template and (cast(? as text) is null or to_char(pr.reviewed_on, 'YYYY-MM') = ?)
               and pr.id = (select p2.id from document_periodic_reviews p2 where p2.document_id = x.id and to_char(p2.reviewed_on, 'YYYY-MM') = to_char(pr.reviewed_on, 'YYYY-MM')
                             order by p2.recorded_at desc limit 1)
               and not exists (select 1 from training_requirement_lines l join training_requirements q on q.id = l.requirement_id
                                where l.periodic_review_id = pr.id or (q.kind = 'SOP_PERIODIC' and l.document_id = x.id and q.year = extract(year from pr.reviewed_on)::int))
             order by pr.reviewed_on, x.document_number
            """, month, month);
    }

    /** The months that have reviewed documents waiting for a periodic requirement, newest first: how many, and the day of the last review. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> reviewMonths(UserAccount actor) {
        access.require(actor, "training.requirement.prepare");
        Map<String, List<Map<String, Object>>> months = new java.util.TreeMap<>(java.util.Comparator.reverseOrder());
        for (Map<String, Object> row : waitingReviews(null)) months.computeIfAbsent(String.valueOf(row.get("month")), k -> new ArrayList<>()).add(row);
        return months.entrySet().stream().map(e -> Map.<String, Object>of("month", e.getKey(), "count", e.getValue().size(),
                "lastReviewedOn", e.getValue().stream().map(row -> ((java.sql.Date) row.get("reviewed_on")).toLocalDate()).max(LocalDate::compareTo).orElseThrow().toString())).toList();
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> reviewedDocuments(UserAccount actor, String month) {
        access.require(actor, "training.requirement.prepare");
        return TrainingRows.camel(waitingReviews(YearMonth.parse(month).toString()));
    }

    /**
     * Annual topics that are not yet in any requirement of the year. For a requirement of the whole plant they come from every department, each topic once, with the
     * departments that require it; a requirement kept by one department (from before 2026-12-14) takes those of that department.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> suggestions(UserAccount actor, Integer year, UUID departmentId) {
        return suggestions(actor, year, departmentId, false);
    }

    @Transactional(readOnly = true)
    public List<Map<String, Object>> suggestions(UserAccount actor, Integer year, UUID departmentId, boolean plantWide) {
        access.require(actor, "training.requirement.prepare");
        int y = year == null ? LocalDate.now(TrainingNumberService.ZONE).getYear() : year;
        if (plantWide) {
            return TrainingRows.camel(jdbc.queryForList("""
                select r.topic_text, r.document_id, coalesce(r.topic_text, d.document_name) as title, d.document_number as code,
                       string_agg(distinct dep.name, ', ' order by dep.name) as departments
                  from training_effective_requirements r join departments dep on dep.id = r.department_id left join documents d on d.id = r.document_id
                 where r.annual_required
                   and not exists (select 1 from training_requirement_lines l join training_requirements q on q.id = l.requirement_id
                                    where q.plant_wide and q.year = ? and (training_topic_key(l.topic_text) = training_topic_key(r.topic_text) or l.document_id = r.document_id))
                 group by r.topic_text, r.document_id, d.document_name, d.document_number
                 order by 3
                """, y));
        }
        UUID department = departmentId != null ? departmentId : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireScope(actor, department);
        return TrainingRows.camel(jdbc.queryForList("""
            select r.topic_text, r.document_id, coalesce(r.topic_text, d.document_name) as title, d.document_number as code
              from training_effective_requirements r
              left join documents d on d.id = r.document_id
             where r.department_id = ? and r.annual_required
               and not exists (select 1 from training_requirement_lines l join training_requirements q on q.id = l.requirement_id
                                where (q.department_id = r.department_id or q.plant_wide) and q.year = ? and (training_topic_key(l.topic_text) = training_topic_key(r.topic_text) or l.document_id = r.document_id))
             order by r.row_no
            """, department, y));
    }

    // ----------------------------------------------------------------------------------------------------------------------------- writing

    @Transactional
    public Map<String, Object> create(UserAccount actor, CreateRequest request) {
        access.require(actor, "training.requirement.prepare");
        if (request == null) throw new IllegalArgumentException("TRAINING_YEAR_INVALID");
        String kind = request.kind() == null ? "ANNUAL" : request.kind();
        if (!Set.of("ANNUAL", "SOP_PERIODIC").contains(kind)) throw new IllegalArgumentException("TRAINING_KIND_INVALID");
        boolean periodic = "SOP_PERIODIC".equals(kind);
        LocalDate reviewDone = periodic ? request.reviewCompletedOn() : null;
        if (periodic && reviewDone == null) throw new IllegalArgumentException("TRAINING_REVIEW_DATE_REQUIRED");
        // a periodic requirement belongs to the year in which the review of the SOPs was completed
        Integer year = periodic ? Integer.valueOf(reviewDone.getYear()) : request.year();
        if (year == null || year < 2000 || year > 2100) throw new IllegalArgumentException("TRAINING_YEAR_INVALID");
        // SOP.0003 5.3.2: the requirement is of the whole plant; the department of who prepares it (Quality Assurance) keeps it
        UUID department = access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        jdbc.queryForObject("select pg_advisory_xact_lock(hashtext(?))", Object.class, "training-requirement-" + year);
        if (!periodic && jdbc.queryForObject("select count(*) from training_requirements where plant_wide and year = ? and kind = 'ANNUAL'", Integer.class, year) > 0) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_PLANT_EXISTS");
        }
        String departmentCode = jdbc.queryForList("select code from departments where id = ?", String.class, department).stream().findFirst().orElse(null);
        String number = codes.next(TrainingCodeService.REQUIREMENT, departmentCode, year,
                candidate -> Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from training_requirements where request_no = ?)", Boolean.class, candidate)));
        // SOP.0003 5.3.2: a periodic requirement is approved at the latest on the last day of the month of the review; the annual one before 31 December of the year before
        LocalDate dueBy = periodic ? java.time.YearMonth.from(reviewDone).atEndOfMonth() : request.dueBy() != null ? request.dueBy() : annualDue(year);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into training_requirements(id, request_no, year, kind, department_id, due_by, created_by, prepared_by, review_completed_on, plant_wide) values (?,?,?,?,?,?,?,?,?,?)",
                id, number, year, kind, department, dueBy, actor.getId(), actor.getId(), reviewDone, true);
        audit.logAs(actor, TYPE, number, id, "TRAINING_REQUIREMENT_CREATED", null, "DRAFT", "Requirement " + number + " for " + year,
                java.util.List.of(TrainingStore.change("Year", null, year)));
        return get(actor, id);
    }

    /** The day set in Training Properties (31 December by default), in the year before the year of the requirement. */
    private LocalDate annualDue(int year) {
        Map<String, Object> s = jdbc.queryForMap("select annual_requirement_due_month as m, annual_requirement_due_day as d from training_settings where id=1");
        int month = ((Number) s.get("m")).intValue();
        int day = Math.min(((Number) s.get("d")).intValue(), YearMonth.of(year, month).lengthOfMonth());
        return LocalDate.of(year - 1, month, Math.min(day, YearMonth.of(year - 1, month).lengthOfMonth()));
    }

    @Transactional
    public Map<String, Object> save(UserAccount actor, UUID id, SaveRequest request) {
        Map<String, Object> r = lock(id);
        requirePrepare(actor, r);
        requireStatus(r, "DRAFT");
        TrainingPreparers.require(actor, r.get("prepared_by"));
        requireVersion(r, request == null ? null : request.version());
        if (request.lines() == null) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINES_REQUIRED");
        int year = ((Number) r.get("year")).intValue();
        Map<String, Object> before = get(actor, id);
        boolean periodic = "SOP_PERIODIC".equals(r.get("kind"));
        // the documents already on the requirement: only a newly added one has to be effective now
        Set<UUID> onIt = new java.util.HashSet<>(jdbc.queryForList("select document_id from training_requirement_lines where requirement_id=? and document_id is not null", UUID.class, id));
        jdbc.update("delete from training_requirement_lines where requirement_id=?", id);
        Set<String> seen = new LinkedHashSet<>();
        int no = 0;
        for (LineRequest line : request.lines()) {
            // the training that follows a review late in the year may be planned in the next year
            int last = "SOP_PERIODIC".equals(r.get("kind")) ? year + 1 : year;
            if (line.plannedMonth() == null || line.plannedMonth().getDayOfMonth() != 1 || line.plannedMonth().getYear() < year || line.plannedMonth().getYear() > last) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINE_INVALID");
            String topicText = line.topicText() == null || line.topicText().isBlank() ? null : line.topicText().trim().replaceAll("\\s+", " ");
            if ((topicText == null) == (line.documentId() == null) || (topicText != null && topicText.length() > 500)) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINE_INVALID");
            if (!seen.add(line.plannedMonth() + "|" + (topicText != null ? "T" + topicText.toLowerCase(java.util.Locale.ROOT) : "D" + line.documentId()))) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINE_DUPLICATE");
            if (line.documentId() != null && jdbc.queryForObject("select count(*) from documents where id=?", Integer.class, line.documentId()) == 0) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINE_INVALID");
            if (periodic && line.documentId() != null && !onIt.contains(line.documentId()) && jdbc.queryForObject("""
                    select count(*) from documents x join document_revisions v on v.document_id = x.id and v.status_code = 'EFFECTIVE' where x.id = ? and x.status_code = 'ACTIVE'
                    """, Integer.class, line.documentId()) == 0) throw new IllegalArgumentException("TRAINING_REQUIREMENT_DOCUMENT_NOT_EFFECTIVE");
            if (line.periodicReviewId() != null && (!periodic || line.documentId() == null || jdbc.queryForObject("select count(*) from document_periodic_reviews where id=? and document_id=? and outcome='NO_CHANGE'",
                    Integer.class, line.periodicReviewId(), line.documentId()) == 0)) throw new IllegalArgumentException("TRAINING_REQUIREMENT_LINE_INVALID");
            jdbc.update("insert into training_requirement_lines(id, requirement_id, line_no, planned_month, topic_text, document_id, periodic_review_id) values (?,?,?,?,?,?,?)",
                    UUID.randomUUID(), id, ++no, line.plannedMonth(), topicText, line.documentId(), line.periodicReviewId());
        }
        if (request.dueBy() != null) jdbc.update("update training_requirements set due_by=? where id=?", request.dueBy(), id);
        requireChoice(actor, r, request.reviewerUserId(), request.approverUserId());
        jdbc.update("update training_requirements set reviewer_user_id=?, approver_user_id=? where id=?", request.reviewerUserId(), request.approverUserId(), id);
        jdbc.update("update training_requirements set version=version+1, updated_at=now() where id=?", id);
        Map<String, Object> after = get(actor, id);
        List<AuditTrailChangeResponse> changes = new ArrayList<>(com.eqms.util.AuditChanges.diff(withoutPersons(before), withoutPersons(after)));
        for (String role : List.of("Reviewer", "Approver")) {
            String key = role.toLowerCase(Locale.ROOT) + "User";
            String was = fullNameOf(before.get(key)), is = fullNameOf(after.get(key));
            if (!java.util.Objects.equals(was, is)) changes.add(new AuditTrailChangeResponse(role, was, is));
        }
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_SAVED", null, null, no + " lines saved", changes);
        return get(actor, id);
    }

    /** Who may be chosen for a step: never the preparer, never the person who chooses, never the person already chosen for the other step. */
    @Transactional(readOnly = true)
    public Map<String, Object> eligibleApprovers(UserAccount actor, UUID id, String step, UUID excludeUserId, String search, int page, int limit) {
        if (!"REQUIREMENT_REVIEW".equals(step) && !"REQUIREMENT_APPROVE".equals(step)) throw new IllegalArgumentException("TRAINING_STEP_UNKNOWN");
        Map<String, Object> r = visible(actor, id);
        Set<UUID> apart = kept(r, step);
        apart.add(actor.getId());
        if (excludeUserId != null) apart.add(excludeUserId);
        return approvals.eligibleApprovers(actor, subject(r), step, search, page, limit, apart);
    }

    /** A chosen reviewer and approver must be able to do the step, differ from each other and from whoever prepares. */
    private void requireChoice(UserAccount actor, Map<String, Object> r, UUID reviewer, UUID approver) {
        Set<UUID> preparing = kept(r, "REQUIREMENT_REVIEW");
        preparing.add(actor.getId());
        if ((reviewer != null && preparing.contains(reviewer)) || (approver != null && (preparing.contains(approver) || approver.equals(reviewer)))) {
            throw new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, "TRAINING_REQUIREMENT", r.get("request_no"), (UUID) r.get("id"), "choosing a reviewer and approver who are not different people from the preparer and each other");
        }
        requireEligible(reviewer, "REQUIREMENT_REVIEW", r);
        requireEligible(approver, "REQUIREMENT_APPROVE", r);
    }

    private void requireEligible(UUID userId, String step, Map<String, Object> r) {
        if (userId == null) return;
        if (!approvals.eligible(users.findById(userId).orElse(null), approvals.step(step), (UUID) r.get("department_id"), Set.of())) {
            throw new IllegalArgumentException(TrainingApprovalService.NOT_ELIGIBLE);
        }
    }

    private Map<String, Object> participant(UUID userId) {
        if (userId == null) return null;
        return TrainingRows.camel(jdbc.queryForList("select id, full_name, username, employee_code, email, position, department from app_users where id=?", userId))
                .stream().findFirst().orElse(null);
    }

    private static Map<String, Object> withoutPersons(Map<String, Object> view) {
        Map<String, Object> copy = new LinkedHashMap<>(view);
        copy.remove("reviewerUser");
        copy.remove("approverUser");
        copy.remove("reviewerUserId");
        copy.remove("approverUserId");
        copy.remove("reviewedNotIncluded");
        return copy;
    }

    private static String fullNameOf(Object participant) {
        return participant instanceof Map<?, ?> m && m.get("fullName") != null ? String.valueOf(m.get("fullName")) : null;
    }

    /** The preparer signs and sends the draft to the chosen reviewer. */
    @Transactional
    public Map<String, Object> submit(UserAccount actor, UUID id, SubmitRequest request) {
        return shadow.around(actor, TYPE, id, "SUBMIT", false, () -> submitInner(actor, id, request));
    }

    private Map<String, Object> submitInner(UserAccount actor, UUID id, SubmitRequest request) {
        // who may submit (the permission to prepare and the department) is decided by the Hybrid engine (TrainingShadow, TRAINING_REQUIREMENT); the review and approval stay signature steps
        Map<String, Object> r = lock(id);
        requireStatus(r, "DRAFT");
        TrainingPreparers.require(actor, r.get("prepared_by"));
        requireVersion(r, request == null ? null : request.version());
        Integer lines = jdbc.queryForObject("select count(*) from training_requirement_lines where requirement_id=?", Integer.class, id);
        if (lines == null || lines == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_EMPTY");
        UUID reviewerId = (UUID) r.get("reviewer_user_id"), approverId = (UUID) r.get("approver_user_id");
        if (reviewerId == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_REVIEWER_REQUIRED");
        if (approverId == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_APPROVER_REQUIRED");
        requireChoice(actor, r, reviewerId, approverId);
        approvals.cancelOpen(TYPE, id, "Resubmitted");
        Set<UUID> apart = kept(r, "REQUIREMENT_REVIEW");
        apart.add(actor.getId());
        approvals.designate(actor, subject(r), "REQUIREMENT_REVIEW", reviewerId, apart);
        UUID signature = sign(actor, r, "TRAINING_REQUIREMENT_PREPARED", request.signatureToken());
        jdbc.update("update training_requirements set status='PENDING_REVIEW', prepared_by=?, prepared_signature_id=?, prepared_at=now(), reviewed_by=null, reviewed_signature_id=null, reviewed_at=null,"
                + " reject_reason=null, rejected_by=null, rejected_signature_id=null, rejected_at=null, version=version+1, updated_at=now() where id=?", actor.getId(), signature, id);
        String reviewer = personName(reviewerId), approver = personName(approverId);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_SUBMITTED", "DRAFT", "PENDING_REVIEW", "Prepared and sent for review to " + reviewer + " (" + lines + " lines)",
                List.of(new AuditTrailChangeResponse("Status", "Draft", "Pending Review"),
                        new AuditTrailChangeResponse("Prepared by", null, actor.getFullName()),
                        new AuditTrailChangeResponse("Designated reviewer", null, reviewer),
                        new AuditTrailChangeResponse("Designated approver", null, approver)), signature);
        return get(actor, id);
    }

    /** The named reviewer signs; the requirement then waits for the named approver. */
    @Transactional
    public Map<String, Object> review(UserAccount actor, UUID id, SignRequest request) {
        return shadow.around(actor, TYPE, id, "REVIEW", true, () -> reviewInner(actor, id, request));
    }

    private Map<String, Object> reviewInner(UserAccount actor, UUID id, SignRequest request) {
        Map<String, Object> r = lock(id);
        requireStatus(r, "PENDING_REVIEW");
        requireVersion(r, request == null ? null : request.version());
        UUID assignment = approvals.requireCanSign(actor, subject(r), "REQUIREMENT_REVIEW", kept(r, "REQUIREMENT_REVIEW"));
        UUID signature = sign(actor, r, "TRAINING_REQUIREMENT_REVIEWED", request.signatureToken());
        approvals.complete(assignment, signature);
        Set<UUID> apart = kept(r, "REQUIREMENT_APPROVE");
        apart.add(actor.getId());
        UUID approverId = (UUID) r.get("approver_user_id");
        approvals.assign(actor, subject(r), "REQUIREMENT_APPROVE", approverId, apart);
        jdbc.update("update training_requirements set status='PENDING_APPROVAL', reviewed_by=?, reviewed_signature_id=?, reviewed_at=now(), version=version+1, updated_at=now() where id=?", actor.getId(), signature, id);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_REVIEWED", "PENDING_REVIEW", "PENDING_APPROVAL", "Reviewed and sent for approval to " + personName(approverId),
                List.of(new AuditTrailChangeResponse("Status", "Pending Review", "Pending Approval"),
                        new AuditTrailChangeResponse("Reviewed by", null, actor.getFullName())), signature);
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> approve(UserAccount actor, UUID id, SignRequest request) {
        return shadow.around(actor, TYPE, id, "APPROVE", true, () -> approveInner(actor, id, request));
    }

    private Map<String, Object> approveInner(UserAccount actor, UUID id, SignRequest request) {
        Map<String, Object> r = lock(id);
        requireStatus(r, "PENDING_APPROVAL");
        requireVersion(r, request == null ? null : request.version());
        UUID assignment = approvals.requireCanSign(actor, subject(r), "REQUIREMENT_APPROVE", kept(r, "REQUIREMENT_APPROVE"));
        UUID signature = sign(actor, r, "TRAINING_REQUIREMENT_APPROVED", request.signatureToken());
        approvals.complete(assignment, signature);
        jdbc.update("update training_requirements set status='EFFECTIVE', approved_by=?, approved_signature_id=?, approved_at=now(), version=version+1, updated_at=now() where id=?", actor.getId(), signature, id);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_APPROVED", "PENDING_APPROVAL", "EFFECTIVE", "Requirement approved by " + actor.getFullName(),
                List.of(new AuditTrailChangeResponse("Status", "Pending Approval", "Effective"),
                        new AuditTrailChangeResponse("Approved by", null, actor.getFullName())), signature);
        tell(r, actor, "TRAINING_REQUIREMENT_APPROVED", "Training: requirement approved", String.valueOf(r.get("request_no")) + " was approved by " + actor.getFullName() + ".", "Đào tạo: yêu cầu đã được phê duyệt", r.get("request_no") + " đã được " + actor.getFullName() + " phê duyệt.");
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> reject(UserAccount actor, UUID id, RejectRequest request) {
        return shadow.around(actor, TYPE, id, "REJECT", true, () -> rejectInner(actor, id, request));
    }

    private Map<String, Object> rejectInner(UserAccount actor, UUID id, RejectRequest request) {
        Map<String, Object> r = lock(id);
        requireStatus(r, "PENDING_REVIEW", "PENDING_APPROVAL");
        requireVersion(r, request == null ? null : request.version());
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        boolean atReview = "PENDING_REVIEW".equals(r.get("status"));
        String step = atReview ? "REQUIREMENT_REVIEW" : "REQUIREMENT_APPROVE";
        UUID assignment = approvals.requireCanSign(actor, subject(r), step, kept(r, step));
        UUID signature = sign(actor, r, "TRAINING_REQUIREMENT_REJECTED", request.signatureToken());
        approvals.complete(assignment, signature);
        approvals.cancelOpen(TYPE, id, "Rejected");
        jdbc.update("update training_requirements set status='DRAFT', reject_reason=?, rejected_by=?, rejected_signature_id=?, rejected_at=now(), reviewed_by=null, reviewed_signature_id=null, reviewed_at=null,"
                + " version=version+1, updated_at=now() where id=?", request.reason().trim(), actor.getId(), signature, id);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_REJECTED", String.valueOf(r.get("status")), "DRAFT", request.reason().trim(),
                List.of(new AuditTrailChangeResponse("Status", atReview ? "Pending Review" : "Pending Approval", "Draft"),
                        TrainingStore.change("Reason for Rejection", null, request.reason().trim())), signature);
        tell(r, actor, "TRAINING_REQUIREMENT_REJECTED", "Training: requirement sent back", r.get("request_no") + " was sent back by " + actor.getFullName() + ". Reason: " + request.reason().trim(), "Đào tạo: yêu cầu bị trả lại", r.get("request_no") + " bị " + actor.getFullName() + " trả lại. Lý do: " + request.reason().trim());
        return get(actor, id);
    }

    /** A line moves to the next month with its reason; the old month and the reason stay on the line. */
    @Transactional
    public Map<String, Object> postpone(UserAccount actor, UUID lineId, PostponeRequest request) {
        Map<String, Object> line = jdbc.queryForList("select * from training_requirement_lines where id=? for update", lineId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> r = lock((UUID) line.get("requirement_id"));
        requirePrepare(actor, r);
        requireStatus(r, "EFFECTIVE");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (line.get("activity_id") != null) {
            String activityStatus = jdbc.queryForObject("select status from training_activities where id=?", String.class, line.get("activity_id"));
            if (!"CANCELLED".equals(activityStatus)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_LINE_HAS_ACTIVITY");
        }
        // SOP.0003 5.3.6: a topic is moved to the month immediately following the registered one, not further and not twice.
        if (line.get("postponed_from") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_LINE_ALREADY_POSTPONED");
        LocalDate current = ((java.sql.Date) line.get("planned_month")).toLocalDate();
        LocalDate original = current;
        jdbc.update("update training_requirement_lines set planned_month=?, postponed_from=?, postpone_reason=? where id=?", current.plusMonths(1), original, request.reason().trim(), lineId);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), (UUID) r.get("id"), "TRAINING_REQUIREMENT_LINE_POSTPONED", current.toString(), current.plusMonths(1).toString(), request.reason().trim(),
                java.util.List.of(TrainingStore.change("Planned Month", com.eqms.util.DateTimeFormatUtils.displayMonth(current), com.eqms.util.DateTimeFormatUtils.displayMonth(current.plusMonths(1))), TrainingStore.change("Reason for Postponing", null, request.reason().trim())));
        return get(actor, (UUID) r.get("id"));
    }

    /** Opens the training of a line: a periodic activity with a Training Number, due at the end of the planned month. */
    @Transactional
    public Map<String, Object> openActivity(UserAccount actor, UUID lineId) {
        Map<String, Object> line = jdbc.queryForList("select * from training_requirement_lines where id=? for update", lineId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> r = lock((UUID) line.get("requirement_id"));
        requireStatus(r, "EFFECTIVE");
        access.require(actor, "training.activity.organize", "training.code.allocate");
        access.require(actor, "training.code.allocate");
        access.requireScope(actor, (UUID) r.get("department_id"));
        if (line.get("activity_id") != null && !"CANCELLED".equals(jdbc.queryForObject("select status from training_activities where id=?", String.class, line.get("activity_id")))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_LINE_HAS_ACTIVITY");
        }
        String title = line.get("topic_text") != null ? String.valueOf(line.get("topic_text"))
                : jdbc.queryForObject("select document_number || ' ' || document_name from documents where id=?", String.class, line.get("document_id"));
        LocalDate month = ((java.sql.Date) line.get("planned_month")).toLocalDate();
        // Due at the end of the planned month (SOP.0003 5.3: the training is done in the month of the requirement, or postponed to the next one).
        LocalDate due = month.withDayOfMonth(month.lengthOfMonth());
        Map<String, Object> created = activities.create(actor, new TrainingActivityService.CreateRequest((UUID) r.get("department_id"), "PERIODIC", "OTHER", null,
                due, "From " + r.get("request_no"), null, null));
        jdbc.update("update training_activities set requirement_line_id=? where id=?", lineId, created.get("id"));
        jdbc.update("update training_requirement_lines set activity_id=? where id=?", created.get("id"), lineId);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), (UUID) r.get("id"), "TRAINING_REQUIREMENT_ACTIVITY_OPENED", null, String.valueOf(created.get("trainingNumber")), title,
                java.util.List.of(TrainingStore.change("Training Number", null, created.get("trainingNumber")), TrainingStore.change("Topic", null, title)));
        return get(actor, (UUID) r.get("id"));
    }

    /** After the training is completed, QA signs the line (the Sign by QA and Comment columns of the form). */
    @Transactional
    public Map<String, Object> qaSign(UserAccount actor, UUID lineId, QaRequest request) {
        Map<String, Object> line = jdbc.queryForList("select * from training_requirement_lines where id=? for update", lineId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> r = lock((UUID) line.get("requirement_id"));
        requireStatus(r, "EFFECTIVE");
        access.require(actor, "training.activity.close");
        access.requireScope(actor, (UUID) r.get("department_id"));
        if (line.get("qa_signed_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_LINE_ALREADY_SIGNED");
        if (line.get("activity_id") == null || !"COMPLETED".equals(jdbc.queryForObject("select status from training_activities where id=?", String.class, line.get("activity_id")))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_NOT_COMPLETED");
        }
        if (request == null || request.signatureToken() == null || request.signatureToken().isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        UUID signature = signatures.createEntitySignature(TYPE, (UUID) r.get("id"), String.valueOf(r.get("request_no")), actor, request.signatureToken(), "TRAINING_COMPLETED",
                "Training Management: line of the requirement completed", null, null, null).getId();
        jdbc.update("update training_requirement_lines set qa_comment=?, qa_signed_by=?, qa_signature_id=?, qa_signed_at=now() where id=?",
                request.comment() == null || request.comment().isBlank() ? null : request.comment().trim(), actor.getId(), signature, lineId);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), (UUID) r.get("id"), "TRAINING_REQUIREMENT_LINE_SIGNED", null, null, "Line " + line.get("line_no") + " signed by QA",
                java.util.List.of(TrainingStore.change("Line " + line.get("line_no") + " › Signed by QA", "No", "Yes")));
        return get(actor, (UUID) r.get("id"));
    }

    // ----------------------------------------------------------------------------------------------------------------------------- helpers

    /** Training Administration hands a draft to another person who may prepare it, with a reason. */
    @Transactional
    public Map<String, Object> transfer(UserAccount actor, UUID id, TransferRequest request) {
        Map<String, Object> r = lock(id);
        requireStatus(r, "DRAFT");
        requireVersion(r, request == null ? null : request.version());
        Object from = r.get("prepared_by");
        UserAccount to = preparers.transfer(actor, TYPE, id, from, request.userId(), request.reason(), person -> canPrepare(person, r));
        jdbc.update("update training_requirements set prepared_by=?, version=version+1, updated_at=now() where id=?", to.getId(), id);
        audit.logAs(actor, TYPE, String.valueOf(r.get("request_no")), id, "TRAINING_REQUIREMENT_PREPARER_ASSIGNED", null, null, request.reason().trim(),
                List.of(new AuditTrailChangeResponse("Prepared by", preparers.name(from), to.getFullName())));
        notifier.sendKeyed("TRAINING_STEP_ASSIGNED", to, actor, "Training: draft handed over to you", r.get("request_no") + " is now yours to prepare. Reason: " + request.reason().trim(), TYPE, id, null, null, null, TrainingVi.of("Đào tạo: bản nháp được bàn giao cho bạn", r.get("request_no") + " nay do bạn lập. Lý do: " + request.reason().trim()));
        return get(actor, id);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> eligiblePreparers(UserAccount actor, UUID id, String search, int page, int limit) {
        Map<String, Object> r = visible(actor, id);
        return preparers.eligible(actor, r.get("prepared_by"), search, page, limit, person -> canPrepare(person, r));
    }

    /** A requirement of the whole plant is prepared by whoever holds the permission, whatever their department. */
    private boolean canPrepare(UserAccount person, Map<String, Object> r) {
        return access.has(person, "training.requirement.prepare") && (Boolean.TRUE.equals(r.get("plant_wide")) || access.inScope(person, (UUID) r.get("department_id")));
    }

    /** Who may open the requirement: its department, and for one of the whole plant those who prepare, the persons named on it and, once it is effective, everybody. */
    private boolean withinReach(UserAccount actor, Map<String, Object> r) {
        if (access.inScope(actor, (UUID) r.get("department_id")) || canPrepare(actor, r)) return true;
        return Boolean.TRUE.equals(r.get("plant_wide")) && ("EFFECTIVE".equals(r.get("status"))
                || java.util.stream.Stream.of("reviewer_user_id", "approver_user_id").anyMatch(c -> actor.getId().equals(r.get(c))));
    }

    private Map<String, Object> visible(UserAccount actor, UUID id) {
        access.require(actor, "training.requirement.view", "training.requirement.prepare", "training.requirement.review", "training.requirement.approve");
        Map<String, Object> r = jdbc.queryForList("select * from training_requirements where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!withinReach(actor, r)) throw new SecurityException(TrainingAccess.DENIED);
        return r;
    }

    private Map<String, Object> lock(UUID id) {
        return jdbc.queryForList("select * from training_requirements where id=? for update", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    private void requirePrepare(UserAccount actor, Map<String, Object> r) {
        if (!canPrepare(actor, r)) throw new SecurityException(TrainingAccess.DENIED);
    }

    private static void requireStatus(Map<String, Object> r, String... allowed) {
        for (String s : allowed) if (s.equals(r.get("status"))) return;
        throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_INVALID_TRANSITION");
    }

    private static void requireVersion(Map<String, Object> r, Integer version) {
        if (version == null || version.intValue() != ((Number) r.get("version")).intValue()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_REQUIREMENT_VERSION_CHANGED");
    }

    private TrainingApprovalService.Subject subject(Map<String, Object> r) {
        return new TrainingApprovalService.Subject(TYPE, (UUID) r.get("id"), (UUID) r.get("department_id"), String.valueOf(r.get("request_no")), "training.requirement.prepare");
    }

    /** Whoever prepared the requirement neither reviews nor approves it; whoever reviewed it does not approve it. */
    private Set<UUID> kept(Map<String, Object> r, String step) {
        Set<UUID> apart = new LinkedHashSet<>();
        if (r.get("prepared_by") != null) apart.add((UUID) r.get("prepared_by"));
        apart.addAll(preparers.former(TYPE, (UUID) r.get("id")));
        if ("REQUIREMENT_APPROVE".equals(step) && r.get("reviewed_by") != null) apart.add((UUID) r.get("reviewed_by"));
        return apart;
    }

    private UUID sign(UserAccount actor, Map<String, Object> r, String meaning, String token) {
        if (token == null || token.isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        String reason = "Training Management: " + meaning.replace("TRAINING_", "").replace('_', ' ').toLowerCase(Locale.ROOT);
        return signatures.createEntitySignature(TYPE, (UUID) r.get("id"), String.valueOf(r.get("request_no")), actor, token, meaning, reason, null, null, null).getId();
    }

    private void tell(Map<String, Object> r, UserAccount actor, String event, String title, String message, String titleVi, String messageVi) {
        if (r.get("prepared_by") == null) return;
        users.findById((UUID) r.get("prepared_by")).ifPresent(preparer -> notifier.sendKeyed(event, preparer, actor, title, message, TYPE, (UUID) r.get("id"), null, null, null, TrainingVi.of(titleVi, messageVi)));
    }
}
