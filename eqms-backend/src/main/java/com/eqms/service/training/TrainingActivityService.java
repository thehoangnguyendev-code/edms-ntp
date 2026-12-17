package com.eqms.service.training;

import com.eqms.entity.UserAccount;
import com.eqms.entity.UserStatus;
import com.eqms.repository.UserAccountRepository;
import com.eqms.service.ElectronicSignatureService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import org.springframework.util.StringUtils;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * The life of a training activity (SDS-TR-001 section 3.2): create, plan sessions and people, confirm the list and the content, notify, hold, record
 * attendance and results, send to QA, and QA completion that writes the personal training records. Every command checks the permission and the department
 * of the person, the state of the object and its version, signs when the SOP asks for a signature, and writes the Audit Trail.
 */
@Service
public class TrainingActivityService {
    private static final Set<String> CREATE_KINDS = Set.of("INITIAL", "PERIODIC", "UNPLANNED", "EXTERNAL");

    private static final String TYPE = "TRAINING_ACTIVITY";
    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final TrainingShadow shadow;
    private final TrainingStore store;
    private final TrainingDocumentSnapshot documents;
    /** Document Control completes the revisions of a training that Document Control confirmed (SOP.0001 5.3.3); absent in a unit test. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private com.eqms.service.DocumentTrainingCompletion documentCompletion;
    private final TrainingNumberService numbers;
    private final TrainingSettingsService settings;
    private final TrainingApprovalService approvals;
    private final ElectronicSignatureService signatures;
    private final UserAccountRepository users;
    private final TrainingNotifier notifier;
    private final TrainingTrainerService trainers;
    private final TrainingSuspensionService suspensions;
    private final TrainingVendorService vendors;
    private final TrainingAssessmentLibraryService assessmentLibrary;

    public TrainingActivityService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, TrainingNumberService numbers, TrainingSettingsService settings,
                                   TrainingApprovalService approvals, ElectronicSignatureService signatures, UserAccountRepository users, TrainingNotifier notifier, TrainingTrainerService trainers, TrainingSuspensionService suspensions, TrainingVendorService vendors, TrainingShadow shadow,
                                   TrainingAssessmentLibraryService assessmentLibrary) {
        this.assessmentLibrary = assessmentLibrary;
        this.jdbc = jdbc;
        this.access = access;
        this.shadow = shadow;
        this.store = store;
        this.documents = new TrainingDocumentSnapshot(jdbc, store == null ? null : store.auditService());
        this.numbers = numbers;
        this.settings = settings;
        this.approvals = approvals;
        this.signatures = signatures;
        this.users = users;
        this.notifier = notifier;
        this.trainers = trainers;
        this.suspensions = suspensions;
        this.vendors = vendors;
    }

    // ------------------------------------------------------------------------------------------------------------------------------ requests

    public record CreateRequest(UUID departmentId, String kind, String kindReason, String externalType, LocalDate dueDate, String remarks, String trainingUnitName, String vendorRef) {}
    public record UpdateRequest(Integer version, LocalDate dueDate, String remarks, String trainingUnitName, String vendorRef) {}
    public record GmpRequest(Boolean gmp, String reason) {}
    public record TopicRequest(String topicText, UUID documentRevisionId) {}
    public record SessionRequest(String method, String assessmentMethod, UUID trainerUserId, String externalTrainerName, LocalDate scheduledOn, String venue, String locationType, String onlinePlatform, String meetingLink, List<TopicRequest> topics, UUID copyPeopleFrom, String pastDateReason) {
        public SessionRequest(String method, String assessmentMethod, UUID trainerUserId, String externalTrainerName, LocalDate scheduledOn, String venue, String locationType, String onlinePlatform, String meetingLink, List<TopicRequest> topics, UUID copyPeopleFrom) {
            this(method, assessmentMethod, trainerUserId, externalTrainerName, scheduledOn, venue, locationType, onlinePlatform, meetingLink, topics, copyPeopleFrom, null);
        }

        public SessionRequest(String method, String assessmentMethod, UUID trainerUserId, String externalTrainerName, LocalDate scheduledOn, String venue, String locationType, String onlinePlatform, String meetingLink, List<TopicRequest> topics) {
            this(method, assessmentMethod, trainerUserId, externalTrainerName, scheduledOn, venue, locationType, onlinePlatform, meetingLink, topics, null);
        }
    }
    public record ExternalPerson(String name, String org) {}
    public record ParticipantsRequest(UUID sessionId, List<UUID> personUserIds, String externalName, String externalOrg, List<ExternalPerson> externals, String reason) {}
    public record ReasonRequest(String reason) {}
    /** One session of a new initial class: its topics (DEC-TRAINING-2026-11-27-01 B3). */
    public record InitialSession(List<TopicRequest> topics, String unit) {
        public InitialSession(List<TopicRequest> topics) { this(topics, null); }
    }
    public record ExemptionRequest(Boolean materialsExempt, Boolean assessmentExempt, String reason) {}
    /** {@code remarks} is the remark of the Head of unit on the confirmation of a self-reading list (APD.0108); no other command reads it. */
    public record CommandRequest(Integer version, String reason, String signatureToken, String completionDate, String remarks) {
        public CommandRequest(Integer version, String reason, String signatureToken, String completionDate) { this(version, reason, signatureToken, completionDate, null); }
        public CommandRequest(Integer version, String reason, String signatureToken) { this(version, reason, signatureToken, null, null); }
    }
    /** The day a session was held is not typed or sent: the system takes the day the trainer starts the session. */
    public record HoldRequest(String signatureToken) {}
    /** moveDueDate: the user accepted that the Due Date moves to the end of the month of the new date (SOP.0003 5.3.6); asked only when the new date is after the Due Date. */
    public record PostponeRequest(LocalDate newDate, String reason, Boolean moveDueDate) {}
    public record SessionUpdateRequest(UUID trainerUserId, String externalTrainerName, LocalDate scheduledOn, String venue, String locationType, String onlinePlatform, String meetingLink, String reason) {}
    public record AttendanceRequest(String state, String absenceReason) {}
    public record CorrectionRequest(String state, String reason) {}
    public record ParticipationRequest(String role, String reason) {}

    /**
     * How a person on the list takes part (V695, V696): TRAINEE takes the assessment; the other two do not. The trainer is not on the list: the name is in the content of the training (APD.0117)
     * and the trainer's record is written when QA confirms the completion.
     */
    static final Set<String> PARTICIPATION_ROLES = Set.of("TRAINEE", "ATTENDEE", "NAME_ONLY");
    public record AssessmentRequest(BigDecimal scoreObtained, BigDecimal scoreMax, String remarks, String part) {
        public AssessmentRequest(BigDecimal scoreObtained, BigDecimal scoreMax, String remarks) { this(scoreObtained, scoreMax, remarks, null); }
    }
    public record SupplementaryRequest(List<UUID> participantIds, String reason) {}

    // ------------------------------------------------------------------------------------------------------------------------------ reading

    /**
     * More filters of the list. Dates are ISO yyyy-MM-dd and a malformed one is refused; the scheduled range matches an activity that has a session in it.
     * An unknown method or reason matches nothing; it is never turned into SQL.
     */
    /** `unit`: HR, QA or RELATED (a session of that training unit), NONE (no session has a unit), empty = all. */
    public record ListFilters(String method, String kindReason, Boolean onPaper, String scheduledFrom, String scheduledTo, String dueFrom, String dueTo, String createdFrom, String createdTo, boolean waitingForMe, String unit) {
        public ListFilters(String method, String kindReason, Boolean onPaper, String scheduledFrom, String scheduledTo, String dueFrom, String dueTo, String createdFrom, String createdTo, boolean waitingForMe) {
            this(method, kindReason, onPaper, scheduledFrom, scheduledTo, dueFrom, dueTo, createdFrom, createdTo, waitingForMe, null);
        }
        public static final ListFilters NONE = new ListFilters(null, null, null, null, null, null, null, null, null);
        /** Only the activities that wait for the person who asks. */
        public static final ListFilters WAITING = new ListFilters(null, null, null, null, null, null, null, null, null, true);
        public ListFilters(String method, String kindReason, Boolean onPaper, String scheduledFrom, String scheduledTo, String dueFrom, String dueTo, String createdFrom, String createdTo) {
            this(method, kindReason, onPaper, scheduledFrom, scheduledTo, dueFrom, dueTo, createdFrom, createdTo, false);
        }
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, String search, String status, String kind, UUID departmentId, Integer year, String documentNumber,
                                    boolean overdue, String sortBy, String sortDirection, int page, int limit) {
        return list(actor, search, status, kind, departmentId, year, documentNumber, overdue, ListFilters.NONE, sortBy, sortDirection, page, limit);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> list(UserAccount actor, String search, String status, String kind, UUID departmentId, Integer year, String documentNumber,
                                    boolean overdue, ListFilters more, String sortBy, String sortDirection, int page, int limit) {
        access.require(actor, "training.activity.view");
        ListFilters extra = more == null ? ListFilters.NONE : more;
        String column = switch (sortBy == null ? "createdAt" : sortBy) {
            case "trainingNumber" -> "t.training_number";
            case "status" -> "t.status";
            case "kind" -> "t.kind";
            case "dueDate" -> "t.due_date";
            case "year" -> "t.year";
            case "createdAt" -> "t.created_at";
            case "scheduledOn" -> "(select min(s.scheduled_on) from training_sessions s where s.activity_id = t.id)";
            case "departmentName" -> "d.name";
            case "createdByName" -> "cu.full_name";
            case "topics" -> "(select string_agg(distinct st.topic_text, '; ') from training_sessions s join training_session_topics st on st.session_id = s.id where s.activity_id = t.id)";
            case "trainers" -> "(select string_agg(distinct coalesce(tu.full_name, s.external_trainer_name), ', ') from training_sessions s left join app_users tu on tu.id = s.trainer_user_id where s.activity_id = t.id)";
            case "methods" -> "(select string_agg(distinct s.method, ',') from training_sessions s where s.activity_id = t.id)";
            case "kindReason" -> "t.kind_reason";
            case "documentNumber" -> "t.document_number";
            case "sessionCount" -> "(select count(*) from training_sessions s where s.activity_id = t.id and s.status <> 'CANCELLED')";
            case "participantCount" -> "(select count(*) from training_participants p where p.activity_id = t.id)";
            case "attendedCount" -> "(select count(*) from training_participants p where p.activity_id = t.id and p.state in ('ATTENDED','ONLINE','READ_CONFIRMED'))";
            case "passedCount" -> "(select count(*) from training_participants p where p.activity_id = t.id and p.result = 'PASSED')";
            default -> throw new IllegalArgumentException("TRAINING_SORT_NOT_ALLOWED");
        };
        String direction = "asc".equalsIgnoreCase(sortDirection) ? "asc" : "desc";
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where 1=1");
        if (!access.readsAllDepartments(actor)) {
            UUID own = access.departmentOf(actor);
            // Also the activities that have people of a department the person heads: they open them to confirm the self-reading of their own people (APD.0108).
            where.append(" and (t.organizer_department_id = ? or exists (select 1 from training_participants hp join departments hd on lower(btrim(hd.name)) = lower(btrim(hp.department)) where hp.activity_id = t.id and hd.department_head_id = ?)"
                    + " or exists (select 1 from training_sessions ns where ns.activity_id = t.id and ns.trainer_user_id = ?)"
                    + " or exists (select 1 from training_activity_approvers na where na.activity_id = t.id and ? in (na.first_user_id, na.second_user_id))"
                    + " or exists (select 1 from training_approval_assignments ng where ng.object_type = 'TRAINING_ACTIVITY' and ng.object_id = t.id and ng.assignee_user_id = ?)"
                    + " or t.list_prepared_by = ?)");
            args.add(own == null ? new UUID(0, 0) : own);
            args.add(actor.getId());
            args.add(actor.getId());
            args.add(actor.getId());
            args.add(actor.getId());
            args.add(actor.getId());
        }
        if (search != null && !search.isBlank() && com.eqms.util.SearchBreadth.shownOnly()) {
            // the search box shows the number, the topics (or the document number) and the department
            String like = "%" + escapeLike(search.trim().toLowerCase(Locale.ROOT)) + "%";
            where.append(" and (eqms_fold(t.training_number) like eqms_fold(?) escape '\\' or eqms_fold(training_activity_topics(t.id)) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(t.document_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(d.name,'')) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like); args.add(like); args.add(like);
        } else if (search != null && !search.isBlank()) {
            String like = "%" + escapeLike(search.trim().toLowerCase(Locale.ROOT)) + "%";
            where.append(" and (eqms_fold(t.training_number) like eqms_fold(?) escape '\\' or eqms_fold(training_activity_topics(t.id)) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(t.document_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(cu.full_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(d.name,'')) like eqms_fold(?) escape '\\' or exists (select 1 from training_sessions s left join app_users tu on tu.id = s.trainer_user_id left join training_session_topics st on st.session_id = s.id where s.activity_id = t.id and (eqms_fold(coalesce(st.topic_text,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(tu.full_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(s.external_trainer_name,'')) like eqms_fold(?) escape '\\')))");
            args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like);
        }
        if (extra.waitingForMe()) { where.append(" and ").append(TrainingWaiting.activity("t.id")); for (int i = 0; i < 4; i++) args.add(actor.getId()); }
        if (status != null && !status.isBlank()) { where.append(" and t.status = ?"); args.add(status); }
        if (kind != null && !kind.isBlank()) { where.append(" and t.kind = ?"); args.add(kind); }
        if (departmentId != null) { where.append(" and t.organizer_department_id = ?"); args.add(departmentId); }
        if (year != null) { where.append(" and t.year = ?"); args.add(year); }
        if (documentNumber != null && !documentNumber.isBlank()) { where.append(" and lower(t.document_number) = lower(?)"); args.add(documentNumber.trim()); }
        if (extra.method() != null && !extra.method().isBlank()) {
            where.append(" and exists (select 1 from training_sessions s where s.activity_id = t.id and s.method = ?)");
            args.add(extra.method());
        }
        if ("NONE".equals(extra.unit())) {
            where.append(" and not exists (select 1 from training_sessions s where s.activity_id = t.id and s.training_unit is not null)");
        } else if (java.util.Set.of("HR", "QA", "RELATED").contains(String.valueOf(extra.unit()))) {
            where.append(" and exists (select 1 from training_sessions s where s.activity_id = t.id and s.training_unit = ?)");
            args.add(extra.unit());
        }
        if (extra.kindReason() != null && !extra.kindReason().isBlank()) { where.append(" and t.kind_reason = ?"); args.add(extra.kindReason()); }
        if (extra.onPaper() != null) {
            where.append(extra.onPaper()
                    ? " and exists (select 1 from training_sessions s where s.activity_id = t.id and s.delivery_mode <> 'ELECTRONIC')"
                    : " and not exists (select 1 from training_sessions s where s.activity_id = t.id and s.delivery_mode <> 'ELECTRONIC')");
        }
        LocalDate scheduledFrom = listDate(extra.scheduledFrom()), scheduledTo = listDate(extra.scheduledTo());
        if (scheduledFrom != null) { where.append(" and exists (select 1 from training_sessions s where s.activity_id = t.id and s.scheduled_on >= ?)"); args.add(java.sql.Date.valueOf(scheduledFrom)); }
        if (scheduledTo != null) { where.append(" and exists (select 1 from training_sessions s where s.activity_id = t.id and s.scheduled_on <= ?)"); args.add(java.sql.Date.valueOf(scheduledTo)); }
        LocalDate dueFrom = listDate(extra.dueFrom()), dueTo = listDate(extra.dueTo());
        if (dueFrom != null) { where.append(" and t.due_date >= ?"); args.add(java.sql.Date.valueOf(dueFrom)); }
        if (dueTo != null) { where.append(" and t.due_date <= ?"); args.add(java.sql.Date.valueOf(dueTo)); }
        LocalDate createdFrom = listDate(extra.createdFrom()), createdTo = listDate(extra.createdTo());
        if (createdFrom != null) { where.append(" and t.created_at >= ?"); args.add(java.sql.Timestamp.from(createdFrom.atStartOfDay(TrainingNumberService.ZONE).toInstant())); }
        if (createdTo != null) { where.append(" and t.created_at < ?"); args.add(java.sql.Timestamp.from(createdTo.plusDays(1).atStartOfDay(TrainingNumberService.ZONE).toInstant())); }
        if (overdue) where.append(" and t.due_date < current_date and t.status in ('PLANNED','PENDING_APPROVAL','NOTIFIED','IN_PROGRESS','PENDING_QA_CONFIRMATION')");
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        Long total = jdbc.queryForObject("select count(*) from training_activities t join departments d on d.id = t.organizer_department_id left join app_users cu on cu.id = t.created_by" + where, Long.class, args.toArray());
        List<Object> pageArgs = new ArrayList<>(args);
        pageArgs.add(safeLimit);
        pageArgs.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select t.id, t.training_number, training_activity_topics(t.id) as training_topics, t.kind, t.kind_reason, t.status, t.due_date, t.document_number, t.revision_number, t.year, t.created_at,
                   t.organizer_department_id, t.revision_id, t.parent_activity_id,
                   case when exists (select 1 from document_revisions r where r.training_activity_id = t.id and r.status_code = 'PENDING_TRAINING') then 'PENDING_TRAINING'
                        else (select r.status_code from document_revisions r where r.id = t.revision_id) end as revision_status,
                   t.attendance_sent_at, t.results_finished_at, t.list_prepared_by,
                   d.name as department_name, (select count(*) from training_sessions s where s.activity_id = t.id and s.status <> 'CANCELLED') as session_count, (select count(*) from training_participants p where p.activity_id = t.id) as participant_count,
                   (select count(*) from training_participants p where p.activity_id = t.id and p.state in ('ATTENDED','ONLINE','READ_CONFIRMED')) as attended_count,
                   (select count(*) from training_participants p where p.activity_id = t.id and p.result = 'PASSED') as passed_count,
                   (select string_agg(distinct st.topic_text, '; ') from training_sessions s join training_session_topics st on st.session_id = s.id where s.activity_id = t.id) as topics,
                   (select string_agg(distinct coalesce(tu.full_name, s.external_trainer_name), ', ') from training_sessions s left join app_users tu on tu.id = s.trainer_user_id where s.activity_id = t.id) as trainers,
                   (select string_agg(distinct s.method, ',') from training_sessions s where s.activity_id = t.id) as methods,
                   (select min(s.scheduled_on) from training_sessions s where s.activity_id = t.id) as scheduled_from,
                   (select max(s.scheduled_on) from training_sessions s where s.activity_id = t.id) as scheduled_to,
                   (select bool_or(s.delivery_mode <> 'ELECTRONIC') from training_sessions s where s.activity_id = t.id) as on_paper,
                   t.training_unit_name, t.external_type, cu.full_name as created_by_name,
                   exists (select 1 from training_active_confirmations c where c.activity_id = t.id and c.kind = 'CONTENT_APPROVED') as content_approved
              from training_activities t join departments d on d.id = t.organizer_department_id left join app_users cu on cu.id = t.created_by
            """ + where + " order by " + column + " " + direction + ", t.training_number desc limit ? offset ?", pageArgs.toArray());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", withActions(actor, TrainingRows.camel(rows)));
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        return result;
    }

    private static LocalDate listDate(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalDate.parse(value.trim());
        } catch (java.time.format.DateTimeParseException e) {
            throw new IllegalArgumentException("TRAINING_DATE_INVALID");
        }
    }

    /**
     * What the person may do with each row of the list, worked out by the server for the lifecycle state and the person (the screens offer one menu entry for each):
     * edit the preparation, conduct, review or approve the content, confirm the completion, arrange a supplementary training, and open the revision to complete the training.
     */
    private List<Map<String, Object>> withActions(UserAccount actor, List<Map<String, Object>> rows) {
        List<UUID> ids = rows.stream().map(r -> (UUID) r.get("id")).toList();
        Map<UUID, Set<String>> mine = new java.util.HashMap<>();
        if (!ids.isEmpty()) {
            String marks = String.join(",", java.util.Collections.nCopies(ids.size(), "?"));
            List<Object> args = new ArrayList<>();
            args.add(actor.getId());
            args.addAll(ids);
            for (Map<String, Object> a : jdbc.queryForList("select object_id, step_code from training_approval_assignments where object_type='TRAINING_ACTIVITY' and status='PENDING' and assignee_user_id=? and object_id in (" + marks + ")", args.toArray())) {
                mine.computeIfAbsent((UUID) a.get("object_id"), k -> new java.util.HashSet<>()).add(String.valueOf(a.get("step_code")));
            }
        }
        boolean organizer = access.has(actor, "training.activity.organize");
        boolean conductor = access.has(actor, "training.activity.conduct", "training.activity.organize");
        boolean closer = access.has(actor, "training.activity.close");
        for (Map<String, Object> row : rows) {
            String status = String.valueOf(row.get("status"));
            UUID department = (UUID) row.get("organizerDepartmentId");
            boolean inScope = access.inScope(actor, department);
            Set<String> steps = mine.getOrDefault((UUID) row.get("id"), Set.of());
            boolean open = Set.of("PLANNED", "PENDING_APPROVAL", "NOTIFIED").contains(status);
            Map<String, Object> actions = new LinkedHashMap<>();
            actions.put("edit", organizer && inScope && open);
            // Notified: Prepare Training (then Start Training); only an activity of self-reading is conducted while Notified, its people sign the reading before any start
            boolean notified = "NOTIFIED".equals(status);
            boolean readingOnly = notified && selfReadingOnly((UUID) row.get("id"));
            actions.put("prepare", conductor && inScope && notified && !readingOnly);
            actions.put("conduct", conductor && inScope && ("IN_PROGRESS".equals(status) || readingOnly));
            actions.put("approve", open && (steps.contains("CONTENT_APPROVE_FIRST") || steps.contains("CONTENT_APPROVE") || steps.contains("TRAINER_EXCEPTION")));
            // The person who prepared the list cannot confirm the completion while that separation rule is on: the menu says what the screen of the confirmation will allow, not more
            boolean preparedTheList = actor.getId().equals(row.get("listPreparedBy")) && com.eqms.service.SeparationRuleSwitch.isOn(jdbc, "TRAINING_ACTIVITY", "CONFIRM_COMPLETION", "LIST_PREPARER");
            actions.put("confirm", closer && inScope && "PENDING_QA_CONFIRMATION".equals(status) && !preparedTheList);
            // Same rule as the capability of the activity: Completed, of the original training (a supplementary is not supplemented again) and someone still needs one.
            actions.put("supplementary", organizer && inScope && "COMPLETED".equals(status) && row.get("parentActivityId") == null && needsSupplementary((UUID) row.get("id")));
            // "Complete Training" of a revision is a step of Document Control (the screen of the revision), offered there once QA has confirmed this training; it is not an action of this list.
            row.put("actions", actions);
            row.remove("organizerDepartmentId");
            row.remove("parentActivityId");
            row.remove("revisionStatus");
            row.remove("listPreparedBy");
            row.remove("attendanceSentAt");
            row.remove("resultsFinishedAt");
        }
        return rows;
    }

    /** The departments of the document of the training and where each stands (DEC-TRAINING-2026-12-02-01); only a person who may see the activity. A training that is not from a document has none. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> impactLines(UserAccount actor, UUID id) {
        Map<String, Object> activity = visible(actor, id);
        if (activity.get("document_id") == null || impactGate == null) return List.of();
        return impactGate.departmentLines(actor, id);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UserAccount actor, UUID id) {
        Map<String, Object> activity = visible(actor, id);
        Map<String, Object> out = TrainingRows.camel(activity);
        if (activity.get("assessment_def_id") != null) {
            Map<String, Object> chosen = new LinkedHashMap<>();
            chosen.put("assessmentId", activity.get("assessment_def_id"));
            chosen.put("code", activity.get("assessment_def_code"));
            chosen.put("version", activity.get("assessment_def_version"));
            chosen.put("name", activity.get("assessment_name"));
            chosen.put("revision", activity.get("assessment_def_revision"));
            chosen.put("kind", activity.get("assessment_kind"));
            chosen.put("maxScore", activity.get("assessment_max_score"));
            chosen.put("chosenAt", activity.get("assessment_chosen_at") == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(activity.get("assessment_chosen_at")));
            chosen.put("chosenByName", activity.get("assessment_chosen_by") == null ? null : jdbc.queryForList("select full_name from app_users where id = ?", String.class, activity.get("assessment_chosen_by")).stream().findFirst().orElse(null));
            chosen.put("itemCount", jdbc.queryForObject("select count(*) from training_assessment_def_items where def_id = ?", Integer.class, activity.get("assessment_def_id")));
            chosen.put("parts", parts((UUID) activity.get("assessment_def_id")));
            out.put("assessment", chosen);
        }
        // SOP.0025: an external training whose unit is not in the register of approved vendors gets a warning (it does not block)
        if ("EXTERNAL".equals(activity.get("kind"))) out.put("vendorWarning", vendors.check((String) activity.get("training_unit_name")));
        out.put("departmentName", jdbc.queryForObject("select name from departments where id=?", String.class, activity.get("organizer_department_id")));
        // Who opened it (the General Information tab shows it, as the one of a document does).
        out.put("createdByName", activity.get("created_by") == null ? null : jdbc.queryForList("select full_name from app_users where id=?", String.class, activity.get("created_by")).stream().findFirst().orElse(null));
        List<Map<String, Object>> sessions = TrainingRows.camel(jdbc.queryForList("""
            select s.*, u.full_name as trainer_name from training_sessions s left join app_users u on u.id = s.trainer_user_id where s.activity_id=? order by s.session_no
            """, id));
        boolean warnAfterDue = settings.warnScheduledAfterDue();
        for (Map<String, Object> session : sessions) {
            Map<String, Object> qualification = trainers.qualification((UUID) session.get("id"));
            @SuppressWarnings("unchecked")
            Map<String, Object> pendingException = (Map<String, Object>) qualification.get("exception");
            if (pendingException != null && "PENDING".equals(pendingException.get("status"))) {
                Integer mine = jdbc.queryForObject("select count(*) from training_approval_assignments where object_type='TRAINING_TRAINER_EXCEPTION' and object_id=? and status='PENDING' and assignee_user_id=?",
                        Integer.class, pendingException.get("id"), actor.getId());
                qualification.put("canDecide", mine != null && mine > 0);
            }
            session.put("trainerQualification", qualification);
            session.put("topics", TrainingRows.camel(jdbc.queryForList("select id, topic_text, document_id, document_revision_id, document_number, revision_number from training_session_topics where session_id=?", session.get("id"))));
            // A session scheduled after the due date of its activity is allowed but flagged (the setting "Warn when a session is scheduled after the due date").
            Object scheduled = session.get("scheduledOn");
            Object due = activity.get("due_date");
            session.put("scheduledAfterDue", warnAfterDue && scheduled != null && due instanceof java.sql.Date dueDate && LocalDate.parse(String.valueOf(scheduled)).isAfter(dueDate.toLocalDate()));
            // the content of the session: what it has (its own and the shared) and which assessment it chose
            session.put("content", Map.of("materials", 0, "forms", 0));
            session.put("assessment", sessionAssessment((UUID) session.get("id"), activity));
        }
        for (SessionContent content : sessionContent(activity)) {
            for (Map<String, Object> session : sessions) {
                if (!content.sessionId().equals(session.get("id"))) continue;
                Map<String, Object> view = new LinkedHashMap<>(content.result().toMap());
                view.put("materials", content.materials());
                view.put("forms", content.forms());
                session.put("content", view);
            }
        }
        out.put("sessions", sessions);
        if (activity.get("requirement_line_id") != null) out.put("requirementTopic", requirementTopic((UUID) activity.get("requirement_line_id")));
        out.put("participants", TrainingRows.camel(jdbc.queryForList(PARTICIPANT_SELECT + " order by p.full_name", id)));
        out.put("confirmations", TrainingRows.camel(jdbc.queryForList("""
            select c.id, c.kind, c.confirmed_at, c.remark, u.full_name as confirmed_by_name, c.department_id, d.name as department_name
              from training_active_confirmations c join app_users u on u.id = c.confirmed_by left join departments d on d.id = c.department_id
             where c.activity_id=? order by c.confirmed_at
            """, id)));
        // APD.0108: one list and one confirmation per department. Each department of the people who read on their own, with the head who confirms and what is still waiting.
        out.put("selfReadingDepartments", TrainingRows.camel(jdbc.queryForList("""
            select coalesce(d.id::text, '') as department_id, coalesce(d.name, nullif(btrim(p.department), ''), '—') as department_name,
                   count(*) as people, count(*) filter (where p.state = 'READ_CONFIRMED' and p.result = 'PENDING') as waiting, count(*) filter (where p.state = 'READ_CONFIRMED' and p.result <> 'PENDING') as verified,
                   count(*) filter (where p.state = 'INVITED') as invited,
                   h.full_name as head_name, (h.id = ?) as mine,
                   (select u2.full_name from training_active_confirmations c join app_users u2 on u2.id = c.confirmed_by where c.activity_id = ? and c.kind = 'HEAD_SELF_READING' and c.department_id is not distinct from d.id order by c.confirmed_at desc limit 1) as signed_by_name,
                   (select c.confirmed_at from training_active_confirmations c where c.activity_id = ? and c.kind = 'HEAD_SELF_READING' and c.department_id is not distinct from d.id order by c.confirmed_at desc limit 1) as signed_at
              from training_participants p join training_sessions s on s.id = p.session_id and s.method = 'SELF_READING'
              left join departments d on lower(btrim(d.name)) = lower(btrim(p.department)) left join app_users h on h.id = d.department_head_id
             where p.activity_id = ? and p.external_name is null
             group by d.id, d.name, btrim(p.department), h.id, h.full_name order by 2
            """, actor.getId(), id, id, id)));
        // A department that has no head (or is not in the master data): a person who holds the right to close a training confirms in place of the head, and the record says so.
        if (access.has(actor, "training.activity.close")) {
            for (Map<String, Object> d : (List<Map<String, Object>>) out.get("selfReadingDepartments")) {
                if (d.get("headName") == null) { d.put("mine", true); d.put("substitute", true); }
            }
        }
        out.put("approvers", TrainingRows.camel(approvals.assignments("TRAINING_ACTIVITY", id)));
        out.put("approverPlan", approverPlan(id));
        if (Set.of("NOTIFIED", "IN_PROGRESS").contains(String.valueOf(activity.get("status")))) out.put("invitations", invitationProgress(id));
        out.put("qaList", qaList(activity));
        // The pass mark is the one of Training Properties (the same setting the server uses to work out a result).
        out.put("passPercent", settings.passPercent());
        out.put("resultsFinishedAt", activity.get("results_finished_at") == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(activity.get("results_finished_at")));
        out.put("resultsFinishedByName", activity.get("results_finished_by") == null ? null : jdbc.queryForList("select full_name from app_users where id = ?", String.class, activity.get("results_finished_by")).stream().findFirst().orElse(null));
        out.put("contentRules", contentRules(activity).toMap());
        // Who did the steps that are signed but not kept as a confirmation, and when: the notice to the participants and the sending of the results to QA (the last time each happened).
        for (String[] step : new String[][] {{"NOTIFIED", "notified"}, {"PENDING_QA_CONFIRMATION", "resultsSent"}}) {
            Map<String, Object> event = jdbc.queryForList("select e.occurred_at, u.full_name from training_events e left join app_users u on u.id = e.actor_user_id where e.activity_id = ? and e.event_type = ? order by e.occurred_at desc limit 1", id, step[0]).stream().findFirst().orElse(null);
            out.put(step[1] + "At", event == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(event.get("occurred_at")));
            out.put(step[1] + "ByName", event == null ? null : event.get("full_name"));
        }
        // Who approved the document the training is for, and when (the last approval signature of its revision).
        Map<String, Object> docApproval = activity.get("revision_id") == null ? null : jdbc.queryForList("select full_name, signed_at from electronic_signatures where revision_id = ? and meaning = 'APPROVED' order by signed_at desc limit 1", activity.get("revision_id")).stream().findFirst().orElse(null);
        out.put("documentApprovedByName", docApproval == null ? null : docApproval.get("full_name"));
        out.put("documentApprovedAt", docApproval == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(docApproval.get("signed_at")));
        out.put("attendanceSentAt", activity.get("attendance_sent_at") == null ? null : com.eqms.util.DateTimeFormatUtils.formatDateTime(activity.get("attendance_sent_at")));
        out.put("attendanceSentByName", activity.get("attendance_sent_by") == null ? null : jdbc.queryForList("select full_name from app_users where id = ?", String.class, activity.get("attendance_sent_by")).stream().findFirst().orElse(null));
        // The documents that go with this Training Number (one number for the SOP and the documents it lists as related) and the revisions that wait for "Complete Training".
        out.put("groupRevisions", TrainingRows.camel(jdbc.queryForList("""
            select r.id as revision_id, r.document_id, r.document_number, r.revision_number, r.revision_name, r.status_code as revision_status,
                   (r.id = ?) as is_main
              from document_revisions r where r.training_activity_id = ? and r.status_code not in ('CLOSED_CANCELLED','OBSOLETED') and coalesce(r.training_mode, '') <> 'COVERED' order by (r.id = ?) desc, r.document_number
            """, activity.get("revision_id"), id, activity.get("revision_id"))));
        out.put("resultsToQa", resultsToQa(activity));
        // The status the activity was cancelled from, so that the stepper shows how far it had come (read from the event written at the cancellation).
        out.put("cancelledFromStatus", "CANCELLED".equals(activity.get("status")) ? jdbc.queryForList("select payload->>'from' from training_events where activity_id=? and event_type='CANCELLED' order by occurred_at desc limit 1", String.class, id).stream().findFirst().orElse(null) : null);
        out.put("workflow", TrainingWorkflows.activity((String) activity.get("status"), (String) out.get("cancelledFromStatus")));
        Map<String, Object> caps = withEngine(actor, activity, capabilities(actor, activity));
        out.put("capabilities", caps);
        if (Boolean.TRUE.equals(caps.get("confirmList"))) out.put("listMissing", missingFromList(id));
        return out;
    }

    /** Read-only roster query; legacy detail/command responses retain their existing shape. */
    @Transactional(readOnly = true)
    public com.eqms.dto.user.PageResponse<Map<String, Object>> participantPage(UserAccount actor, UUID id, UUID sessionId,
            String group, String search, int page, int limit) {
        return participantPage(actor, id, sessionId, group, search, page, limit, null, null);
    }

    /** The columns of the participant tables that the person can sort by; only these keys become SQL. */
    private static final Map<String, String> PARTICIPANT_SORT = Map.of(
            "code", "lower(p.employee_code)", "name", "lower(p.full_name)", "department", "lower(p.department)", "state", "p.state", "result", "p.result",
            "read", "p.read_confirmed_at", "sign", "p.state", "participation", "p.participation_role");

    @Transactional(readOnly = true)
    public com.eqms.dto.user.PageResponse<Map<String, Object>> participantPage(UserAccount actor, UUID id, UUID sessionId,
            String group, String search, int page, int limit, String sortBy, String sortDirection) {
        return participantPage(actor, id, sessionId, group, search, page, limit, sortBy, sortDirection, null);
    }

    /**
     * The same page with one more filter for the single list of the people of an activity: the attendance (PRESENT took part or read, ABSENT is away or planned away, WAITING is invited and
     * not away). The search reads the name, the employee ID and the department; every value is bound, never joined into the SQL.
     */
    @Transactional(readOnly = true)
    public com.eqms.dto.user.PageResponse<Map<String, Object>> participantPage(UserAccount actor, UUID id, UUID sessionId,
            String group, String search, int page, int limit, String sortBy, String sortDirection, String attendance) {
        visible(actor, id);
        String key = group == null ? "ALL" : group.toUpperCase(Locale.ROOT);
        if (!Set.of("ALL", "EMPLOYEES", "ABSENT", "OUTSIDE").contains(key)) throw new IllegalArgumentException("TRAINING_PARTICIPANT_GROUP_INVALID");
        String where = "";
        List<Object> args = new ArrayList<>(); args.add(id);
        if (sessionId != null) { where += " and p.session_id=?"; args.add(sessionId); }
        String away = "(p.state='ABSENT' or (p.state='INVITED' and nullif(p.planned_absence,'') is not null))";
        if (key.equals("EMPLOYEES")) where += " and p.person_user_id is not null and not " + away;
        if (key.equals("ABSENT")) where += " and p.person_user_id is not null and " + away;
        if (key.equals("OUTSIDE")) where += " and p.person_user_id is null";
        String presence = attendance == null || attendance.isBlank() ? "" : attendance.trim().toUpperCase(Locale.ROOT);
        switch (presence) {
            case "" -> { }
            case "PRESENT" -> where += " and p.state in ('ATTENDED','ONLINE','READ_CONFIRMED')";
            case "ABSENT" -> where += " and " + away;
            case "WAITING" -> where += " and p.state = 'INVITED' and nullif(p.planned_absence,'') is null";
            default -> throw new IllegalArgumentException("TRAINING_PARTICIPANT_ATTENDANCE_INVALID");
        }
        if (search != null && !search.isBlank()) {
            where += " and (eqms_fold(coalesce(p.full_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(p.employee_code,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(p.department,'')) like eqms_fold(?) escape '\\')";
            String needle = "%" + escapeLike(search.trim().toLowerCase(Locale.ROOT)) + "%";
            args.add(needle); args.add(needle); args.add(needle);
        }
        Long total = jdbc.queryForObject("select count(*) from training_participants p where p.activity_id=?" + where, Long.class, args.toArray());
        int safePage = Math.max(1, page), size = Math.max(1, Math.min(100, limit));
        args.add(size); args.add((long) (safePage - 1) * size);
        var rows = TrainingRows.camel(jdbc.queryForList(PARTICIPANT_SELECT + where + TrainingRows.orderBy(sortBy, sortDirection, PARTICIPANT_SORT, "lower(p.full_name), p.id") + " limit ? offset ?", args.toArray()));
        return new com.eqms.dto.user.PageResponse<>(rows, new com.eqms.dto.user.PaginationResponse(safePage, size,
                total == null ? 0 : total, total == null ? 0 : (int) Math.ceil((double) total / size)));
    }

    /** True when a person who was absent or who failed can be put on a supplementary training now: the account is Active (or the person has none) and no supplementary training of the activity lists them yet. */
    private boolean needsSupplementary(UUID activityId) {
        return jdbc.queryForList("select p.person_user_id, u.status as account_status from training_participants p left join app_users u on u.id = p.person_user_id where p.activity_id = ? and (p.state = 'ABSENT' or p.result = 'FAILED')", activityId)
                .stream().anyMatch(r -> (r.get("person_user_id") == null || "Active".equals(r.get("account_status"))) && !hasSupplementary(activityId, r.get("person_user_id")));
    }

    /** True when a supplementary (make-up) training of the activity already lists the person. */
    private boolean hasSupplementary(UUID activityId, Object personUserId) {
        if (!(personUserId instanceof UUID person)) return false;
        Integer found = jdbc.queryForObject("""
            select count(*) from training_activities c where c.parent_activity_id = ? and c.status <> 'CANCELLED'
               and exists (select 1 from training_participants x where x.activity_id = c.id and x.person_user_id = ?)
            """, Integer.class, activityId, person);
        return found != null && found > 0;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> overview(UserAccount actor, UUID id, UUID sessionId, boolean participantContext) {
        Map<String, Object> result = new LinkedHashMap<>(get(actor, id));
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> people = (List<Map<String, Object>>) result.get("participants");
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("all", participantStats(people));
        Map<String, Object> sessions = new LinkedHashMap<>();
        people.stream().map(p -> p.get("sessionId")).filter(java.util.Objects::nonNull).distinct()
                .forEach(sid -> sessions.put(sid.toString(), participantStats(people.stream().filter(p -> sid.equals(p.get("sessionId"))).toList())));
        stats.put("sessions", sessions);
        result.put("participantSummary", stats);
        // a candidate whose account is not Active (left the company, suspended on a long leave) is shown but cannot be put on a make-up training until the account is Active again (D-SRM-6)
        List<Map<String, Object>> candidates = people.stream().filter(p -> "ABSENT".equals(p.get("state")) || "FAILED".equals(p.get("result")))
                .map(p -> {
                    Map<String, Object> c = new LinkedHashMap<>(p);
                    c.put("canOfferSupplementary", p.get("personUserId") == null || "Active".equals(p.get("accountStatus")));
                    c.put("hasSupplementary", hasSupplementary(id, p.get("personUserId")));
                    return c;
                }).toList();
        result.put("supplementaryCandidates", candidates);
        result.put("supplementaryPending", candidates.stream().filter(c -> !Boolean.TRUE.equals(c.get("hasSupplementary")) && Boolean.TRUE.equals(c.get("canOfferSupplementary"))).count());
        result.put("supplementaryBlocked", candidates.stream().filter(c -> !Boolean.TRUE.equals(c.get("canOfferSupplementary"))).count());
        result.put("participants", participantContext ? people : List.of());
        result.put("sessionParticipants", participantContext ? people.stream().filter(p -> sessionId == null || sessionId.equals(p.get("sessionId"))).toList() : List.of());
        return result;
    }

    private Map<String, Long> participantStats(List<Map<String, Object>> people) {
        Map<String, Long> stats = new LinkedHashMap<>();
        stats.put("total", (long) people.size());
        stats.put("pending", people.stream().filter(p -> "INVITED".equals(p.get("state"))).count());
        stats.put("attendancePending", people.stream().filter(p -> "INVITED".equals(p.get("state")) && !StringUtils.hasLength(java.util.Objects.toString(p.get("plannedAbsence"), ""))).count());
        // A person who takes no assessment (trainer, attends only, listed only) is not waiting for one.
        stats.put("eligible", people.stream().filter(p -> p.get("personUserId") != null && Set.of("ATTENDED", "ONLINE").contains(p.get("state")) && (p.get("participationRole") == null || "TRAINEE".equals(p.get("participationRole")))).count());
        stats.put("unscored", people.stream().filter(p -> p.get("personUserId") != null && Set.of("ATTENDED", "ONLINE").contains(p.get("state")) && "PENDING".equals(p.get("result"))).count());
        stats.put("present", people.stream().filter(p -> Set.of("ATTENDED", "ONLINE", "READ_CONFIRMED").contains(p.get("state"))).count());
        stats.put("absent", people.stream().filter(p -> "ABSENT".equals(p.get("state")) || ("INVITED".equals(p.get("state")) && StringUtils.hasLength(java.util.Objects.toString(p.get("plannedAbsence"), "")))).count());
        stats.put("actualAbsent", people.stream().filter(p -> "ABSENT".equals(p.get("state"))).count());
        stats.put("passed", people.stream().filter(p -> "PASSED".equals(p.get("result"))).count());
        stats.put("failed", people.stream().filter(p -> "FAILED".equals(p.get("result"))).count());
        stats.put("readPending", people.stream().filter(p -> "READ_CONFIRMED".equals(p.get("state")) && "PENDING".equals(p.get("result"))).count());
        return stats;
    }

    private static final String PARTICIPANT_SELECT = """
select p.id, p.session_id, p.person_user_id, p.full_name, p.employee_code, p.department, p.position, p.external_name, p.external_org, p.state, p.result,
                   p.absence_reason, p.planned_absence, p.added_reason, p.sign_mode, p.read_confirmed_at, p.last_read_reminder_at,
                   -- the department whose list put the person on the training (TrainingDocumentIntegrationService.listReason), null for a person the organizer added
                   substring(p.added_reason from '^Sent to Document Control before the approval [(](.*)[)]$') as list_department,
                   p.participation_role, p.participation_reason, p.participation_set_at, (select su.full_name from app_users su where su.id = p.participation_set_by) as participation_set_by_name,
                   case when not exists (select 1 from training_exam_questions q where q.activity_id = p.activity_id) then null
                        when exists (select 1 from training_exam_attempts t where t.participant_id = p.id and t.status = 'SUBMITTED') then 'DONE'
                        when exists (select 1 from training_exam_attempts t where t.participant_id = p.id and t.status = 'IN_PROGRESS' and (t.due_at is null or t.due_at + interval '60 seconds' >= now())) then 'OPEN'
                        when exists (select 1 from training_exam_attempts t where t.participant_id = p.id and t.status = 'IN_PROGRESS') then 'USED'
                        when (select count(*) from training_exam_attempts t where t.participant_id = p.id) > (select count(*) from training_exam_resets r where r.participant_id = p.id) then 'USED'
                        else 'READY' end as exam_state,
                   (select max(attempt_no) from training_assessments a where a.participant_id = p.id) as attempts,
                   (select a.percent from training_assessments a where a.participant_id = p.id order by attempt_no desc limit 1) as last_percent,
                   (select a.score_obtained from training_assessments a where a.participant_id = p.id order by attempt_no desc limit 1) as last_score,
                   (select a.score_max from training_assessments a where a.participant_id = p.id order by attempt_no desc limit 1) as last_max,
                   (select a.part from training_assessments a where a.participant_id = p.id order by attempt_no desc limit 1) as last_part,
                   -- the parts of a checklist whose last attempt failed: the person stays failed until they are passed, whatever the last score says
                   (select string_agg(l.part, ', ' order by l.part) from (select distinct on (a.part) a.part, a.result from training_assessments a
                        where a.participant_id = p.id and a.part is not null order by a.part, a.attempt_no desc) l where l.result = 'FAILED') as failed_parts,
                   (select au.avatar from app_users au where au.id = p.person_user_id) as avatar,
                   (select au.status from app_users au where au.id = p.person_user_id) as account_status
              from training_participants p where p.activity_id=?
        """;

    /**
     * People the effective matrices require to be trained on the topics of the session, who have no valid training on it yet (never trained, or the annual training is
     * due again) and are not on the session. The server decides; the screen only offers them to the organizer, who adds them with one click.
     */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> suggestedParticipants(UserAccount actor, UUID activityId, UUID sessionId) {
        Map<String, Object> activity = store.activity(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        Integer belongs = jdbc.queryForObject("select count(*) from training_sessions where id=? and activity_id=?", Integer.class, sessionId, activityId);
        if (belongs == null || belongs == 0) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        List<Object> args = new ArrayList<>();
        args.add(sessionId);
        args.add(activity.get("parent_activity_id") != null);
        args.add(sessionId);
        args.add(sessionId);
        String scope = "";
        if (!access.allDepartments(actor)) {
            // also the people kept under the department of the organizer without one of their own (senior management under QA, DEC-TRAINING-2026-12-12-01)
            scope = " and (lower(trim(u.department)) = lower(trim(?)) or exists (select 1 from training_person_positions sp join training_job_roles sr on sr.id = sp.position_id and sr.holder_user_id = u.id"
                    + " where sp.person_user_id = u.id and sp.valid_to is null and sr.department_id = ?))";
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
            UUID ownDepartment = access.departmentOf(actor);
            args.add(ownDepartment == null ? new UUID(0L, 0L) : ownDepartment);
        }
        String sql = """
            select * from (
              select distinct on (u.id, tp.topic_text) u.id as person_id, u.full_name, u.employee_code, u.department, rp.position_name as position_name, tp.topic_text, r.annual_required,
                     st.last_done, st.status
                from training_session_topics tp
                join training_effective_requirements r on true
                join lateral (
                  select pp.person_user_id as person_id, p.name as position_name
                    from training_matrix_cells c join training_person_positions pp on pp.position_id = c.position_id and pp.valid_to is null join training_job_roles p on p.id = pp.position_id
                   where c.row_id = r.id
                  union
                  select u2.id, null::varchar from departments dp join app_users u2 on lower(trim(u2.department)) = lower(trim(dp.name))
                   where dp.id = r.department_id and r.all_employees
                  union
                  select hp.person_user_id, null::varchar from training_person_positions hp join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id is not null join app_users u4 on u4.id = hp.person_user_id
                   where hp.valid_to is null and hr.department_id = r.department_id and r.all_employees and (r.row_group <> 'DEPARTMENT_GENERAL' or nullif(trim(u4.department), '') is not null)) rp on true
                join app_users u on u.id = rp.person_id and u.status = 'Active'
                left join documents md on md.id = r.document_id
                cross join lateral training_requirement_state(u.id, md.document_number, r.topic_text, r.annual_required) st
               where tp.session_id = ? and ((r.document_id is not null and r.document_id = tp.document_id) or (r.topic_text is not null and not cast(? as boolean) and training_topic_key(r.topic_text) = training_topic_key(tp.topic_text)))
                 and not exists (select 1 from training_participants x where x.session_id = ? and x.person_user_id = u.id)
                 and not exists (select 1 from training_sessions ts where ts.id = ? and ts.trainer_user_id = u.id)
              """ + scope + """
              order by u.id, tp.topic_text) x
             where x.status <> 'OK'
             order by x.full_name, x.topic_text limit 200
            """;
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList(sql, args.toArray()));
        for (Map<String, Object> row : rows) row.put("reason", row.get("status"));
        return rows;
    }

    private static final java.util.Map<String, String> GROUP_COLUMNS = java.util.Map.of(
            "BUSINESS_UNIT", "u.business_unit",
            "DEPARTMENT", "u.department");

    private static String groupColumn(String by) {
        return com.eqms.util.SqlIdentifier.requireAllowed(by, GROUP_COLUMNS, "TRAINING_GROUP_INVALID");
    }

    /** The business units or departments of the people the person may choose, each with its number of active people (the own department unless the person may act on all). */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> peopleGroups(UserAccount actor, String by) {
        access.require(actor, "training.activity.organize", "training.activity.conduct");
        String column = groupColumn(by);
        List<Object> args = new ArrayList<>();
        String scope = "";
        if (!access.allDepartments(actor)) {
            scope = " and lower(trim(u.department)) = lower(trim(?))";
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
        }
        return TrainingRows.camel(jdbc.queryForList("select " + column + " as name, count(*) as total from app_users u where u.status = 'Active' and " + column + " is not null and " + column + " <> ''" + scope
                + " group by " + column + " order by " + column, args.toArray()));
    }

    /** The active people of the business units or departments chosen, in the same scope (at most 500). */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> peopleInGroups(UserAccount actor, String by, List<String> names) {
        access.require(actor, "training.activity.organize", "training.activity.conduct");
        if (names == null || names.isEmpty()) return List.of();
        String column = groupColumn(by);
        List<Object> args = new ArrayList<>(names.stream().limit(50).toList());
        String marks = String.join(",", java.util.Collections.nCopies(args.size(), "?"));
        String scope = "";
        if (!access.allDepartments(actor)) {
            scope = " and lower(trim(u.department)) = lower(trim(?))";
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
        }
        return TrainingRows.camel(jdbc.queryForList("select u.id, u.full_name, u.employee_code, u.department, u.position, u.email, u.business_unit from app_users u where u.status = 'Active' and " + column + " in (" + marks + ")" + scope
                + " order by u.full_name limit 500", args.toArray()));
    }

    /** Active people to choose as trainer or participant: the own department unless the person may act on all departments. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> people(UserAccount actor, String search, int limit) {
        return people(actor, search, limit, null);
    }

    /**
     * People to choose from (a trainer, a person of a list). With the training unit of a session (HR or QA, SOP.0003 5.1.1), the people of the department chosen for that unit in Training Properties
     * are offered too and come first, marked `inUnit`; nobody else is taken out (a suggestion, not a rule: the trainer conditions are checked as before). Owner 2026-12-04.
     */
    public List<Map<String, Object>> people(UserAccount actor, String search, int limit, String unit) {
        access.require(actor, "training.activity.organize", "training.activity.conduct");
        String like = "%" + escapeLike((search == null ? "" : search.trim()).toLowerCase(Locale.ROOT)) + "%";
        UUID unitDepartment = "HR".equals(unit) ? settings.hrDepartmentId() : "QA".equals(unit) ? settings.qaDepartmentId() : null;
        String unitName = unitDepartment == null ? null : jdbc.queryForList("select name from departments where id = ?", String.class, unitDepartment).stream().findFirst().orElse(null);
        String unitTest = unitName == null ? "false" : "lower(trim(coalesce(u.department,''))) = lower(trim(?))";
        List<Object> args = new ArrayList<>();
        if (unitName != null) args.add(unitName);
        args.add(like);
        args.add(like);
        String scope = "";
        if (!access.allDepartments(actor)) {
            scope = " and (lower(trim(u.department)) = lower(trim(?))" + (unitName == null ? "" : " or " + unitTest) + ")";
            args.add(actor.getDepartment() == null ? "" : actor.getDepartment());
            if (unitName != null) args.add(unitName);
        }
        args.add(Math.min(Math.max(limit, 1), 50));
        String sql = "select u.id, u.full_name, u.employee_code, u.department, u.position, u.email, u.business_unit, " + unitTest + " as in_unit from app_users u"
                + " where u.status = 'Active' and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(u.username) like eqms_fold(?) escape '\\')"
                + scope + " order by in_unit desc, u.full_name limit ?";
        return TrainingRows.camel(jdbc.queryForList(sql, args.toArray()));
    }

    /** What the screen may offer the person for this activity. Only a hint: every command checks again. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.authorization.EngineCapabilities engineCapabilities;

    /** The buttons follow the decision of the Hybrid engine (EngineCapabilities); the keys that name no action stay as the hints were. */
    private Map<String, Object> withEngine(UserAccount actor, Map<String, Object> row, Map<String, Object> caps) {
        return engineCapabilities == null ? caps : engineCapabilities.apply(actor, "TRAINING_ACTIVITY", (UUID) row.get("id"), caps,
                Map.of(), Map.ofEntries(Map.entry("edit", "UPDATE"), Map.entry("planSessions", "ADD_SESSION"), Map.entry("addParticipants", "ADD_PARTICIPANTS"), Map.entry("confirmList", "CONFIRM_LIST"), Map.entry("notify", "NOTIFY"), Map.entry("startTraining", "START_TRAINING"), Map.entry("sendAttendanceList", "SEND_ATTENDANCE_LIST"), Map.entry("finishTraining", "FINISH"), Map.entry("confirmCompletion", "CONFIRM_COMPLETION"), Map.entry("reopenContent", "REOPEN_CONTENT"), Map.entry("submitForApproval", "SUBMIT_FOR_APPROVAL"), Map.entry("cancel", "CANCEL"), Map.entry("addSupplementary", "SUPPLEMENTARY"), Map.entry("changeTrainer", "CHANGE_TRAINER")));
    }

    private Map<String, Object> capabilities(UserAccount actor, Map<String, Object> activity) {
        String status = String.valueOf(activity.get("status"));
        UUID department = (UUID) activity.get("organizer_department_id");
        boolean organize = access.has(actor, "training.activity.organize") && access.inScope(actor, department);
        // Select Approver and Submit for Approval: only the people of the department that organizes the training (DEC-TRAINING-2026-11-25-2)
        boolean organizeOwn = access.has(actor, "training.activity.organize") && access.inOwnDepartment(actor, department);
        boolean conduct = access.has(actor, "training.activity.conduct", "training.activity.organize") && access.inScope(actor, department);
        boolean open = !Set.of("COMPLETED", "CANCELLED", "RESERVED").contains(status);
        boolean sender = "IN_PROGRESS".equals(status) && isSender(actor, activity);
        boolean listSent = activity.get("attendance_sent_at") != null;
        boolean finished = activity.get("results_finished_at") != null;
        Map<String, Object> caps = new LinkedHashMap<>();
        caps.put("edit", organize && "PLANNED".equals(status));
        // SOP.0003 5.1: QA (Training Administration) says which activities are GMP training (DEC-TRAINING-2026-12-05-01, 2A)
        caps.put("markGmp", access.has(actor, "training.admin.manage"));
        caps.put("planSessions", organize && "PLANNED".equals(status));
        // Once the training has started the plan is fixed: a session not yet held may still be moved. People are added only while the list is being prepared (SOP.0003 5.3.4);
        // later, a person who was not on the list is trained in a make-up or in a new unplanned training.
        caps.put("adjustPlan", organize && Set.of("PLANNED", "NOTIFIED", "IN_PROGRESS").contains(status));
        caps.put("addParticipants", organize && "PLANNED".equals(status) && activity.get("list_prepared_by") == null);
        Integer people = jdbc.queryForObject("select count(*) from training_participants where activity_id=?", Integer.class, activity.get("id"));
        boolean listDone = activity.get("list_prepared_by") != null;
        caps.put("removeParticipants", organize && "PLANNED".equals(status) && !listDone);
        caps.put("confirmList", organize && "PLANNED".equals(status) && people != null && people > 0 && !listDone);
        boolean externalKind = "EXTERNAL".equals(activity.get("kind"));
        UUID activityId = (UUID) activity.get("id");
        // Select Approver and Submit for Approval: while the activity is Planned and has content to approve; Submit appears once the two approvers are saved
        caps.put("designateApprovers", organizeOwn && "PLANNED".equals(status) && !externalKind);
        // Submit for Approval is offered only when everything the approvers sign is in place (DEC-TRAINING-2026-11-25-1); what is missing is listed instead, in the order of the steps
        List<String> submitMissing = organizeOwn && "PLANNED".equals(status) && !externalKind ? submitBlockers(activity) : List.of();
        caps.put("submitForApproval", organizeOwn && "PLANNED".equals(status) && !externalKind && submitMissing.isEmpty());
        caps.put("submitBlockers", submitMissing);
        caps.put("notify", organize && (externalKind ? "PLANNED".equals(status) : ("PENDING_APPROVAL".equals(status) && confirmed(activityId, "CONTENT_APPROVED"))));
        caps.put("notifyBlockers", Set.of("PLANNED", "PENDING_APPROVAL").contains(status) ? notifyBlockers(activityId, people == null ? 0 : people, listDone) : List.of());
        caps.put("hold", conduct && "IN_PROGRESS".equals(status));
        // Start Training (owner decision 2026-11-23): from Notified, with a signature, once the preparation is done and the tests are printed; a self-reading only activity starts when its readings are verified
        caps.put("startTraining", conduct && "NOTIFIED".equals(status) && !selfReadingOnly(activityId));
        caps.put("startBlockers", "NOTIFIED".equals(status) ? startBlockers(activity) : List.of());
        caps.put("startWarnings", "NOTIFIED".equals(status) ? inactiveTrainers(activityId) : List.of());
        caps.put("changeTrainer", organize && "NOTIFIED".equals(status) && !externalKind);
        // Send the invitations again to the people the last batch did not reach
        caps.put("resendNotifications", organize && "NOTIFIED".equals(status) && ((Number) invitationProgressOrZero(activityId)).intValue() > 0);
        caps.put("recordAttendance", conduct && "IN_PROGRESS".equals(status));
        // How each person takes part (trainee, trainer, attends only, listed only) is decided before the training and on the day, until the trainer finishes it.
        caps.put("setParticipation", conduct && Set.of("PLANNED", "IN_PROGRESS").contains(status) && !finished && !"EXTERNAL".equals(activity.get("kind")));
        caps.put("printPaper", conduct && Set.of("NOTIFIED", "IN_PROGRESS").contains(status));
        // The trainer reminds a person of a self-reading who has not signed yet (the button is on the person's line in the Reading step)
        caps.put("remindToRead", conduct && Set.of("NOTIFIED", "IN_PROGRESS").contains(status));
        caps.put("excuseReader", conduct && Set.of("NOTIFIED", "IN_PROGRESS").contains(status));
        caps.put("rollCall", conduct && "IN_PROGRESS".equals(status));
        caps.put("transcribe", conduct && access.has(actor, "training.paper.transcribe") && "IN_PROGRESS".equals(status));
        caps.put("verifyTranscription", access.has(actor, "training.paper.verify") && access.inScope(actor, department) && "IN_PROGRESS".equals(status));
        caps.put("recordAssessment", access.has(actor, "training.assessment.record") && access.inScope(actor, department) && "IN_PROGRESS".equals(status));
        caps.put("confirmCompletion", access.has(actor, "training.activity.close") && "PENDING_QA_CONFIRMATION".equals(status));
        caps.put("editRemarks", organize && Set.of("PLANNED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION").contains(status));
        caps.put("editSession", organize && "PLANNED".equals(status));
        // A training from a document is finished in Document Control: the revision waits for "Complete Training" once the activity is completed.
        // The trainer sends the attendance list (the screen turns the button on when everyone is recorded), then, with every result in, finishes the training and sends the results to QA.
        // A training of self-reading only has no attendance list APD.0117 to send (SOP.0003: its list is APD.0108, signed in the system): its trainer finishes it once nobody is left Invited (owner decision 2026-10-31)
        boolean readingOnly = selfReadingOnly((UUID) activity.get("id"));
        caps.put("sendAttendanceList", sender && !listSent && !readingOnly);
        caps.put("finishTraining", sender && (listSent || (readingOnly && readersSettled((UUID) activity.get("id")))) && allResultsIn((UUID) activity.get("id")) && allScansIn((UUID) activity.get("id")));
        caps.put("setContentExemptions", organize && "PLANNED".equals(status) && !contentLocked((UUID) activity.get("id")));
        // The assessment of the library is chosen, like a file is uploaded, until the content is approved.
        caps.put("chooseAssessment", organize && "PLANNED".equals(status) && !"EXTERNAL".equals(activity.get("kind")) && !contentLocked((UUID) activity.get("id")));
        caps.put("reopenContent", organize && !"EXTERNAL".equals(activity.get("kind")) && ("PENDING_APPROVAL".equals(status) || ("NOTIFIED".equals(status) && contentLocked((UUID) activity.get("id")))));
        // Cancel (DEC-TRAINING-2026-11-25-3): not for the training of a revision of Document Control (the revision waits for it; Document Control cancels a revision only while it is a Draft), and not once a person passed
        boolean ofRevision = activity.get("revision_id") != null;
        boolean mayCancel = access.has(actor, "training.activity.cancel") && access.inOwnDepartment(actor, department);
        caps.put("cancel", mayCancel && open && !ofRevision);
        // A supplementary training is offered only once the activity is Completed (the people who failed do not stop it from being completed; owner decision 2026-11-23) and only when someone needs one:
        // a person who was absent or who failed, whose account is Active and whom no supplementary training of the activity lists yet. Everyone passed, or everyone already arranged: nothing to organize.
        caps.put("addSupplementary", organize && "COMPLETED".equals(status) && needsSupplementary((UUID) activity.get("id")));
        return caps;
    }

    /**
     * SOP.0003 5.3.7: the results of the assessment go to QA within the working days set in Training Properties (Monday to Friday, Monday to Saturday or calendar days), counted from the day the last session was held.
     * Null before the training is notified and after it is cancelled. The state tells whether it is still waiting for a session, due, due today, overdue, or sent (on time or late).
     */
    private Map<String, Object> resultsToQa(Map<String, Object> activity) {
        if (Set.of("RESERVED", "PLANNED", "CANCELLED").contains(String.valueOf(activity.get("status")))) return null;
        UUID id = (UUID) activity.get("id");
        java.sql.Date held = jdbc.queryForObject("select max(held_on) from training_sessions where activity_id = ? and status = 'PLANNED'", java.sql.Date.class, id);
        java.sql.Timestamp sent = jdbc.queryForObject("select min(occurred_at) from training_events where activity_id = ? and event_type = 'PENDING_QA_CONFIRMATION'", java.sql.Timestamp.class, id);
        Map<String, Object> limit = jdbc.queryForMap("select results_due_days, results_due_day_type from training_settings where id = 1");
        int days = ((Number) limit.get("results_due_days")).intValue();
        String dayType = String.valueOf(limit.get("results_due_day_type"));
        LocalDate today = LocalDate.now(TrainingNumberService.ZONE);
        LocalDate due = held == null ? null : TrainingWorkingDays.add(held.toLocalDate(), days, dayType);
        LocalDate sentOn = sent == null ? null : sent.toInstant().atZone(TrainingNumberService.ZONE).toLocalDate();
        String state;
        if (sentOn != null) state = due == null || !sentOn.isAfter(due) ? "SENT" : "SENT_LATE";
        else if (due == null) state = "WAITING";
        else if (today.isAfter(due)) state = "OVERDUE";
        else state = today.equals(due) ? "DUE_TODAY" : "DUE";
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("state", state);
        out.put("days", days);
        out.put("dayType", dayType);
        out.put("dueOn", due == null ? null : due.toString());
        out.put("sentOn", sentOn == null ? null : sentOn.toString());
        return out;
    }

    /**
     * SOP.0003 5.3.6: for a new or revised document the attendance list goes to QA on the day the training is held. The software shows where the activity stands against that day
     * and records a late sending; it never blocks the work (the SOP date is a default, the deviation is kept). Null when the rule does not apply.
     */
    private Map<String, Object> qaList(Map<String, Object> activity) {
        if (activity.get("document_id") == null || !Set.of("NEW_SOP", "SOP_VERSION").contains(String.valueOf(activity.get("kind_reason")))) return null;
        UUID id = (UUID) activity.get("id");
        java.sql.Date held = jdbc.queryForObject("select max(held_on) from training_sessions where activity_id = ? and status = 'PLANNED'", java.sql.Date.class, id);
        // The list for QA of SOP.0003 5.3.6 is the attendance list: its sending is the step "Send attendance list to QA".
        java.sql.Timestamp sent = (java.sql.Timestamp) activity.get("attendance_sent_at");
        LocalDate today = LocalDate.now(TrainingNumberService.ZONE);
        LocalDate due = held == null ? null : held.toLocalDate();
        LocalDate sentOn = sent == null ? null : sent.toInstant().atZone(TrainingNumberService.ZONE).toLocalDate();
        String state;
        if (sentOn != null) state = due == null || !sentOn.isAfter(due) ? "SENT" : "SENT_LATE";
        else if (due == null) state = "WAITING";
        else if (today.isAfter(due)) state = "OVERDUE";
        else state = today.equals(due) ? "DUE_TODAY" : "DUE";
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("state", state);
        out.put("dueOn", due == null ? null : due.toString());
        out.put("sentOn", sentOn == null ? null : sentOn.toString());
        return out;
    }

    /** What is still missing before the participants can be notified: the same rules as notifyActivity, as a list the screen can show. */
    /**
     * What stops Submit for Approval, as stable codes in the order of the steps of the screen (DEC-TRAINING-2026-11-25-1): a session with a trainer, people on every session, the confirmed list, the
     * material and the test, and the two approvers saved. The server applies the same rules when the step is taken; the screen shows the button only when this list is empty.
     */
    private List<String> submitBlockers(Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        List<String> out = new ArrayList<>();
        List<Map<String, Object>> sessions = jdbc.queryForList("select id, trainer_user_id, external_trainer_name from training_sessions where activity_id = ? and status = 'PLANNED' order by session_no", id);
        if (sessions.isEmpty()) out.add("TRAINING_SESSION_REQUIRED");
        else if (sessions.stream().anyMatch(x -> x.get("trainer_user_id") == null && blankToNull((String) x.get("external_trainer_name")) == null)) out.add("TRAINING_TRAINER_REQUIRED");
        // an approved activity cannot change its trainer: an unqualified one is found before it is sent for approval (the same test as before the participants are told)
        if (sessions.stream().anyMatch(x -> !trainers.cleared((UUID) x.get("id")))) out.add("TRAINING_TRAINER_NOT_QUALIFIED");
        boolean withoutPeople = false;
        for (Map<String, Object> x : sessions) {
            Integer people = jdbc.queryForObject("select count(*) from training_participants where session_id = ?", Integer.class, x.get("id"));
            if (people == null || people == 0) withoutPeople = true;
        }
        if (withoutPeople) out.add("TRAINING_PARTICIPANT_REQUIRED");
        else if (!sessions.isEmpty() && activity.get("list_prepared_by") == null) out.add("TRAINING_LIST_NOT_CONFIRMED");
        out.addAll(contentRules(activity).missing());
        if (approverPlan(id) == null) out.add("TRAINING_APPROVERS_NOT_SAVED");
        return out;
    }

    /** The assessment of the impact of a new or revised document on the training matrix (SOP.0003 5.3.1); asked of the participants' notice, not of the activity itself. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrainingImpactService impactGate;

    /** The e-mails to the people who prepare the training room (SOP.0003 5.3.6); absent in a unit test. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrainingVenueNotices venueNotices;

    private void tellRoom(UserAccount actor, UUID activityId, boolean notifying) {
        if (venueNotices != null) venueNotices.sync(actor, activityId, notifying);
    }

    private List<String> notifyBlockers(UUID id, int people, boolean listDone) {
        List<String> out = new ArrayList<>();
        String impact = impactGate == null ? null : impactGate.notifyBlocker(id);
        if (impact != null) out.add(impact);
        Integer sessions = jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and status='PLANNED'", Integer.class, id);
        if (sessions == null || sessions == 0) out.add("TRAINING_SESSION_REQUIRED");
        else {
            Integer noTrainer = isExternal(id) ? 0 : jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and status='PLANNED' and trainer_user_id is null and external_trainer_name is null", Integer.class, id);
            if (noTrainer != null && noTrainer > 0) out.add("TRAINING_TRAINER_REQUIRED");
            for (UUID sessionId : jdbc.queryForList("select id from training_sessions where activity_id=? and status='PLANNED'", UUID.class, id)) {
                if (!trainers.cleared(sessionId)) { out.add("TRAINING_TRAINER_NOT_QUALIFIED"); break; }
            }
        }
        if (people == 0) out.add("TRAINING_PARTICIPANT_REQUIRED");
        else if (!listDone) out.add("TRAINING_LIST_NOT_CONFIRMED");
        if (isExternal(id)) {
            if (blankToNull((String) jdbc.queryForObject("select training_unit_name from training_activities where id=?", String.class, id)) == null) out.add("TRAINING_UNIT_REQUIRED");
        } else if (!confirmed(id, "CONTENT_APPROVED")) out.add("TRAINING_CONTENT_NOT_APPROVED");
        out.addAll(contentRules(store.activity(id).orElseThrow()).missing());
        return out;
    }

    // ------------------------------------------------------------------------------------------------------------------------------ creating and planning

    /** A year outside 2000 .. ten years ahead is a typing mistake (0001, 9999); refused wherever a training date is typed (owner 2026-12-16). */
    static void requireSensibleDate(LocalDate date, LocalDate today) {
        if (date != null && (date.getYear() < 2000 || date.getYear() > today.getYear() + 10)) throw new IllegalArgumentException("TRAINING_DATE_OUT_OF_RANGE");
    }

    private static void requireSensibleDate(LocalDate date) {
        requireSensibleDate(date, LocalDate.now(TrainingNumberService.ZONE));
    }

    @Transactional
    public Map<String, Object> create(UserAccount actor, CreateRequest request) {
        access.require(actor, "training.activity.organize");
        if (request == null) throw new IllegalArgumentException("TRAINING_KIND_INVALID");
        if (request.kind() == null || !CREATE_KINDS.contains(request.kind())) throw new IllegalArgumentException("TRAINING_KIND_INVALID");
        // The code of an initial or periodic training is allocated by QA (SOP 5.1.4); an unplanned or external one by the department that raised it.
        if (Set.of("INITIAL", "PERIODIC").contains(request.kind())) access.require(actor, "training.code.allocate");
        if ("EXTERNAL".equals(request.kind()) && (request.externalType() == null || !Set.of("ACTIVE", "PASSIVE").contains(request.externalType()))) throw new IllegalArgumentException("TRAINING_EXTERNAL_TYPE_REQUIRED");
        boolean external = "EXTERNAL".equals(request.kind());
        String unit = blankToNull(request.trainingUnitName());
        requireSensibleDate(request.dueDate());
        if (external && unit == null) throw new IllegalArgumentException("TRAINING_UNIT_REQUIRED");
        if ((unit != null && unit.length() > 255) || (request.vendorRef() != null && request.vendorRef().trim().length() > 120)) throw new IllegalArgumentException("TRAINING_UNIT_REQUIRED");
        UUID department = request.departmentId() != null ? request.departmentId() : access.departmentOf(actor);
        if (department == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_REQUIRED");
        access.requireScope(actor, department);
        TrainingNumberService.Issued issued = numbers.issueRoot(department);
        UUID id = UUID.randomUUID();
        jdbc.update("""
            insert into training_activities(id, training_number, base_number, organizer_department_id, year, serial, kind, kind_reason, external_type, status,
              due_date, remarks, training_unit_name, vendor_ref, created_by) values (?,?,?,?,?,?,?,?,?,'PLANNED',?,?,?,?,?)
            """, id, issued.baseNumber(), issued.baseNumber(), department, issued.year(), issued.serial(), request.kind(), request.kindReason(),
                external ? request.externalType() : null, request.dueDate(), request.remarks(), external ? unit : null, external ? blankToNull(request.vendorRef()) : null, actor.getId());
        Map<String, Object> created = store.activity(id).orElseThrow();
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "NUMBER_ISSUED", Map.of("number", issued.baseNumber(), "kind", request.kind()), actor.getId());
        store.auditActivity(actor, created, "TRAINING_ACTIVITY_CREATED", null, "PLANNED", issued.baseNumber(),
                java.util.List.of(com.eqms.util.AuditChanges.of("Training Number",null,issued.baseNumber())));
        return get(actor, id);
    }

    /**
     * SOP.0003 5.1 "trained in GMP": QA marks whether this activity is GMP training (DEC-TRAINING-2026-12-05-01, 2A). The mark may be set or taken off at any status, also on a
     * completed or legacy activity, with a reason; the records themselves do not change. It decides which records count when a trainer is checked.
     */
    @Transactional
    public Map<String, Object> setGmp(UserAccount actor, UUID id, GmpRequest request) {
        Map<String, Object> activity = visible(actor, id);
        access.require(actor, "training.admin.manage");
        if (request == null || request.gmp() == null) throw new IllegalArgumentException("TRAINING_ACTIVITY_GMP_REQUIRED");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        Boolean before = jdbc.queryForObject("select is_gmp from training_activities where id=? for update", Boolean.class, id);
        boolean after = request.gmp();
        if (Boolean.valueOf(after).equals(before)) return get(actor, id);
        String reason = request.reason().trim();
        jdbc.update("update training_activities set is_gmp=?, version=version+1, updated_at=now() where id=?", after, id);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "GMP_MARK_SET", Map.of("gmp", after, "reason", reason), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_ACTIVITY_GMP_MARKED", null, null, (after ? "Marked as GMP training: " : "No longer GMP training: ") + reason,
                List.of(TrainingStore.change("GMP training", Boolean.TRUE.equals(before) ? "Yes" : "No", after ? "Yes" : "No")));
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> update(UserAccount actor, UUID id, UpdateRequest request) {
        return shadow.around(actor, TYPE, id, "UPDATE", true, () -> updateInner(actor, id, request));
    }

    private static Map<String, String> activityValues(Object dueDate, Object remarks, Object unit, Object vendor) {
        Map<String, String> values = new java.util.LinkedHashMap<>();
        values.put("dueDate", dueDate == null ? null : dueDate.toString());
        values.put("remarks", remarks == null ? null : remarks.toString());
        values.put("trainingUnit", unit == null ? null : unit.toString());
        values.put("vendorReference", vendor == null ? null : vendor.toString());
        return values;
    }

    private Map<String, Object> updateInner(UserAccount actor, UUID id, UpdateRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        // a stored date is not judged again, so an old record can still get remarks
        if (request.dueDate() != null && !request.dueDate().toString().equals(String.valueOf(activity.get("due_date")))) requireSensibleDate(request.dueDate());
        // The remarks do not touch the training or its record, so they stay open until the activity is completed; the title, due date and training unit are fixed once it is notified.
        requireStatus(activity, "PLANNED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION");
        if (!"PLANNED".equals(activity.get("status"))) {
            boolean sameDue = String.valueOf(request.dueDate() == null ? null : request.dueDate()).equals(String.valueOf(activity.get("due_date") == null ? null : activity.get("due_date").toString()));
            boolean sameUnit = request.trainingUnitName() == null || blankToNull(request.trainingUnitName()) == null && activity.get("training_unit_name") == null || String.valueOf(blankToNull(request.trainingUnitName())).equals(String.valueOf(activity.get("training_unit_name")));
            boolean sameVendor = request.vendorRef() == null || blankToNull(request.vendorRef()) == null && activity.get("vendor_ref") == null || String.valueOf(blankToNull(request.vendorRef())).equals(String.valueOf(activity.get("vendor_ref")));
            if (!(sameDue && sameUnit && sameVendor)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_FIELD_LOCKED");
        }
        boolean external = "EXTERNAL".equals(activity.get("kind"));
        String unit = external && request.trainingUnitName() != null ? blankToNull(request.trainingUnitName()) : (String) activity.get("training_unit_name");
        if (external && unit == null) throw new IllegalArgumentException("TRAINING_UNIT_REQUIRED");
        String vendor = external && request.vendorRef() != null ? blankToNull(request.vendorRef()) : (String) activity.get("vendor_ref");
        if ((unit != null && unit.length() > 255) || (vendor != null && vendor.length() > 120)) throw new IllegalArgumentException("TRAINING_UNIT_REQUIRED");
        jdbc.update("update training_activities set due_date=?, remarks=?, training_unit_name=?, vendor_ref=?, version=version+1, updated_at=now() where id=?", request.dueDate(), request.remarks(), unit, vendor, id);
        store.auditActivity(actor, activity, "TRAINING_ACTIVITY_UPDATED", null, null, "Due date, remarks or training unit changed",
                com.eqms.util.AuditChanges.diff(activityValues(activity.get("due_date"), activity.get("remarks"), activity.get("training_unit_name"), activity.get("vendor_ref")),
                        activityValues(request.dueDate(), request.remarks(), unit, vendor)));
        return get(actor, id);
    }

    /** What the line of the training requirement the activity was opened from is about: the first session starts with it, linked to the Effective revision of the SOP. */
    private Map<String, Object> requirementTopic(UUID lineId) {
        return jdbc.queryForList("""
            select r.request_no, coalesce(l.topic_text, d.document_number || ' ' || d.document_name) as topic_text,
                   (select dr.id from document_revisions dr where dr.document_id = l.document_id and dr.status_code = 'EFFECTIVE' limit 1) as document_revision_id
              from training_requirement_lines l join training_requirements r on r.id = l.requirement_id left join documents d on d.id = l.document_id
             where l.id = ?
            """, lineId).stream().findFirst().map(TrainingRows::camel).orElse(null);
    }

    @Transactional
    public Map<String, Object> addSession(UserAccount actor, UUID id, SessionRequest request) {
        return shadow.around(actor, TYPE, id, "ADD_SESSION", true, () -> addSessionInner(actor, id, request));
    }

    private Map<String, Object> addSessionInner(UserAccount actor, UUID id, SessionRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        if (request != null) {
            requireSensibleDate(request.scheduledOn());
            TrainingRules.requirePastDateReason(request.scheduledOn(), request.pastDateReason(), LocalDate.now(TrainingNumberService.ZONE));
        }
        boolean externalActivity = "EXTERNAL".equals(activity.get("kind"));
        if (request == null || (!externalActivity && (request.method() == null || request.assessmentMethod() == null))) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        if (externalActivity && (request.method() != null || request.assessmentMethod() != null || request.trainerUserId() != null)) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        if (request.topics() == null || request.topics().isEmpty() || request.topics().stream().anyMatch(t -> t.topicText() == null || t.topicText().isBlank())) throw new IllegalArgumentException("TRAINING_TOPIC_REQUIRED");
        if (request.trainerUserId() != null) {
            UserAccount trainer = users.findById(request.trainerUserId()).orElseThrow(() -> new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND"));
            if (trainer.getStatus() != UserStatus.Active) throw new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND");
        }
        // SOP.0003 5.1.2 names a way of assessment for each training method; the screen offers it as the default and lets the organizer choose another one. Only a known value is accepted.
        if (!externalActivity && !java.util.Set.of("TEST", "CHECKLIST", "OBSERVATION", "SELF_READING_CONFIRMATION").contains(request.assessmentMethod())) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        // A self-reading is confirmed by the head of the department (APD.0108) and nothing else; every other method is assessed by the trainer. The screen already offers only this pairing (SOP.0003 5.1.2),
        // and the server refuses the rest: a self-reading with a test cannot be conducted (attendance and scores are refused for it), and a classroom confirmed as a reading never reaches its confirmation.
        if (!externalActivity && "SELF_READING".equals(request.method()) != "SELF_READING_CONFIRMATION".equals(request.assessmentMethod())) throw new IllegalArgumentException("TRAINING_METHOD_ASSESSMENT_MISMATCH");
        String[] place = location(request.locationType(), request.venue(), request.onlinePlatform(), request.meetingLink());
        String venue = place[1];
        String platform = place[2];
        String meeting = place[3];
        Integer next = jdbc.queryForObject("select coalesce(max(session_no),0)+1 from training_sessions where activity_id=?", Integer.class, id);
        UUID sessionId = UUID.randomUUID();
        jdbc.update("""
            insert into training_sessions(id, activity_id, session_no, method, assessment_method, trainer_user_id, external_trainer_name, scheduled_on, venue, location_type, online_platform, meeting_link, created_by)
            values (?,?,?,?,?,?,?,?,?,?,?,?,?)
            """, sessionId, id, next, request.method(), request.assessmentMethod(), request.trainerUserId(),
                request.externalTrainerName() == null || request.externalTrainerName().isBlank() ? null : request.externalTrainerName().trim(), request.scheduledOn(), venue, place[0], platform, meeting, actor.getId());
        for (TopicRequest topic : request.topics()) {
            Map<String, Object> doc = topic.documentRevisionId() == null ? Map.of() : jdbc.queryForList(
                    "select document_id, document_number, revision_number from document_revisions where id=?", topic.documentRevisionId()).stream().findFirst().orElse(Map.of());
            jdbc.update("insert into training_session_topics(id, session_id, topic_text, document_id, document_revision_id, document_number, revision_number) values (?,?,?,?,?,?,?)",
                    UUID.randomUUID(), sessionId, topic.topicText().trim(), doc.get("document_id"), topic.documentRevisionId(), doc.get("document_number"), doc.get("revision_number"));
        }
        // New content or a new session means the earlier confirmations of the list no longer cover it: they are asked again before the activity is notified.
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "SESSION_ADDED", Map.of("sessionNo", next), actor.getId());
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> sessionChanges = new ArrayList<>();
        sessionChanges.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Session", null, "Session " + next));
        if (request.method() != null) sessionChanges.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Training Method", null, TrainingStore.words(String.valueOf(request.method()))));
        if (request.scheduledOn() != null) sessionChanges.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Scheduled On", null, String.valueOf(request.scheduledOn())));
        if (request.scheduledOn() != null && request.scheduledOn().isBefore(LocalDate.now(TrainingNumberService.ZONE)))
            sessionChanges.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Reason for a Past Date", null, request.pastDateReason().trim()));
        store.auditActivity(actor, activity, "TRAINING_SESSION_ADDED", null, null, "Session " + next, sessionChanges);
        // A session added after the attendee list was confirmed needs its people: the list is opened again and confirmed again later (owner 2026-12-04, PLAN-TR-005 point 2).
        if (activity.get("list_prepared_by") != null) reopenList(actor, activity, "Session " + next + " added");
        // A copy of a session may take the people of the one it was copied from (owner decision 2026-11-24); the list is open at this point.
        if (request.copyPeopleFrom() != null) {
            Integer from = jdbc.queryForObject("select session_no from training_sessions where id = ? and activity_id = ?", Integer.class, request.copyPeopleFrom(), id);
            int copied = jdbc.update("""
                insert into training_participants(id, activity_id, session_id, person_user_id, external_name, external_org, employee_code, full_name, department, position, added_reason, created_by)
                select gen_random_uuid(), activity_id, ?, person_user_id, external_name, external_org, employee_code, full_name, department, position, ?, ?
                  from training_participants where session_id = ? and activity_id = ? and (person_user_id is null or person_user_id is distinct from ?)
                """, sessionId, "Same people as Session " + from, actor.getId(), request.copyPeopleFrom(), id, request.trainerUserId());
            if (copied > 0) store.auditActivity(actor, activity, "TRAINING_PARTICIPANTS_ADDED", null, null, copied + " added to Session " + next + " (the people of Session " + from + ")",
                    List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Participants Added", null, String.valueOf(copied))));
        }
        return get(actor, id);
    }

    /**
     * The confirmation of the attendee list no longer covers it (a session was added after it): the confirmation is superseded (it stays, marked with who and why), the list can be changed again,
     * and the person who prepares it confirms it again with a signature before the activity is submitted (SOP.0003 5.3.4: the list is ready and confirmed before the training).
     */
    private void reopenList(UserAccount actor, Map<String, Object> activity, String why) {
        UUID id = (UUID) activity.get("id");
        for (UUID given : jdbc.queryForList("select id from training_active_confirmations where activity_id = ? and kind = 'ATTENDEE_LIST_PREPARED'", UUID.class, id)) {
            jdbc.update("insert into training_confirmation_supersessions(confirmation_id, superseded_by, reason) values (?,?,?)", given, actor.getId(), why);
        }
        jdbc.update("update training_activities set list_prepared_by = null, version = version + 1, updated_at = now() where id = ?", id);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "LIST_REOPENED", Map.of("reason", why), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_LIST_REOPENED", null, null, "Attendee list to be confirmed again: " + why,
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Attendee List", "Confirmed", "To be confirmed again")));
    }

    public record RepeatSessionRequest(List<LocalDate> dates, String pastDateReason) {
        public RepeatSessionRequest(List<LocalDate> dates) { this(dates, null); }
    }

    /** At most this many sessions are made by one repeat. */
    static final int MAX_REPEAT_DATES = 20;

    /**
     * Repeat a session on other days (SOP.0003 5.1.4: one Training Number may hold one topic given in several sessions, on different days): one new session for each day, with the topics, method,
     * assessment, trainer, place, materials and test of the session repeated; the people are not copied (each day is usually another group). All the sessions are made or none (owner 2026-12-04).
     */
    @Transactional
    public Map<String, Object> repeatSession(UserAccount actor, UUID sessionId, RepeatSessionRequest request) {
        Map<String, Object> source = session(sessionId);
        UUID id = (UUID) source.get("activity_id");
        return shadow.around(actor, TYPE, id, "ADD_SESSION", true, () -> repeatSessionInner(actor, id, source, request));
    }

    private Map<String, Object> repeatSessionInner(UserAccount actor, UUID id, Map<String, Object> source, RepeatSessionRequest request) {
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        if ("CANCELLED".equals(source.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_CANCELLED");
        List<LocalDate> asked = request == null || request.dates() == null ? List.of() : request.dates();
        List<LocalDate> dates = asked.stream().filter(java.util.Objects::nonNull).distinct().sorted().toList();
        if (dates.isEmpty() || dates.size() > MAX_REPEAT_DATES || asked.size() != dates.size()) throw new IllegalArgumentException("TRAINING_REPEAT_DATES_INVALID");
        // a session saved before the place was required cannot be copied as it is: say so before anything is made (found on DEV 2026-12-04)
        try {
            location((String) source.get("location_type"), (String) source.get("venue"), (String) source.get("online_platform"), (String) source.get("meeting_link"));
        } catch (IllegalArgumentException incomplete) {
            throw new IllegalArgumentException("TRAINING_REPEAT_SOURCE_INCOMPLETE");
        }
        UUID sourceId = (UUID) source.get("id");
        List<TopicRequest> topics = jdbc.queryForList("select topic_text, document_revision_id from training_session_topics where session_id = ? order by topic_text", sourceId).stream()
                .map(t -> new TopicRequest((String) t.get("topic_text"), (UUID) t.get("document_revision_id"))).toList();
        List<String> made = new ArrayList<>();
        for (LocalDate day : dates) {
            addSessionInner(actor, id, new SessionRequest((String) source.get("method"), (String) source.get("assessment_method"), (UUID) source.get("trainer_user_id"),
                    (String) source.get("external_trainer_name"), day, (String) source.get("venue"), (String) source.get("location_type"), (String) source.get("online_platform"),
                    (String) source.get("meeting_link"), topics, null, request.pastDateReason()));
            UUID newSession = jdbc.queryForObject("select id from training_sessions where activity_id = ? order by session_no desc limit 1", UUID.class, id);
            jdbc.update("update training_sessions set training_unit = ? where id = ?", source.get("training_unit"), newSession);
            // the materials and the test of the session go with it (V847: content belongs to a session); a shared material already applies to every session
            jdbc.update("""
                insert into training_materials
                select (jsonb_populate_record(m, jsonb_build_object('id', gen_random_uuid(), 'session_id', ?::uuid, 'created_at', now()))).*
                  from training_materials m where m.session_id = ? and m.removed_at is null
                """, newSession.toString(), sourceId);
            jdbc.update("""
                insert into training_session_assessments(session_id, assessment_def_id, def_code, def_version, def_revision, name, kind, max_score, chosen_by)
                select ?, assessment_def_id, def_code, def_version, def_revision, name, kind, max_score, ? from training_session_assessments where session_id = ?
                """, newSession, actor.getId(), sourceId);
            made.add(String.valueOf(jdbc.queryForObject("select session_no from training_sessions where id = ?", Integer.class, newSession)));
        }
        store.auditActivity(actor, lockedUnderEngine(id), "TRAINING_SESSION_REPEATED", null, null, "Session " + source.get("session_no") + " repeated as Session " + String.join(", ", made),
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Repeated Session", null, "Session " + source.get("session_no")),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("Days", null, String.join(", ", dates.stream().map(d -> com.eqms.util.DateTimeFormatUtils.formatDate(d)).toList()))));
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> addParticipants(UserAccount actor, UUID id, ParticipantsRequest request) {
        return shadow.around(actor, TYPE, id, "ADD_PARTICIPANTS", true, () -> addParticipantsInner(actor, id, request));
    }

    private Map<String, Object> addParticipantsInner(UserAccount actor, UUID id, ParticipantsRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        // The list is prepared and communicated before the training (SOP.0003 5.3.4). Once it is confirmed it is not changed; a person who is not on it is trained in a make-up or a new training.
        if (activity.get("list_prepared_by") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LIST_LOCKED");
        if (request == null || request.sessionId() == null) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        Integer inActivity = jdbc.queryForObject("select count(*) from training_sessions where id=? and activity_id=? and status <> 'CANCELLED'", Integer.class, request.sessionId(), id);
        if (inActivity == null || inActivity == 0) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        // A person added by hand needs a reason (the list normally comes from the matrix); the reason stays on the row.
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        int added = 0;
        int already = 0;
        if (request.personUserIds() != null) {
            for (UUID personId : request.personUserIds()) {
                if (personId == null) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
                UserAccount person = users.findById(personId).orElseThrow(() -> new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE"));
                // SOP.0003 5.3.4: the list includes the people who are away (leave, maternity); an account suspended for it stays on the list as away, is not invited, and is offered the make-up once it is Active (D-SRM-6)
                boolean away = person.getStatus() == UserStatus.Suspended;
                if (person.getStatus() != UserStatus.Active && !away) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
                Integer exists = jdbc.queryForObject("select count(*) from training_participants where session_id=? and person_user_id=?", Integer.class, request.sessionId(), personId);
                if (exists != null && exists > 0) { already++; continue; }
                // The trainer is written in the content of the training (APD.0117), not in the list of the people who take part.
                Integer isTrainer = jdbc.queryForObject("select count(*) from training_sessions where id=? and trainer_user_id=?", Integer.class, request.sessionId(), personId);
                if (isTrainer != null && isTrainer > 0) throw new IllegalArgumentException("TRAINING_PARTICIPANT_IS_TRAINER");
                jdbc.update("""
                    insert into training_participants(id, activity_id, session_id, person_user_id, employee_code, full_name, department, position, added_reason, created_by, planned_absence)
                    values (?,?,?,?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), id, request.sessionId(), personId, person.getEmployeeCode(), person.getFullName(), person.getDepartment(), person.getPosition(),
                        request.reason().trim(), actor.getId(), away ? "Account suspended (long leave or away)" : null);
                added++;
            }
        }
        if (request.externalName() != null && !request.externalName().isBlank()) {
            jdbc.update("insert into training_participants(id, activity_id, session_id, external_name, external_org, full_name, added_reason, created_by) values (?,?,?,?,?,?,?,?)",
                    UUID.randomUUID(), id, request.sessionId(), request.externalName().trim(), request.externalOrg(), request.externalName().trim(), request.reason().trim(), actor.getId());
            added++;
        }
        if (request.externals() != null) {
            for (ExternalPerson outsider : request.externals()) {
                if (outsider == null || outsider.name() == null || outsider.name().isBlank()) continue;
                jdbc.update("insert into training_participants(id, activity_id, session_id, external_name, external_org, full_name, added_reason, created_by) values (?,?,?,?,?,?,?,?)",
                        UUID.randomUUID(), id, request.sessionId(), outsider.name().trim(), outsider.org() == null || outsider.org().isBlank() ? null : outsider.org().trim(), outsider.name().trim(), request.reason().trim(), actor.getId());
                added++;
            }
        }
        if (added == 0) throw new IllegalArgumentException(already > 0 ? "TRAINING_PARTICIPANT_DUPLICATE" : "TRAINING_PARTICIPANT_REQUIRED");
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "PARTICIPANTS_ADDED", Map.of("count", added, "reason", request.reason().trim()), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_PARTICIPANTS_ADDED", null, null, added + " added: " + request.reason().trim(),
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Participants Added", null, String.valueOf(added)),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("Reason for Adding", null, request.reason().trim())));
        return get(actor, id);
    }

    /** The person who prepared the list confirms it before the activity is notified (APD.0117 section 4). */
    @Transactional
    public Map<String, Object> confirmList(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "CONFIRM_LIST", true, () -> confirmListInner(actor, id, request));
    }

    /**
     * The people the training matrix asks to learn a topic of the activity who are not on the list of that topic (SOP.0003 5.3.4). Left out are only the people who need not learn it now:
     * up to date, and, when a revision of a document is taught, trained on that revision or a later one. A periodic training is for everybody the matrix names. Nobody is added or
     * blocked: the person who confirms the list says why they are left out (owner 2026-12-15). A supplementary training is made for chosen people, so it has no such list.
     */
    /** Also the people whose account is Suspended (away): SOP.0003 5.3.4 puts everyone in scope on the list; they are labelled in the answer (TRAINING-OPEN-QUESTIONS-2026-12-16, Q1). */
    List<Map<String, Object>> missingFromList(UUID activityId) {
        Map<String, Object> activity = store.activity(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (activity.get("parent_activity_id") != null || "RETRAINING".equals(activity.get("kind"))) return List.of();
        boolean periodic = "PERIODIC".equals(activity.get("kind"));
        // a training organized by Quality Assurance is for the whole plant; a department looks for its own people only (owner 2026-12-15)
        Object organizing = activity.get("organizer_department_id");
        UUID qa = settings.qaDepartmentId();
        UUID hr = settings.hrDepartmentId();
        // the company units (HR: rules and safety, QA: GMP) teach everybody, whoever organizes the session; a session of unit HR or QA is plant-wide, the others of the activity are not (owner 2026-12-15)
        boolean wholePlant = (qa != null ? qa.equals(organizing)
                : Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from departments where id = ? and code = 'QA')", Boolean.class, organizing)))
                || (hr != null && hr.equals(organizing));
        return TrainingRows.camel(jdbc.queryForList("""
            select x.person_id, x.full_name, x.employee_code, x.department, x.account_status, string_agg(x.topic_text, '; ' order by x.topic_text) as topic_text
              from (select distinct u.id as person_id, u.full_name, u.employee_code, u.department, u.status as account_status, tp.topic_text
                      from training_sessions s
                      join training_session_topics tp on tp.session_id = s.id
                      join training_effective_requirements r on true
                      join lateral (
                        select pp.person_user_id as person_id
                          from training_matrix_cells c join training_person_positions pp on pp.position_id = c.position_id and pp.valid_to is null
                         where c.row_id = r.id
                        union
                        select u2.id from departments dp join app_users u2 on lower(trim(u2.department)) = lower(trim(dp.name))
                         where dp.id = r.department_id and r.all_employees
                        union
                        select hp.person_user_id from training_person_positions hp join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id is not null join app_users u4 on u4.id = hp.person_user_id
                         where hp.valid_to is null and hr.department_id = r.department_id and r.all_employees and (r.row_group <> 'DEPARTMENT_GENERAL' or nullif(trim(u4.department), '') is not null)) rp on true
                      join app_users u on u.id = rp.person_id and u.status in ('Active', 'Suspended')
                      left join documents md on md.id = r.document_id
                      cross join lateral training_requirement_state(u.id, md.document_number, r.topic_text, r.annual_required) st
                     where s.activity_id = ? and s.status <> 'CANCELLED'
                       and (cast(? as boolean) or s.training_unit in ('HR', 'QA') or lower(trim(u.department)) = (select lower(trim(od.name)) from departments od where od.id = ?)
                            or exists (select 1 from training_person_positions op join training_job_roles o2 on o2.id = op.position_id and o2.holder_user_id is not null
                                        where op.person_user_id = u.id and op.valid_to is null and o2.department_id = ?))
                       and (cast(? as boolean) or st.status <> 'OK' or (tp.document_number is not null and tp.revision_number is not null and not exists (
                              select 1 from training_records rec left join training_record_voids vv on vv.record_id = rec.id
                               where rec.person_user_id = u.id and vv.id is null and rec.result <> 'TRAINER' and rec.document_number = tp.document_number
                                 and (rec.document_revision = tp.revision_number or training_revision_key(rec.document_revision) >= training_revision_key(tp.revision_number)))))
                       and ((r.document_id is not null and r.document_id = tp.document_id) or (r.topic_text is not null and training_topic_key(r.topic_text) = training_topic_key(tp.topic_text)))
                       -- on the list, or the trainer, of any session that teaches the same topic
                       and not exists (select 1 from training_sessions o join training_session_topics ot on ot.session_id = o.id
                                        left join training_participants p on p.session_id = o.id and p.person_user_id = u.id
                                        where o.activity_id = ? and o.status <> 'CANCELLED' and training_topic_key(ot.topic_text) = training_topic_key(tp.topic_text)
                                          and (p.id is not null or o.trainer_user_id = u.id))) x
             group by x.person_id, x.full_name, x.employee_code, x.department, x.account_status
             order by x.full_name
            """, activityId, wholePlant, organizing, organizing, periodic, activityId));
    }

    /** Refuses to confirm a list that leaves such people out without saying why; returns them for the Audit Trail. */
    List<Map<String, Object>> requireReasonForMissing(UUID activityId, String reason) {
        List<Map<String, Object>> missing = missingFromList(activityId);
        if (!missing.isEmpty() && (reason == null || reason.isBlank())) throw new IllegalArgumentException("TRAINING_LIST_MISSING_REASON_REQUIRED");
        return missing;
    }

    private Map<String, Object> confirmListInner(UserAccount actor, UUID id, CommandRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        Integer people = jdbc.queryForObject("select count(*) from training_participants where activity_id=?", Integer.class, id);
        if (people == null || people == 0) throw new IllegalArgumentException("TRAINING_PARTICIPANT_REQUIRED");
        List<Map<String, Object>> missing = requireReasonForMissing(id, request.reason());
        UUID signature = sign(actor, activity, "TRAINING_LIST_VERIFIED", request);
        jdbc.update("update training_activities set list_prepared_by=?, version=version+1, updated_at=now() where id=?", actor.getId(), id);
        confirmation(id, null, "ATTENDEE_LIST_PREPARED", actor, signature, null, null);
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes = new ArrayList<>();
        changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Attendee List", null, "Confirmed"));
        if (!missing.isEmpty()) {
            String names = missing.stream().map(row -> String.valueOf(row.get("fullName"))).collect(java.util.stream.Collectors.joining(", "));
            changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Required People Not Listed", null, names));
            changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Reason", null, request.reason().trim()));
        }
        store.auditActivity(actor, activity, "TRAINING_LIST_CONFIRMED", null, null, "Attendee list confirmed", changes);
        return get(actor, id);
    }

    // ------------------------------------------------------------------------------------------------------------------------------ approvers and content

    @Transactional(readOnly = true)
    public Map<String, Object> eligibleApprovers(UserAccount actor, UUID id, String step, String search, int page, int limit) {
        requireApprovalStep(step);
        Map<String, Object> activity = visibleByPermission(actor, store.activity(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED)));
        return headApprovers(actor, activity, search, page, limit);
    }

    /** The Quality Manager of SOP.0003 5.3.5 is the person who holds the permission that marks the role (DEC-TRAINING-2026-11-23-12). */
    private boolean isQualityManager(UserAccount person) {
        return person != null && access.codes(person).contains("training.quality_manager");
    }

    /**
     * SOP.0003 5.3.5 ("Trưởng đơn vị liên quan và Trưởng phòng QA xem xét và phê duyệt") and its flow chart (QM): the content is approved by the head of the unit concerned and the head of QA or the
     * Quality Manager. The organizer may choose anybody who is eligible; this tells whether the choice is what the SOP expects (false: a notice is shown and kept in the Audit Trail; nothing is blocked).
     * When the head of the unit is the head of QA or the Quality Manager (QA organizes the training), that person holds both roles: the pair is as the SOP expects when that person is one of the two
     * and the other is any eligible person; two different people still approve (owner 2026-12-04, option A).
     */
    private boolean approversAsSopExpects(Map<String, Object> activity, UUID first, UUID second) {
        UUID unitHead = headOf((UUID) activity.get("organizer_department_id"));
        if (unitHead == null || first == null || second == null) return false;
        if (!unitHead.equals(first) && !unitHead.equals(second)) return false;
        UUID qaHead = headOf(settings.qaDepartmentId());
        UUID other = unitHead.equals(first) ? second : first;
        return qaSide(unitHead, qaHead) || qaSide(other, qaHead);
    }

    /** The head of QA (head of the department chosen for QA in Training Properties) or a holder of the Quality Manager permission. */
    private boolean qaSide(UUID personId, UUID qaHead) {
        return personId.equals(qaHead) || isQualityManager(users.findById(personId).orElse(null));
    }

    private UUID headOf(UUID departmentId) {
        if (departmentId == null) return null;
        List<UUID> rows = jdbc.queryForList("select department_head_id from departments where id = ? and department_head_id is not null", UUID.class, departmentId);
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /**
     * The people the organizer may choose to approve the content (owner decision 2026-11-23): only heads of a department who are Active, hold the permission to approve training content,
     * have the scope of the department of the activity and are not kept apart from it. Each carries a role: head of the unit concerned, head of QA, or head of another department.
     */
    private Map<String, Object> headApprovers(UserAccount actor, Map<String, Object> activity, String search, int page, int limit) {
        UUID department = (UUID) activity.get("organizer_department_id");
        access.requireScope(actor, department);
        access.require(actor, "training.approval.designate", "training.activity.organize");
        String needle = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        UUID unitHead = headOf(department);
        Set<UUID> apart = keptApart(activity, "CONTENT_APPROVE");
        List<Map<String, Object>> all = new ArrayList<>();
        for (UserAccount candidate : approvals.eligibleUsers("CONTENT_APPROVE", department, apart)) {
            UUID personId = candidate.getId();
            if (!needle.isEmpty() && !(com.eqms.util.SearchText.containsFolded(candidate.getFullName(), needle) || com.eqms.util.SearchText.containsFolded(candidate.getUsername(), needle))) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", candidate.getId());
            row.put("fullName", candidate.getFullName());
            row.put("employeeCode", candidate.getEmployeeCode());
            row.put("department", candidate.getDepartment());
            row.put("position", candidate.getPosition());
            row.put("role", personId.equals(unitHead) ? "UNIT_HEAD" : isQualityManager(candidate) ? "QUALITY_MANAGER" : null);
            all.add(row);
        }
        all.sort((a, b) -> String.valueOf(a.get("fullName")).compareToIgnoreCase(String.valueOf(b.get("fullName"))));
        int safeLimit = Math.min(Math.max(limit, 1), 100);
        int safePage = Math.max(page, 1);
        int from = Math.min((safePage - 1) * safeLimit, all.size());
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", all.subList(from, Math.min(from + safeLimit, all.size())));
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", all.size(), "totalPages", Math.max(1, (all.size() + safeLimit - 1) / safeLimit)));
        return result;
    }

    /** What the organizer saved: the first and the second approver. Null before they are chosen. */
    private Map<String, Object> approverPlan(UUID id) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select p.first_user_id, p.second_user_id, p.saved_at, f.full_name as first_name, s.full_name as second_name
              from training_activity_approvers p join app_users f on f.id = p.first_user_id join app_users s on s.id = p.second_user_id where p.activity_id = ?
            """, id);
        if (rows.isEmpty()) return null;
        Map<String, Object> plan = new LinkedHashMap<>(TrainingRows.camel(rows).getFirst());
        Map<String, Object> activity = store.activity(id).orElse(null);
        plan.put("asSopExpects", activity != null && approversAsSopExpects(activity, (UUID) plan.get("firstUserId"), (UUID) plan.get("secondUserId")));
        return plan;
    }

    /**
     * SOP.0003 5.3.5: the content is approved by the head of the unit concerned and by the head of QA. Both must be heads of a department, eligible for the approval (permission, scope, not kept apart),
     * and different people. When QA itself organizes the training the head of QA is one of the two and the other is any other head who is eligible.
     */
    private void validateApprovers(Map<String, Object> activity, UUID first, UUID second) {
        if (first == null || second == null || first.equals(second)) throw new IllegalArgumentException("TRAINING_APPROVERS_MUST_DIFFER");
        UUID department = (UUID) activity.get("organizer_department_id");
        Set<UUID> apart = keptApart(activity, "CONTENT_APPROVE");
        for (UUID personId : List.of(first, second)) {
            UserAccount person = users.findById(personId).orElseThrow(() -> new IllegalArgumentException(TrainingApprovalService.NOT_ELIGIBLE));
            if (!approvals.eligible(person, approvals.step("CONTENT_APPROVE"), department, apart)) throw new IllegalArgumentException(TrainingApprovalService.NOT_ELIGIBLE);
        }
    }

    public record ApproversRequest(UUID firstUserId, UUID secondUserId) {}

    /** Save: the organizer stores the two approvers and who approves first; leaving the screen and coming back keeps them. Nobody is told yet. */
    @Transactional
    public Map<String, Object> saveApprovers(UserAccount actor, UUID id, ApproversRequest request) {
        return shadow.around(actor, TYPE, id, "DESIGNATE", false, () -> saveApproversInner(actor, id, request));
    }

    private Map<String, Object> saveApproversInner(UserAccount actor, UUID id, ApproversRequest request) {
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        if (isExternal(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (request == null) throw new IllegalArgumentException("TRAINING_APPROVERS_MUST_DIFFER");
        validateApprovers(activity, request.firstUserId(), request.secondUserId());
        Map<String, Object> before = approverPlan(id);
        jdbc.update("""
            insert into training_activity_approvers(activity_id, first_user_id, second_user_id, saved_by, saved_at) values (?,?,?,?, now())
            on conflict (activity_id) do update set first_user_id = excluded.first_user_id, second_user_id = excluded.second_user_id, saved_by = excluded.saved_by, saved_at = now()
            """, id, request.firstUserId(), request.secondUserId(), actor.getId());
        Map<String, Object> after = approverPlan(id);
        boolean asSop = approversAsSopExpects(activity, request.firstUserId(), request.secondUserId());
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> savedChanges = new ArrayList<>(List.of(
                new com.eqms.dto.audittrail.AuditTrailChangeResponse("First Approver", before == null ? null : String.valueOf(before.get("firstName")), String.valueOf(after.get("firstName"))),
                new com.eqms.dto.audittrail.AuditTrailChangeResponse("Second Approver", before == null ? null : String.valueOf(before.get("secondName")), String.valueOf(after.get("secondName")))));
        // the notice of the owner decision: the choice is free, but the SOP expects the head of the unit and the Quality Manager
        if (!asSop) savedChanges.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("SOP.0003 5.3.5", null, "Not the head of the unit concerned and the head of QA or the Quality Manager"));
        store.auditActivity(actor, activity, "TRAINING_APPROVERS_SAVED", null, null, "Approvers saved" + (asSop ? "" : " (not the head of the unit concerned and the head of QA or the Quality Manager)"), savedChanges);
        return get(actor, id);
    }

    /** Submit for Approval (electronic signature): the activity becomes Pending Approval and the first approver is told. */
    @Transactional
    public Map<String, Object> submitForApproval(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "SUBMIT_FOR_APPROVAL", true, () -> submitForApprovalInner(actor, id, request));
    }

    private Map<String, Object> submitForApprovalInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "PLANNED");
        if (isExternal(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        // the same list the screen shows: the first thing missing is refused with its code
        List<String> missing = submitBlockers(activity);
        if (!missing.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, missing.getFirst());
        Map<String, Object> plan = approverPlan(id);
        UUID first = (UUID) plan.get("firstUserId");
        UUID second = (UUID) plan.get("secondUserId");
        validateApprovers(activity, first, second);
        sign(actor, activity, "TRAINING_CONTENT_SUBMITTED", request);
        transition(actor, activity, "PENDING_APPROVAL", "TRAINING_CONTENT_SUBMITTED", "Submitted for approval to " + plan.get("firstName") + " and then " + plan.get("secondName"));
        approvals.assign(actor, TrainingApprovalService.activity(activity), "CONTENT_APPROVE_FIRST", first, keptApart(activity, "CONTENT_APPROVE_FIRST"));
        return get(actor, id);
    }

    /** Reject (reason and electronic signature) by the approver whose turn it is: the activity returns to Planned with the same two approvers; whoever created it is told. */
    @Transactional
    public Map<String, Object> rejectContent(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "CONTENT_REJECT", true, () -> rejectContentInner(actor, id, request));
    }

    private Map<String, Object> rejectContentInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "PENDING_APPROVAL");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        String step = confirmed(id, "CONTENT_APPROVED_FIRST") ? "CONTENT_APPROVE" : "CONTENT_APPROVE_FIRST";
        UUID assignment = approvals.requireCanSign(actor, TrainingApprovalService.activity(activity), step, keptApart(activity, step));
        if (assignment == null) throw new SecurityException(TrainingAccess.DENIED);
        UUID signature = sign(actor, activity, "TRAINING_CONTENT_REJECTED", request);
        jdbc.update("update training_approval_assignments set status='CANCELLED', completed_at=now(), signature_id=?, reason=? where id=?", signature, request.reason().trim(), assignment);
        // an approval already given no longer counts: the course starts again from the first approver
        for (UUID given : jdbc.queryForList("select id from training_active_confirmations where activity_id=? and kind in ('CONTENT_APPROVED_FIRST','CONTENT_APPROVED')", UUID.class, id)) {
            jdbc.update("insert into training_confirmation_supersessions(confirmation_id, superseded_by, reason, signature_id) values (?,?,?,?)", given, actor.getId(), request.reason().trim(), signature);
        }
        transition(actor, activity, "PLANNED", "TRAINING_CONTENT_REJECTED", "Content rejected by " + actor.getFullName() + ". Reason: " + request.reason().trim());
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "CONTENT_REJECTED", Map.of("reason", request.reason().trim()), actor.getId());
        tell("TRAINING_CONTENT_REJECTED", actor, organizersOf(activity), "Training: the content was rejected",
                actor.getFullName() + " rejected the training content and test of " + label(activity) + ". Reason: " + request.reason().trim() + ". Correct it, save and submit it again.", "Đào tạo: nội dung bị từ chối", actor.getFullName() + " đã từ chối nội dung và bài kiểm tra đào tạo của " + label(activity) + ". Lý do: " + request.reason().trim() + ". Đề nghị sửa, lưu và gửi lại.", id);
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> designate(UserAccount actor, UUID id, String step, UUID assignee) {
        return shadow.around(actor, TYPE, id, "DESIGNATE", false, () -> designateInner(actor, id, step, assignee));
    }

    /** The content of an activity is approved by one person (owner decision 2026-11-23): the review step is retired, so no one is designated for it any more. */
    private static void requireApprovalStep(String step) {
        if (!"CONTENT_APPROVE".equals(step) && !"CONTENT_APPROVE_FIRST".equals(step)) throw new IllegalArgumentException("TRAINING_STEP_UNKNOWN");
    }

    private Map<String, Object> designateInner(UserAccount actor, UUID id, String step, UUID assignee) {
        requireApprovalStep(step);
        // the two approvers are chosen together and saved (saveApprovers); the person of each step is then assigned when the activity is submitted and after the first approval
        if (true) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_APPROVERS_SAVED_AS_A_PAIR");
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> activity = lockedUnderEngine(id);
        approvals.designate(actor, TrainingApprovalService.activity(activity), step, assignee, keptApart(activity, step));
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> reassign(UserAccount actor, UUID id, UUID assignmentId, UUID assignee, String reason) {
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        String step = jdbc.queryForObject("select step_code from training_approval_assignments where id=? and object_id=?", String.class, assignmentId, id);
        approvals.reassign(actor, TrainingApprovalService.activity(activity), assignmentId, assignee, reason, keptApart(activity, step));
        return get(actor, id);
    }

    /** Approval of the content and the test (SOP 5.3.5): by the one person designated for it, who signs what exists. The review step was retired on 2026-11-23. */
    @Transactional
    public Map<String, Object> confirmContent(UserAccount actor, UUID id, String step, CommandRequest request) {
        requireApprovalStep(step);
        return shadow.around(actor, TYPE, id, step, true, () -> confirmContentInner(actor, id, step, request));
    }

    private Map<String, Object> confirmContentInner(UserAccount actor, UUID id, String step, CommandRequest request) {
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "PENDING_APPROVAL");
        boolean first = "CONTENT_APPROVE_FIRST".equals(step);
        if (confirmed(id, "CONTENT_APPROVED")) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (first && confirmed(id, "CONTENT_APPROVED_FIRST")) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        // the second approver signs only after the first one
        if (!first && !confirmed(id, "CONTENT_APPROVED_FIRST")) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FIRST_APPROVAL_REQUIRED");
        // The person who approves the content signs what exists: the materials and the assessment form the rules ask for must be there first (PLAN-TR-002).
        requireContent(activity);
        UUID assignment = approvals.requireCanSign(actor, TrainingApprovalService.activity(activity), step, keptApart(activity, step));
        UUID signature = sign(actor, activity, approvals.step(step).meaning(), request);
        approvals.complete(assignment, signature);
        confirmation(id, null, first ? "CONTENT_APPROVED_FIRST" : "CONTENT_APPROVED", actor, signature, assignment, null);
        store.auditActivity(actor, activity, "TRAINING_" + step, null, null, first ? "Content approved (first approver)" : "Content approved (second approver)",
                java.util.List.of(com.eqms.util.AuditChanges.of(first ? "First Approval" : "Second Approval", null, "Approved")));
        if (first) {
            // only now is the second approver told
            Map<String, Object> plan = approverPlan(id);
            if (plan == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_APPROVERS_NOT_SAVED");
            approvals.assign(actor, TrainingApprovalService.activity(activity), "CONTENT_APPROVE", (UUID) plan.get("secondUserId"), keptApart(activity, "CONTENT_APPROVE"));
        } else {
            tell("TRAINING_CONTENT_APPROVED", actor, organizersOf(activity), "Training: the content was approved",
                    actor.getFullName() + " gave the second approval of the training content and test of " + label(activity) + ". The participants can now be notified.", "Đào tạo: nội dung đã được phê duyệt", actor.getFullName() + " đã phê duyệt lần hai nội dung và bài kiểm tra đào tạo của " + label(activity) + ". Có thể gửi thông báo cho người tham dự.", id);
        }
        return get(actor, id);
    }

    // ------------------------------------------------------------------------------------------------------------------------------ the course of the activity

    /** Training Materials and the Assessment form the activity needs, from the facts of the activity (see {@link TrainingContentRules}). */
    private TrainingContentRules.Result contentRules(Map<String, Object> activity) {
        List<SessionContent> sessions = sessionContent(activity);
        if (sessions.isEmpty()) return contentRulesOfActivity(activity);
        // The activity is complete when every session is: each one has the material and the test or checklist it needs, its own or one shared by all sessions (owner decision 2026-11-24)
        List<TrainingContentRules.Result> all = sessions.stream().map(SessionContent::result).toList();
        boolean materialsRequired = all.stream().anyMatch(TrainingContentRules.Result::materialsRequired);
        boolean materialsSatisfied = all.stream().allMatch(r -> !r.materialsRequired() || r.materialsSatisfied());
        boolean testRequired = all.stream().anyMatch(TrainingContentRules.Result::testRequired);
        boolean checklistRequired = all.stream().anyMatch(TrainingContentRules.Result::checklistRequired);
        boolean formSatisfied = all.stream().allMatch(r -> !(r.testRequired() || r.checklistRequired()) || r.assessmentFormSatisfied());
        String source = all.stream().anyMatch(r -> "DOCUMENT".equals(r.materialsSource())) ? "DOCUMENT" : all.stream().allMatch(r -> "FILES".equals(r.materialsSource())) ? "FILES" : materialsSatisfied ? "FILES" : "NONE";
        List<String> missing = new ArrayList<>();
        for (TrainingContentRules.Result r : all) for (String code : r.missing()) if (!missing.contains(code)) missing.add(code);
        return new TrainingContentRules.Result(materialsRequired, materialsSatisfied, source, testRequired, checklistRequired, formSatisfied, all.stream().anyMatch(TrainingContentRules.Result::onlineTest),
                all.stream().anyMatch(TrainingContentRules.Result::inherited), List.copyOf(missing));
    }

    /** What one session has of the content the rules ask for. */
    private record SessionContent(UUID sessionId, int sessionNo, TrainingContentRules.Result result, int materials, int forms) {}

    /** The rules applied to each session that is not cancelled: its own materials and forms count, and so do the ones shared by every session. */
    private List<SessionContent> sessionContent(Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        List<SessionContent> out = new ArrayList<>();
        Integer questions = jdbc.queryForObject("select count(*) from training_exam_questions where activity_id = ?", Integer.class, id);
        for (Map<String, Object> s : jdbc.queryForList("select id, session_no, assessment_method from training_sessions where activity_id = ? and status <> 'CANCELLED' order by session_no", id)) {
            UUID sessionId = (UUID) s.get("id");
            Integer documentTopics = jdbc.queryForObject("select count(*) from training_session_topics where session_id = ? and (document_id is not null or document_revision_id is not null)", Integer.class, sessionId);
            boolean documentLinked = activity.get("document_id") != null || (documentTopics != null && documentTopics > 0);
            Integer content = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'CONTENT' and removed_at is null and (session_id is null or session_id = ?)", Integer.class, id, sessionId);
            Integer forms = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'EXAM' and removed_at is null and (session_id is null or session_id = ?)", Integer.class, id, sessionId);
            List<String> assessments = s.get("assessment_method") == null ? List.of() : List.of(String.valueOf(s.get("assessment_method")));
            TrainingContentRules.Result r = TrainingContentRules.evaluate(new TrainingContentRules.Facts((String) activity.get("kind"), (String) activity.get("kind_reason"), activity.get("parent_activity_id") != null,
                    documentLinked, content == null ? 0 : content, forms == null ? 0 : forms, questions == null ? 0 : questions, assessments,
                    Boolean.TRUE.equals(activity.get("materials_exempt")), Boolean.TRUE.equals(activity.get("assessment_exempt"))));
            out.add(new SessionContent(sessionId, ((Number) s.get("session_no")).intValue(), r, content == null ? 0 : content, forms == null ? 0 : forms));
        }
        return out;
    }

    /** The rules for an activity that has no session yet: the facts of the whole activity, as they were. */
    private TrainingContentRules.Result contentRulesOfActivity(Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        Integer documentTopics = jdbc.queryForObject("""
            select count(*) from training_session_topics t join training_sessions s on s.id = t.session_id
             where s.activity_id = ? and s.status <> 'CANCELLED' and (t.document_id is not null or t.document_revision_id is not null)
            """, Integer.class, id);
        boolean documentLinked = activity.get("document_id") != null || (documentTopics != null && documentTopics > 0);
        Integer content = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'CONTENT' and removed_at is null", Integer.class, id);
        Integer forms = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'EXAM' and removed_at is null", Integer.class, id);
        Integer questions = jdbc.queryForObject("select count(*) from training_exam_questions where activity_id = ?", Integer.class, id);
        List<String> assessments = jdbc.queryForList("select assessment_method from training_sessions where activity_id = ? and status <> 'CANCELLED' and assessment_method is not null", String.class, id);
        return TrainingContentRules.evaluate(new TrainingContentRules.Facts((String) activity.get("kind"), (String) activity.get("kind_reason"), activity.get("parent_activity_id") != null,
                documentLinked, content == null ? 0 : content, forms == null ? 0 : forms, questions == null ? 0 : questions, assessments,
                Boolean.TRUE.equals(activity.get("materials_exempt")), Boolean.TRUE.equals(activity.get("assessment_exempt"))));
    }

    /** The parts of a checklist of the library with their number of lines, in the order of the paper; empty when it is not split. An effective assessment never changes. */
    private List<Map<String, Object>> parts(UUID defId) {
        return jdbc.queryForList("""
            select section_title as title, count(*) as lines from training_assessment_def_items
             where def_id = ? and section_title is not null group by section_title order by min(item_no)
            """, defId);
    }

    /** The part a person was marked on: required when the checklist of the session is split, and the score is out of the lines of that part. Null otherwise. */
    String requirePart(Map<String, Object> session, Map<String, Object> activity, String part, BigDecimal obtained, BigDecimal max) {
        if (!"CHECKLIST".equals(session.get("assessment_method"))) return null;
        Map<String, Object> chosen = sessionAssessment((UUID) session.get("id"), activity);
        if (chosen == null || !"CHECKLIST".equals(chosen.get("kind"))) return null;
        List<Map<String, Object>> parts = parts((UUID) chosen.get("assessmentDefId"));
        if (parts.isEmpty()) return null;
        Map<String, Object> found = parts.stream().filter(p -> p.get("title").equals(part)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("TRAINING_ASSESSMENT_PART_REQUIRED"));
        if (max.compareTo(new BigDecimal(String.valueOf(found.get("lines")))) != 0 || obtained.stripTrailingZeros().scale() > 0) throw new IllegalArgumentException("TRAINING_SCORE_INVALID");
        return part;
    }

    /** The assessment a session chose from the library; one that was chosen for all sessions (the older way) is shown for the session too, marked shared. Null when there is none. */
    private Map<String, Object> sessionAssessment(UUID sessionId, Map<String, Object> activity) {
        List<Map<String, Object>> rows = jdbc.queryForList("""
            select a.assessment_def_id, a.def_code, a.def_version, a.def_revision, a.name, a.kind, a.max_score, a.chosen_at, u.full_name as chosen_by_name,
                   (select count(*) from training_assessment_def_items i where i.def_id = a.assessment_def_id) as item_count
              from training_session_assessments a left join app_users u on u.id = a.chosen_by where a.session_id = ?
            """, sessionId);
        if (!rows.isEmpty()) {
            Map<String, Object> out = new LinkedHashMap<>(TrainingRows.camel(rows).getFirst());
            out.put("shared", false);
            out.put("parts", parts((UUID) rows.getFirst().get("assessment_def_id")));
            return out;
        }
        if (activity.get("assessment_def_id") == null) return null;
        Integer shared = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'EXAM' and removed_at is null and session_id is null", Integer.class, activity.get("id"));
        if (shared == null || shared == 0) return null;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("assessmentDefId", activity.get("assessment_def_id"));
        out.put("parts", parts((UUID) activity.get("assessment_def_id")));
        out.put("defCode", activity.get("assessment_def_code"));
        out.put("defVersion", activity.get("assessment_def_version"));
        out.put("defRevision", activity.get("assessment_def_revision"));
        out.put("name", activity.get("assessment_name"));
        out.put("kind", activity.get("assessment_kind"));
        out.put("maxScore", activity.get("assessment_max_score"));
        out.put("shared", true);
        return out;
    }

    private void requireContent(Map<String, Object> activity) {
        List<String> missing = contentRules(activity).missing();
        if (!missing.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, missing.getFirst());
    }

    /**
     * The organizer exempts the activity from its Training Materials or from its Assessment form (for example a short briefing with no test), or takes the exemption back. An exemption
     * needs a reason, which stays on the record and in the Audit Trail; it can be set only until the content is reviewed, because the reviewer signs the content as it is.
     */
    @Transactional
    public Map<String, Object> setContentExemptions(UserAccount actor, UUID id, ExemptionRequest request) {
        return shadow.around(actor, TYPE, id, "SET_CONTENT_EXEMPTIONS", false, () -> setContentExemptionsInner(actor, id, request));
    }

    private Map<String, Object> setContentExemptionsInner(UserAccount actor, UUID id, ExemptionRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireStatus(activity, "PLANNED");
        if (contentLocked(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_ALREADY_REVIEWED");
        if (request == null || (request.materialsExempt() == null && request.assessmentExempt() == null)) throw new IllegalArgumentException("TRAINING_ACTIVITY_INVALID_TRANSITION");
        boolean wasMaterials = Boolean.TRUE.equals(activity.get("materials_exempt"));
        boolean wasAssessment = Boolean.TRUE.equals(activity.get("assessment_exempt"));
        boolean materials = request.materialsExempt() == null ? wasMaterials : request.materialsExempt();
        boolean assessment = request.assessmentExempt() == null ? wasAssessment : request.assessmentExempt();
        String reason = blankToNull(request.reason());
        boolean newlyExempt = (materials && !wasMaterials) || (assessment && !wasAssessment);
        if (newlyExempt && reason == null) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (materials == wasMaterials && assessment == wasAssessment) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        jdbc.update("""
            update training_activities set materials_exempt = ?, materials_exempt_reason = case when ? then coalesce(?, materials_exempt_reason) else null end,
                   assessment_exempt = ?, assessment_exempt_reason = case when ? then coalesce(?, assessment_exempt_reason) else null end, version = version + 1, updated_at = now() where id = ?
            """, materials, materials, materials && !wasMaterials ? reason : null, assessment, assessment, assessment && !wasAssessment ? reason : null, id);
        List<String> changes = new ArrayList<>();
        if (materials != wasMaterials) changes.add("Training Materials " + (materials ? "not required" : "required again"));
        if (assessment != wasAssessment) changes.add("Assessment form " + (assessment ? "not required" : "required again"));
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> exemptionChanges = new ArrayList<>();
        if (materials != wasMaterials) exemptionChanges.add(TrainingStore.change("Training Materials Required", wasMaterials ? "No" : "Yes", materials ? "No" : "Yes"));
        if (assessment != wasAssessment) exemptionChanges.add(TrainingStore.change("Assessment Form Required", wasAssessment ? "No" : "Yes", assessment ? "No" : "Yes"));
        if (reason != null) exemptionChanges.add(TrainingStore.change("Reason", null, reason));
        store.auditActivity(actor, activity, "TRAINING_CONTENT_EXEMPTION", null, null, String.join("; ", changes) + (reason == null ? "" : ". Reason: " + reason), exemptionChanges);
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> notifyActivity(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "NOTIFY", true, () -> notifyActivityInner(actor, id, request));
    }

    private Map<String, Object> notifyActivityInner(UserAccount actor, UUID id, CommandRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        boolean externalActivity = isExternal(id);
        // a training with content is notified once both approvers have signed (Pending Approval); an external one has none and is notified from Planned
        requireStatus(activity, externalActivity ? "PLANNED" : "PENDING_APPROVAL");
        // SOP.0003 5.3.1: the impact of a new or revised document on the matrix is assessed, and the matrix updated, before the training is implemented
        String impactBlocker = impactGate == null ? null : impactGate.notifyBlocker(id);
        if (impactBlocker != null) throw new ResponseStatusException(HttpStatus.CONFLICT, impactBlocker);
        if (activity.get("list_prepared_by") == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LIST_NOT_CONFIRMED");
        if (externalActivity && blankToNull((String) activity.get("training_unit_name")) == null) throw new IllegalArgumentException("TRAINING_UNIT_REQUIRED");
        if (!externalActivity && !confirmed(id, "CONTENT_APPROVED")) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_NOT_APPROVED");
        // A session added after the review may need a test the content does not have: the activity does not go on until it is there (reopen the content to add it).
        requireContent(activity);
        Integer sessions = jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and status='PLANNED'", Integer.class, id);
        if (sessions == null || sessions == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_REQUIRED");
        Integer noTrainer = externalActivity ? 0 : jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and status='PLANNED' and trainer_user_id is null and external_trainer_name is null", Integer.class, id);
        if (noTrainer != null && noTrainer > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_REQUIRED");
        for (UUID sessionId : jdbc.queryForList("select id from training_sessions where activity_id=? and status='PLANNED'", UUID.class, id)) {
            if (!trainers.cleared(sessionId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_NOT_QUALIFIED");
        }
        sign(actor, activity, "TRAINING_ACTIVITY_NOTIFIED", request);
        jdbc.update("update training_participants set notified_at=now() where activity_id=?", id);
        transition(actor, activity, "NOTIFIED", "TRAINING_ACTIVITY_NOTIFIED", "Participants notified");
        queueInvitations(actor, activity, jdbc.queryForList("select distinct person_user_id from training_participants where activity_id=? and person_user_id is not null", UUID.class, id));
        // the trainers are told now, when everything is decided and the people are told (DEC-TRAINING-2026-11-24-7); before this the organizer may tell them in person
        noticeTrainers(actor, activity);
        tellRoom(actor, id, true);
        return get(actor, id);
    }

    /**
     * Start Training (owner decision 2026-11-23): the activity goes from Notified to In Progress with a signature, once every session that is planned is prepared (the checklist and the test)
     * and, where the test is on paper, the tests of all the trainees of the session are printed (the print is recorded: who, when, the copy). Only then the training is conducted.
     */
    @Transactional
    public Map<String, Object> startTraining(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "START_TRAINING", true, () -> startTrainingInner(actor, id, request));
    }

    private Map<String, Object> startTrainingInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "NOTIFIED");
        List<String> blockers = startBlockers(activity);
        if (!blockers.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, blockers.get(0));
        // a trainer whose account is not Active any more does not stop the training, but the person who starts it says why (TRAINING-OPEN-QUESTIONS-2026-12-16, Q6)
        List<String> away = inactiveTrainers(id);
        String why = request == null || request.reason() == null ? "" : request.reason().trim();
        if (!away.isEmpty() && why.isEmpty()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        sign(actor, activity, "TRAINING_SESSION_STARTED", request);
        // the related documents the trainees are going to read, and the revision of each, are written down today (DEC-TRAINING-2026-11-25-6)
        int frozen = documents.freeze(id, "START");
        transition(actor, activity, "IN_PROGRESS", "TRAINING_STARTED", "Training started" + (frozen > 0 ? "; " + frozen + " related document(s) written down as read in this training" : "")
                + (away.isEmpty() ? "" : "; trainer account not active: " + String.join(", ", away) + ". Reason: " + why));
        return get(actor, id);
    }

    /** The trainers of the planned sessions whose account is not Active. */
    private List<String> inactiveTrainers(UUID activityId) {
        return jdbc.queryForList("""
                select distinct u.full_name from training_sessions s join app_users u on u.id = s.trainer_user_id
                 where s.activity_id = ? and s.status = 'PLANNED' and u.status <> 'Active' order by u.full_name
                """, String.class, activityId);
    }

    public record ChangeTrainerRequest(UUID trainerUserId, String externalTrainerName, String reason) {}

    /**
     * Changes only the trainer of a session of a notified training (TRAINING-OPEN-QUESTIONS-2026-12-16, Q6); the rest of the plan stays locked (DEC-TRAINING-2026-11-23). With a reason; the new
     * trainer meets the same conditions as before; the trainers are told as at the notice.
     */
    @Transactional
    public Map<String, Object> changeTrainer(UserAccount actor, UUID sessionId, ChangeTrainerRequest request) {
        return shadow.around(actor, TYPE, (UUID) session(sessionId).get("activity_id"), "CHANGE_TRAINER", false, () -> changeTrainerInner(actor, sessionId, request));
    }

    private Map<String, Object> changeTrainerInner(UserAccount actor, UUID sessionId, ChangeTrainerRequest request) {
        Map<String, Object> session = session(sessionId);
        Map<String, Object> activity = lockedUnderEngine((UUID) session.get("activity_id"));
        UUID activityId = (UUID) activity.get("id");
        requireStatus(activity, "NOTIFIED");
        if (!"PLANNED".equals(session.get("status")) || !TrainingSessionState.notStarted(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_STARTED");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        String external = blankToNull(request.externalTrainerName());
        if ("EXTERNAL".equals(activity.get("kind")) || (request.trainerUserId() == null) == (external == null)) throw new IllegalArgumentException("TRAINING_TRAINER_REQUIRED");
        if (request.trainerUserId() != null) {
            UserAccount trainer = users.findById(request.trainerUserId()).orElseThrow(() -> new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND"));
            if (trainer.getStatus() != UserStatus.Active) throw new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND");
            Integer onList = jdbc.queryForObject("select count(*) from training_participants where session_id=? and person_user_id=?", Integer.class, sessionId, request.trainerUserId());
            if (onList != null && onList > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_IS_PARTICIPANT");
        }
        String before = trainerName((UUID) session.get("trainer_user_id"), (String) session.get("external_trainer_name"));
        String after = trainerName(request.trainerUserId(), external);
        if (java.util.Objects.equals(session.get("trainer_user_id"), request.trainerUserId()) && java.util.Objects.equals(blankToNull((String) session.get("external_trainer_name")), external)) {
            throw new IllegalArgumentException("TRAINING_SESSION_UNCHANGED");
        }
        Integer open = jdbc.queryForObject("select count(*) from training_trainer_exceptions where session_id=? and status in ('PENDING','APPROVED')", Integer.class, sessionId);
        if (open != null && open > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_EXCEPTION_OPEN");
        jdbc.update("update training_sessions set trainer_user_id=?, external_trainer_name=?, version=version+1 where id=?", request.trainerUserId(), external, sessionId);
        // throwing here takes the change back
        if (!trainers.cleared(sessionId)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_NOT_QUALIFIED");
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "SESSION_CHANGED", Map.of("sessionNo", session.get("session_no"), "changes", 1), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_SESSION_UPDATED", null, null,
                "Trainer of session " + session.get("session_no") + " changed after the notice. Reason: " + request.reason().trim(),
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Component", null, "Training Session (Session " + session.get("session_no") + ")"),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("Session " + session.get("session_no") + " Trainer", before, after)));
        noticeTrainers(actor, activity);
        return get(actor, activityId);
    }

    /** What still stops Start Training: the same rules the server applies, as stable codes the screen can show. */
    private List<String> startBlockers(Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        List<String> out = new ArrayList<>();
        List<Map<String, Object>> sessions = jdbc.queryForList("select * from training_sessions where activity_id=? and status='PLANNED' order by session_no", id);
        if (sessions.isEmpty()) out.add("TRAINING_SESSION_REQUIRED");
        boolean unprepared = false;
        boolean unprinted = false;
        for (Map<String, Object> session : sessions) {
            UUID sessionId = (UUID) session.get("id");
            try {
                requirePrepared(sessionId, session, activity);
            } catch (ResponseStatusException pending) {
                unprepared = true;
            }
            // Only a test that exists can be printed: an activity exempt from the assessment has no test file, so nothing is asked of it
            Integer examFiles = jdbc.queryForObject("select count(*) from training_materials where activity_id = ? and purpose = 'EXAM' and removed_at is null and link_url is null and (session_id is null or session_id = ?)", Integer.class, id, sessionId);
            if (examFiles != null && examFiles > 0 && !"ELECTRONIC".equals(session.get("delivery_mode")) && Set.of("TEST", "CHECKLIST").contains(String.valueOf(session.get("assessment_method")))) {
                Integer trainees = jdbc.queryForObject("select count(*) from training_participants where session_id = ? and state <> 'ABSENT' and planned_absence is null and participation_role = 'TRAINEE'", Integer.class, sessionId);
                Integer printed = jdbc.queryForObject("""
                    select coalesce(max(p.people_count), 0) from training_paper_packs p left join training_paper_pack_events e on e.pack_id = p.id
                     where p.session_id = ? and p.pack_kind = 'EXAM' and (e.status is null or e.status = 'RETURNED')
                    """, Integer.class, sessionId);
                if (trainees != null && trainees > 0 && (printed == null || printed < trainees)) unprinted = true;
            }
        }
        // only approved content is used to train (SOP.0003 5.3.5): a related document with a revision that is not approved yet holds the start back
        out.addAll(documents.startBlockers(id));
        if (unprepared) out.add("TRAINING_PREPARATION_PENDING");
        if (unprinted) out.add("TRAINING_TESTS_NOT_PRINTED");
        return out;
    }

    /**
     * The invitations of a training (owner decision 2026-11-23: Send Notifications To Training Participants). The wording is the template of the event "Invited to Training" of the Notifications
     * Administration. They are handed to one background thread (see {@link TrainingNotifier#sendBatch}); every person has a key of this batch, so a run is never sent twice, and the progress is read
     * from the notification log. The e-mail is queued in the mail outbox, which sends at its own pace.
     */
    private void queueInvitations(UserAccount actor, Map<String, Object> activity, List<UUID> personIds) {
        UUID id = (UUID) activity.get("id");
        String batch = "INVITED:" + id + ":" + System.currentTimeMillis();
        List<TrainingNotifier.Notice> notices = new ArrayList<>();
        for (UUID personId : personIds) {
            users.findById(personId).filter(u -> u.getStatus() == UserStatus.Active).ifPresent(person -> notices.add(new TrainingNotifier.Notice(person, "Training: you are invited", invitation(activity, personId), batch, TrainingVi.with(Map.of("actionUrl", TrainingNotifier.MY_TRAINING), "Đào tạo: bạn được mời tham dự", invitationVi(activity, personId)))));
        }
        notifier.sendBatch("TRAINING_INVITED", actor, "TRAINING_ACTIVITY", id, notices);
    }

    /** The number of people the last batch did not reach (failed or still waiting); 0 when it reached everybody or there was none. */
    private Number invitationProgressOrZero(UUID activityId) {
        Map<String, Object> progress = invitationProgress(activityId);
        return progress == null ? 0 : ((Number) progress.get("failed")).intValue() + ((Number) progress.get("waiting")).intValue();
    }

    /** How far the invitations of the last batch have gone: people to tell, e-mails sent, failed, not sent (no address or the event is off) and still waiting. Null before the first batch. */
    private Map<String, Object> invitationProgress(UUID activityId) {
        List<UUID> people = jdbc.queryForList("select distinct person_user_id from training_participants where activity_id=? and person_user_id is not null", UUID.class, activityId);
        if (people.isEmpty()) return null;
        List<Map<String, Object>> latest = jdbc.queryForList("""
            select dedupe_key, created_at from training_notification_log where event_code = 'TRAINING_INVITED' and object_id = ? and dedupe_key like 'INVITED:%' order by created_at desc limit 1
            """, activityId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", people.size());
        if (latest.isEmpty()) {
            out.put("sent", 0); out.put("failed", 0); out.put("notSent", 0); out.put("waiting", people.size()); out.put("startedAt", null);
            return out;
        }
        String key = String.valueOf(latest.get(0).get("dedupe_key"));
        Map<UUID, String> email = new HashMap<>();
        for (Map<String, Object> row : jdbc.queryForList("select recipient_user_id, status from training_notification_log where event_code = 'TRAINING_INVITED' and object_id = ? and channel = 'EMAIL' and dedupe_key = ?", activityId, key))
            email.put((UUID) row.get("recipient_user_id"), String.valueOf(row.get("status")));
        int sent = 0, failed = 0, notSent = 0, waiting = 0;
        for (UUID person : people) {
            String status = email.get(person);
            if (status == null) waiting++;
            else if ("SENT".equals(status)) sent++;
            else if ("FAILED".equals(status)) failed++;
            else notSent++;
        }
        out.put("sent", sent); out.put("failed", failed); out.put("notSent", notSent); out.put("waiting", waiting);
        out.put("startedAt", latest.get(0).get("created_at"));
        return out;
    }

    /**
     * Send the invitations again to the people the last batch did not reach (the e-mail failed, or the batch stopped before them). A person who was reached, or has no address, is left alone.
     * Refused while the last batch is still running (less than a minute old with people waiting).
     */
    @Transactional
    public Map<String, Object> resendInvitations(UserAccount actor, UUID id) {
        access.require(actor, "training.activity.organize");
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        requireStatus(activity, "NOTIFIED");
        Map<String, Object> progress = invitationProgress(id);
        if (progress == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_NOTIFICATIONS_NOTHING_TO_RESEND");
        java.sql.Timestamp started = (java.sql.Timestamp) progress.get("startedAt");
        int waiting = ((Number) progress.get("waiting")).intValue();
        if (waiting > 0 && started != null && started.toInstant().isAfter(java.time.Instant.now().minusSeconds(60))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_NOTIFICATIONS_IN_PROGRESS");
        List<UUID> todo = new ArrayList<>();
        List<Map<String, Object>> latest = jdbc.queryForList("select dedupe_key from training_notification_log where event_code = 'TRAINING_INVITED' and object_id = ? and dedupe_key like 'INVITED:%' order by created_at desc limit 1", id);
        String key = latest.isEmpty() ? null : String.valueOf(latest.get(0).get("dedupe_key"));
        Map<UUID, String> email = new HashMap<>();
        if (key != null) for (Map<String, Object> row : jdbc.queryForList("select recipient_user_id, status from training_notification_log where event_code = 'TRAINING_INVITED' and object_id = ? and channel = 'EMAIL' and dedupe_key = ?", id, key))
            email.put((UUID) row.get("recipient_user_id"), String.valueOf(row.get("status")));
        for (UUID person : jdbc.queryForList("select distinct person_user_id from training_participants where activity_id=? and person_user_id is not null", UUID.class, id)) {
            String status = email.get(person);
            if (status == null || "FAILED".equals(status)) todo.add(person);
        }
        if (todo.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_NOTIFICATIONS_NOTHING_TO_RESEND");
        queueInvitations(actor, activity, todo);
        store.auditActivity(actor, activity, "TRAINING_NOTIFICATIONS_RESENT", null, null, "Invitations sent again to " + todo.size() + " person(s) the last batch did not reach",
                List.of(TrainingStore.change("Invitations Sent Again", null, todo.size())));
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> holdSession(UserAccount actor, UUID sessionId, HoldRequest request) {
        return shadow.around(actor, TYPE, (UUID) session(sessionId).get("activity_id"), "HOLD_SESSION", false, () -> holdSessionInner(actor, sessionId, request));
    }

    private Map<String, Object> holdSessionInner(UserAccount actor, UUID sessionId, HoldRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> session = session(sessionId);
        Map<String, Object> activity = store.activityForUpdate((UUID) session.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "IN_PROGRESS");
        if (!TrainingSessionState.notStarted(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        LocalDate heldOn = LocalDate.now(TrainingNumberService.ZONE);
        requirePrepared(sessionId, session, activity);
        // The activity is started by Start Training (signed); a session of an activity in progress starts with no signature.
        jdbc.update("update training_sessions set held_on=?, version=version+1 where id=?", heldOn, sessionId);
        store.auditActivity(actor, activity, "TRAINING_SESSION_HELD", null, null, "Session " + session.get("session_no") + " held on " + heldOn,
                List.of(TrainingStore.change("Session " + session.get("session_no") + " › Held On", null, heldOn)));
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * The training of a session begins with its first action in the workspace (a check-in opened, an attendance, a roll-call, a transcription): the session is then held today and the
     * activity goes in progress, with no button to press. Nothing happens when the session is not planned or the activity cannot go on; the action that follows then answers as before.
     */
    @Transactional
    public void startSession(UserAccount actor, UUID sessionId) {
        Map<String, Object> session = session(sessionId);
        if (!TrainingSessionState.notStarted(session)) return;
        Map<String, Object> activity = store.activityForUpdate((UUID) session.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        // Only a later session of an activity already in progress starts by itself; the first one is started on purpose, with a signature (Prepare, Next).
        if (!"IN_PROGRESS".equals(activity.get("status"))) return;
        holdSession(actor, sessionId, null);
    }

    /**
     * The training of a session may start only when every line of its checklist is ready, the same lines the screen shows: the four lines of Preparation (Done or Not needed); the test or
     * the checklist form of the assessment when the activity needs one (a file, or the test written in the system). The attendance is recorded in the system (check-in, roll-call or one by
     * one, each with the e-signature of the person), so the paper sheet is an option of a session held on paper and never a condition. The screen shows the same lines; the server does not rely on it.
     */
    private void requirePrepared(UUID sessionId, Map<String, Object> session, Map<String, Object> activity) {
        Integer pending = jdbc.queryForObject("""
            select count(*) from unnest(?::text[]) as item(code)
              left join training_session_preparation p on p.session_id = ? and p.item_code = item.code
             where coalesce(p.status, 'PENDING') = 'PENDING'
            """, Integer.class, TrainingPreparationService.ITEMS.toArray(new String[0]), sessionId);
        boolean unprepared = pending != null && pending > 0;
        TrainingContentRules.Result rules = contentRules(activity);
        if (rules.testRequired() && !rules.assessmentFormSatisfied() && !rules.onlineTest()) unprepared = true;
        if (rules.checklistRequired() && !rules.assessmentFormSatisfied()) unprepared = true;
        if (unprepared) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PREPARATION_PENDING");
    }

    /** The list APD.0117 of the activity as PDF, made after the list was sent; the Word template and the document server are needed. A failure is not an error of the step: the e-mail then goes without the file. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrainingAttendanceListService attendanceLists;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingFormExportService forms;

    /**
     * The self-reading list(s) APD.0108 of a self-reading activity, filled with what was signed in the system: one PDF for one department, one ZIP when the activity has several lists (departments or sessions).
     * Null when the lists cannot be made; the e-mail then goes without them.
     */
    private Map<String, Object> selfReadingLists(UserAccount actor, UUID id) {
        if (forms == null) return null;
        try {
            List<Map<String, Object>> files = new ArrayList<>();
            for (UUID sessionId : jdbc.queryForList("select id from training_sessions where activity_id = ? and status <> 'CANCELLED' and method = 'SELF_READING' order by session_no", UUID.class, id)) {
                files.add(forms.selfReading(actor, sessionId, "pdf", null));
            }
            if (files.size() == 1 && "application/pdf".equals(files.get(0).get("contentType"))) return files.get(0);
            java.io.ByteArrayOutputStream zip = new java.io.ByteArrayOutputStream();
            try (java.util.zip.ZipOutputStream out = new java.util.zip.ZipOutputStream(zip)) {
                java.util.Set<String> used = new java.util.HashSet<>();
                for (Map<String, Object> file : files) {
                    if ("application/pdf".equals(file.get("contentType"))) {
                        String name = String.valueOf(file.get("name"));
                        while (!used.add(name)) name = "x-" + name;
                        out.putNextEntry(new java.util.zip.ZipEntry(name));
                        out.write((byte[]) file.get("bytes"));
                        out.closeEntry();
                    } else {
                        try (java.util.zip.ZipInputStream in = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream((byte[]) file.get("bytes")))) {
                            for (java.util.zip.ZipEntry e = in.getNextEntry(); e != null; e = in.getNextEntry()) {
                                String name = e.getName();
                                while (!used.add(name)) name = "x-" + name;
                                out.putNextEntry(new java.util.zip.ZipEntry(name));
                                in.transferTo(out);
                                out.closeEntry();
                            }
                        }
                    }
                }
            }
            return Map.of("bytes", zip.toByteArray(), "name", jdbc.queryForObject("select training_number from training_activities where id = ?", String.class, id).replace('/', '-') + "-APD.0108.zip", "contentType", "application/zip");
        } catch (RuntimeException | java.io.IOException failure) {
            return null;
        }
    }

    /** The list APD.0117 as a PDF, with the name set for the form in Training Properties; null when it cannot be made. */
    private Map<String, Object> attendanceListFile(UserAccount actor, UUID id) {
        if (attendanceLists == null) return null;
        try {
            return attendanceLists.export(actor, id, "pdf");
        } catch (RuntimeException failure) {
            return null;
        }
    }

    /** The people who receive the attendance list: they hold the permission to receive it, in the scope of the department of the training. */
    private List<UserAccount> attendanceReceivers(Map<String, Object> activity) {
        List<UserAccount> out = new ArrayList<>();
        for (UserAccount candidate : users.findAll()) {
            if (candidate.getStatus() == UserStatus.Active && access.codes(candidate).contains("training.attendance.receive") && access.inScope(candidate, (UUID) activity.get("organizer_department_id"))) out.add(candidate);
        }
        return out;
    }

    /**
     * Step of SOP.0003 5.3.6 and APD.0117: once everyone on the list is recorded (present, online or absent), the organizer sends the attendance list to QA with a signature. From then on the
     * revision of the document can be completed in Document Control; the results of the assessment come later. The people who receive attendance lists are told.
     */
    @Transactional
    public Map<String, Object> sendAttendanceList(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "SEND_ATTENDANCE_LIST", true, () -> sendAttendanceListInner(actor, id, request));
    }

    private Map<String, Object> sendAttendanceListInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = lockedForSender(actor, id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "IN_PROGRESS");
        if (activity.get("attendance_sent_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ATTENDANCE_ALREADY_SENT");
        Integer open = jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and (status = 'POSTPONED' or (status = 'PLANNED' and held_on is null))", Integer.class, id);
        if (open != null && open > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_NOT_HELD");
        Integer invited = jdbc.queryForObject("select count(*) from training_participants where activity_id=? and state='INVITED'", Integer.class, id);
        if (invited != null && invited > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPANT_NOT_FINAL");
        Map<String, Object> qa = qaList(activity);
        boolean late = qa != null && "OVERDUE".equals(qa.get("state"));
        UUID signature = sign(actor, activity, "TRAINING_ATTENDANCE_SENT", request);
        jdbc.update("update training_activities set attendance_sent_at = now(), attendance_sent_by = ?, attendance_signature_id = ?, version = version + 1, updated_at = now() where id = ?", actor.getId(), signature, id);
        // The signature of the trainer is also the confirmation of the attendance of every session that was held (APD.0117 item 5).
        jdbc.update("update training_sessions set attendance_confirmed_at = now(), attendance_confirmed_by = ?, attendance_signature_id = ? where activity_id = ? and status = 'PLANNED' and held_on is not null", actor.getId(), signature, id);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "ATTENDANCE_LIST_SENT", Map.of("late", late), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_ATTENDANCE_LIST_SENT", null, "SENT", late ? "Attendance list sent to QA late: it was due on " + qa.get("dueOn") + " (SOP.0003 5.3.6)" : "Attendance list sent to QA",
                java.util.List.of(com.eqms.util.AuditChanges.of("Sent Late",null,late ? "Yes" : "No")));
        // QA is told by e-mail with the list APD.0117 as a PDF: the people who hold the permission to receive it and the people who confirm the completion of this training.
        java.util.Map<UUID, UserAccount> toTell = new java.util.LinkedHashMap<>();
        for (UserAccount receiver : attendanceReceivers(activity)) toTell.put(receiver.getId(), receiver);
        for (UserAccount confirmer : approvals.eligibleUsers("ACTIVITY_COMPLETE", (UUID) activity.get("organizer_department_id"), keptApart(activity, "ACTIVITY_COMPLETE"))) toTell.putIfAbsent(confirmer.getId(), confirmer);
        if (!toTell.isEmpty()) {
            String trainingLabel = label(activity);
            // the PDF is made after the commit, on the background thread (see sendResultsToQa): the converter can be slower than the screen waits
            notifier.afterCommitInBackground(() -> {
                Map<String, Object> list = attendanceListFile(actor, id);
                byte[] pdf = list == null ? null : (byte[]) list.get("bytes");
                String fileName = list == null ? null : String.valueOf(list.get("name"));
                for (UserAccount receiver : toTell.values()) {
                    if (receiver.getId().equals(actor.getId())) continue;
                    notifier.sendKeyed("TRAINING_ATTENDANCE_SENT", receiver, actor, "Training: attendance received",
                            actor.getFullName() + " sent the attendance list of " + trainingLabel + " to QA. "
                                    + (pdf != null ? "The list (APD.0117) is attached to the e-mail as a PDF. " : "")
                                    + "QA confirms the training next; Document Control completes the training of the revision after that.",
                            "TRAINING_ACTIVITY", id, "attendance-sent:" + id + ":" + receiver.getId(), fileName, pdf, TrainingVi.of("Đào tạo: đã nhận danh sách tham dự", actor.getFullName() + " đã gửi danh sách tham dự của " + trainingLabel + " cho QA. " + (pdf != null ? "Danh sách (APD.0117) đính kèm e-mail dạng PDF. " : "") + "Tiếp theo QA xác nhận đào tạo, sau đó Kiểm soát Tài liệu hoàn tất đào tạo của phiên bản."));
                }
            });
        }
        return get(actor, id);
    }

    @Transactional
    public Map<String, Object> postponeSession(UserAccount actor, UUID sessionId, PostponeRequest request) {
        return shadow.around(actor, TYPE, (UUID) session(sessionId).get("activity_id"), "POSTPONE_SESSION", false, () -> postponeSessionInner(actor, sessionId, request));
    }

    private Map<String, Object> postponeSessionInner(UserAccount actor, UUID sessionId, PostponeRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> session = session(sessionId);
        Map<String, Object> activity = store.activityForUpdate((UUID) session.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "PLANNED", "NOTIFIED", "IN_PROGRESS");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (request.newDate() == null) throw new IllegalArgumentException("TRAINING_DATE_REQUIRED");
        requireSensibleDate(request.newDate());
        if (!TrainingSessionState.notStarted(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        // The number is kept; the postponement is a recorded event with the reason and both dates (SOP, TR-04).
        jdbc.update("update training_sessions set scheduled_on=?, postpone_reason=?, version=version+1 where id=?", request.newDate(), request.reason().trim(), sessionId);
        // Only on the user's word: the Due Date is controlled data. It moves to the end of the month of the new date, and the old and new value are audited.
        if (Boolean.TRUE.equals(request.moveDueDate()) && activity.get("due_date") != null) {
            LocalDate oldDue = LocalDate.parse(String.valueOf(activity.get("due_date")));
            if (request.newDate().isAfter(oldDue)) {
                LocalDate newDue = request.newDate().withDayOfMonth(request.newDate().lengthOfMonth());
                jdbc.update("update training_activities set due_date=?, version=version+1, updated_at=now() where id=?", newDue, activity.get("id"));
                store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "DUE_DATE_MOVED",
                        Map.of("from", oldDue.toString(), "to", newDue.toString(), "reason", request.reason().trim()), actor.getId());
                store.auditActivity(actor, activity, "TRAINING_DUE_DATE_MOVED", oldDue.toString(), newDue.toString(), request.reason().trim(),
                java.util.List.of(com.eqms.util.AuditChanges.of("Due Date",oldDue,newDue), com.eqms.util.AuditChanges.of("Reason",null,request.reason().trim())));
                followOnRequirementLine(actor, activity, newDue.withDayOfMonth(1), request.reason().trim());
            }
        }
        java.util.Set<UUID> told = postponeTold(session, sessionId, actor);
        String coordinators = coordinatorNotice(actor, activity, "Training: Session " + session.get("session_no") + " postponed", "Session " + session.get("session_no") + " of " + activity.get("training_number") + " moved to " + com.eqms.util.DateTimeFormatUtils.display(request.newDate()) + ".", "Đào tạo: buổi " + session.get("session_no") + " được hoãn", "Buổi " + session.get("session_no") + " của " + activity.get("training_number") + " chuyển sang " + com.eqms.util.DateTimeFormatUtils.display(request.newDate()) + ".");
        store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "SESSION_POSTPONED",
                Map.of("sessionNo", session.get("session_no"), "from", String.valueOf(session.get("scheduled_on")), "to", request.newDate().toString(), "reason", request.reason().trim()), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_SESSION_POSTPONED", String.valueOf(session.get("scheduled_on")), request.newDate().toString(), request.reason().trim(),
                java.util.List.of(com.eqms.util.AuditChanges.of("Component",null,"Training Session (Session " + session.get("session_no") + ")"), com.eqms.util.AuditChanges.of("Session " + session.get("session_no") + " Date",session.get("scheduled_on"),request.newDate()), com.eqms.util.AuditChanges.of("Session " + session.get("session_no") + " Postponement Reason",null,request.reason().trim()), com.eqms.util.AuditChanges.of("E-mail Notice Sent To",null,told.isEmpty() ? "- (nobody had been told of this session yet)" : namesOf(told)), com.eqms.util.AuditChanges.of("In-App Result To",null,coordinators)));
        // The people on the list who were told of the session, and its trainer if told, get the new day by e-mail, which replaces what they were told (DEC-TRAINING-2026-11-24-7). A person who was
        // never told (the training was never notified) is not told: for them the training does not exist yet.
        Map<String, String> vars = sessionNoticeVars(actor, sessionId, request.reason().trim());
        vars.put("oldDate", session.get("scheduled_on") == null ? "the day was not announced" : com.eqms.util.DateTimeFormatUtils.display(session.get("scheduled_on")));
        vars.put("newDate", com.eqms.util.DateTimeFormatUtils.display(request.newDate()));
        java.util.Set<UUID> listed = new java.util.HashSet<>(jdbc.queryForList("select distinct person_user_id from training_participants where session_id = ? and person_user_id is not null", UUID.class, sessionId));
        for (UUID personId : told) {
            mailSession("TRAINING_POSTPONED", actor, personId, "Training: the session was postponed", "Session " + session.get("session_no") + " of " + activity.get("training_number") + " moves from " + vars.get("oldDate") + " to " + vars.get("newDate")
                    + ". Reason: " + request.reason().trim(), (UUID) activity.get("id"), TrainingVi.with(vars, "Đào tạo: buổi đào tạo được hoãn",
                    "Buổi " + session.get("session_no") + " của " + activity.get("training_number") + " chuyển từ " + vars.get("oldDate") + " sang " + vars.get("newDate") + ". Lý do: " + request.reason().trim()), listed.contains(personId));
        }
        tellRoom(actor, (UUID) activity.get("id"), false);
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * A periodic activity opened from a line of the approved requirement (APD.0118) follows its Due Date: the line moves to the new month, the month it was approved for stays in postponed_from
     * and the reason on the line (SOP.0003 5.3.6). The requirement is not approved again; the move is an Audit Trail entry on the requirement.
     */
    private void followOnRequirementLine(UserAccount actor, Map<String, Object> activity, LocalDate newMonth, String reason) {
        UUID activityId = (UUID) activity.get("id");
        for (Map<String, Object> line : jdbc.queryForList("select l.id, l.requirement_id, l.planned_month, l.postponed_from, r.request_no, r.prepared_by, r.created_by from training_requirement_lines l join training_requirements r on r.id = l.requirement_id where l.activity_id = ? for update of l", activityId)) {
            LocalDate current = ((java.sql.Date) line.get("planned_month")).toLocalDate();
            if (!newMonth.isAfter(current)) continue;
            Object original = line.get("postponed_from") == null ? line.get("planned_month") : line.get("postponed_from");
            jdbc.update("update training_requirement_lines set planned_month=?, postponed_from=?, postpone_reason=? where id=?", newMonth, original, reason, line.get("id"));
            store.auditRequirement(actor, String.valueOf(line.get("request_no")), (UUID) line.get("requirement_id"), "TRAINING_REQUIREMENT_LINE_POSTPONED", current.toString(), newMonth.toString(), reason);
            // Told: the QA who prepared the requirement and the head of the department that organizes the training (the people who received the approved requirement are not listed in the system).
            LocalDate approvedMonth = ((java.sql.Date) original).toLocalDate();
            boolean beyond = newMonth.isAfter(approvedMonth.plusMonths(1));
            java.util.Set<UUID> told = new java.util.LinkedHashSet<>();
            if (line.get("prepared_by") != null) told.add((UUID) line.get("prepared_by"));
            if (line.get("created_by") != null) told.add((UUID) line.get("created_by"));
            if (activity.get("organizer_department_id") != null) told.addAll(jdbc.queryForList("select department_head_id from departments where id = ? and department_head_id is not null", UUID.class, activity.get("organizer_department_id")));
            for (UUID personId : told) {
                if (personId.equals(actor.getId())) continue;
                users.findById(personId).ifPresent(person -> notifier.sendKeyed("TRAINING_REQUIREMENT_LINE_MOVED", person, actor, "Training: line moved",
                        label(activity) + " in " + line.get("request_no") + " moves from " + approvedMonth.getMonth() + " " + approvedMonth.getYear() + " (approved) to " + newMonth.getMonth() + " " + newMonth.getYear() + ". Reason: " + reason
                                + (beyond ? " This is later than the month after the approved one that SOP.0003 5.3.6 names." : ""),
                        "TRAINING_REQUIREMENT", (UUID) line.get("requirement_id"), null, null, null, TrainingVi.of("Đào tạo: dòng kế hoạch chuyển tháng", label(activity) + " trong " + line.get("request_no") + " chuyển từ tháng " + com.eqms.util.DateTimeFormatUtils.displayMonth(approvedMonth) + " (đã phê duyệt) sang tháng " + com.eqms.util.DateTimeFormatUtils.displayMonth(newMonth) + ". Lý do: " + reason + (beyond ? " Thời điểm này muộn hơn tháng liền sau tháng đã phê duyệt nêu tại SOP.0003 5.3.6." : ""))));
            }
        }
    }

    @Transactional
    public Map<String, Object> recordAttendance(UserAccount actor, UUID participantId, AttendanceRequest request) {
        return shadow.around(actor, TYPE, (UUID) participant(participantId).get("activity_id"), "RECORD_ATTENDANCE", false, () -> recordAttendanceInner(actor, participantId, request));
    }

    private Map<String, Object> recordAttendanceInner(UserAccount actor, UUID participantId, AttendanceRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> participant = participant(participantId);
        startSession(actor, (UUID) participant.get("session_id"));
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "IN_PROGRESS");
        if (request == null || request.state() == null || !Set.of("ATTENDED", "ONLINE", "ABSENT").contains(request.state())) throw new IllegalArgumentException("TRAINING_ATTENDANCE_INVALID");
        Map<String, Object> session = session((UUID) participant.get("session_id"));
        // Self-reading is read and confirmed by every invited person with their own electronic signature (owner decisions 2026-10-31): the trainer records nothing for them, neither that they read nor that they did not; a person who has not signed is reminded
        if ("SELF_READING".equals(session.get("method"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SELF_READING_ELECTRONIC_ONLY");
        if (!"SELF_READING".equals(session.get("method")) && !TrainingSessionState.started(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_NOT_HELD");
        if (!"INVITED".equals(participant.get("state"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ATTENDANCE_ALREADY");
        if ("ABSENT".equals(request.state()) && (request.absenceReason() == null || request.absenceReason().isBlank())) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (participant.get("person_user_id") != null && participant.get("person_user_id").equals(actor.getId())) throw new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, TrainingStore.OBJECT_ACTIVITY, activity.get("training_number"), (UUID) activity.get("id"), "recording their own attendance");
        if (!"ABSENT".equals(request.state())) refusePresenceOfSuspended(participant, session);
        // An external training has no score: the person who attended has completed it. So has a person who takes no assessment (trainer, attends only, listed only).
        String result = resultOnAttendance(activity, participant, request.state());
        jdbc.update("update training_participants set state=?, absence_reason=?, result=?, version=version+1 where id=?", request.state(),
                "ABSENT".equals(request.state()) ? request.absenceReason().trim() : null, result, participantId);
        store.auditActivity(actor, activity, "TRAINING_ATTENDANCE_RECORDED", String.valueOf(participant.get("state")), request.state(), String.valueOf(participant.get("full_name")),
                java.util.List.of(com.eqms.util.AuditChanges.of("Participant",null,participant.get("full_name"))));
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * One click for the trainer: everyone of the session whose absence was announced before it (a planned absence, for example a suspended account) and who is still only invited is recorded as Absent, with the
     * announced reason, under the name of the trainer. The system never records an absence by itself (owner decision 17/12/2026, ALCOA "Attributable"); each person is audited like an absence recorded one by one.
     */
    @Transactional
    public Map<String, Object> recordAnnouncedAbsences(UserAccount actor, UUID sessionId) {
        UUID activityId = (UUID) session(sessionId).get("activity_id");
        return shadow.around(actor, TYPE, activityId, "RECORD_ATTENDANCE", false, () -> {
            List<Map<String, Object>> announced = jdbc.queryForList(
                    "select id, planned_absence from training_participants where session_id = ? and state = 'INVITED' and nullif(btrim(planned_absence), '') is not null order by full_name", sessionId);
            if (announced.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_NO_ANNOUNCED_ABSENCE");
            for (Map<String, Object> p : announced) recordAttendanceInner(actor, (UUID) p.get("id"), new AttendanceRequest("ABSENT", String.valueOf(p.get("planned_absence")).trim()));
            return get(actor, activityId);
        });
    }

    private void refusePresenceOfSuspended(Map<String, Object> participant, Map<String, Object> session) {
        UUID person = (UUID) participant.get("person_user_id");
        if (person == null || jdbc.queryForObject("select count(*) from app_users where id = ? and status = 'Suspended'", Integer.class, person) == 0) return;
        java.sql.Date since = jdbc.queryForObject("select (max(created_at) at time zone 'Asia/Ho_Chi_Minh')::date from audit_logs where entity_id = ? and action = 'USER_SUSPENDED'", java.sql.Date.class, person);
        LocalDate day = session.get("scheduled_on") == null ? LocalDate.now(TrainingNumberService.ZONE) : ((java.sql.Date) session.get("scheduled_on")).toLocalDate();
        if (TrainingRules.presenceRefused(true, since == null ? null : since.toLocalDate(), day)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPANT_SUSPENDED");
    }

    /**
     * Correcting an attendance that was recorded by mistake. It needs a reason and no signature; the old and the new value and the reason are written to the Audit Trail and to the events.
     * Only while the training is in progress and before the person has a score, a test attempt or a transcribed result, so a result never rests on an attendance that was changed afterwards.
     */
    @Transactional
    public Map<String, Object> correctAttendance(UserAccount actor, UUID participantId, CorrectionRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "CORRECT_ATTENDANCE", true, () -> correctAttendanceInner(actor, participantId, request));
    }

    private Map<String, Object> correctAttendanceInner(UserAccount actor, UUID participantId, CorrectionRequest request) {
        // who may do this (a conductor of the department, or the person invited for confirming the reading, and never one's own attendance) is decided by the Hybrid engine (TrainingShadow, TRAINING_PARTICIPANT)
        Map<String, Object> participant = participant(participantId);
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "IN_PROGRESS");
        if (request == null || request.state() == null || !Set.of("ATTENDED", "ONLINE", "ABSENT").contains(request.state())) throw new IllegalArgumentException("TRAINING_ATTENDANCE_INVALID");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if ("SELF_READING".equals(session((UUID) participant.get("session_id")).get("method"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SELF_READING_ELECTRONIC_ONLY");
        String before = String.valueOf(participant.get("state"));
        if (!Set.of("ATTENDED", "ONLINE", "ABSENT").contains(before)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ATTENDANCE_NOT_RECORDED");
        if (before.equals(request.state())) throw new IllegalArgumentException("TRAINING_ATTENDANCE_UNCHANGED");
        if (!"ABSENT".equals(request.state())) refusePresenceOfSuspended(participant, session((UUID) participant.get("session_id")));
        Integer used = jdbc.queryForObject("""
            select (select count(*) from training_assessments where participant_id = ?) + (select count(*) from training_exam_attempts where participant_id = ?)
                 + (select count(*) from training_transcription_lines where participant_id = ?)
            """, Integer.class, participantId, participantId, participantId);
        // The PASSED of a person who takes no assessment came from the attendance itself, so it does not stop the correction.
        boolean noAssessment = !"TRAINEE".equals(participant.get("participation_role"));
        if ((!"PENDING".equals(participant.get("result")) && !noAssessment) || (used != null && used > 0)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ATTENDANCE_HAS_RESULT");
        String result = resultOnAttendance(activity, participant, request.state());
        String reason = request.reason().trim();
        // The earlier way of confirming no longer describes the row, so it is cleared; the Audit Trail keeps what it was.
        jdbc.update("update training_participants set state=?, absence_reason=?, result=?, sign_mode='NONE', attend_signature_id=null, version=version+1 where id=?",
                request.state(), "ABSENT".equals(request.state()) ? reason : null, result, participantId);
        store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "ATTENDANCE_CORRECTED",
                Map.of("participant", String.valueOf(participant.get("full_name")), "from", before, "to", request.state(), "reason", reason, "was", String.valueOf(participant.get("sign_mode"))), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_ATTENDANCE_CORRECTED", before, request.state(), attendanceCorrectionComment(String.valueOf(participant.get("full_name")), before, reason),
                com.eqms.util.AuditChanges.with("Reason", reason, com.eqms.util.AuditChanges.of("Participant",null,participant.get("full_name")), com.eqms.util.AuditChanges.of("Previous Sign Mode",null,participant.get("sign_mode"))));
        return get(actor, (UUID) activity.get("id"));
    }

    /** The comment of the audit record of a corrected attendance: who, the attendance that is replaced, and why. */
    static String attendanceCorrectionComment(String person, String before, String reason) {
        return person + " (was " + before + "): " + reason;
    }

    /** What the result of a person is once the attendance is recorded: a person who takes no assessment (or an external training) is done; the others wait for their score. */
    static String resultOnAttendance(Map<String, Object> activity, Map<String, Object> participant, String state) {
        if ("ABSENT".equals(state)) return "PENDING";
        boolean noAssessment = "EXTERNAL".equals(activity.get("kind")) || !"TRAINEE".equals(participant.get("participation_role"));
        return noAssessment ? "PASSED" : "PENDING";
    }

    /**
     * How a person takes part (owner decision 2026-10-28): trainee (takes the assessment), trainer, attends without the assessment, or only listed (informed, does not sign).
     * Any role other than trainee needs a reason. It can be set until the trainer finishes the training, and never once the person has a score, an exam attempt or a typed result,
     * so a result never rests on a role that was changed afterwards. The person does not set their own role.
     */
    @Transactional
    public Map<String, Object> setParticipation(UserAccount actor, UUID participantId, ParticipationRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "SET_PARTICIPATION", true, () -> setParticipationInner(actor, participantId, request));
    }

    private Map<String, Object> setParticipationInner(UserAccount actor, UUID participantId, ParticipationRequest request) {
        // who may do this (a conductor of the department, or the person invited for confirming the reading, and never one's own attendance) is decided by the Hybrid engine (TrainingShadow, TRAINING_PARTICIPANT)
        Map<String, Object> p = jdbc.queryForList("select * from training_participants where id=? for update", participantId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) p.get("activity_id");
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "PLANNED", "IN_PROGRESS");
        if (activity.get("results_finished_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ALREADY_FINISHED");
        if (request == null || request.role() == null || !PARTICIPATION_ROLES.contains(request.role())) throw new IllegalArgumentException("TRAINING_PARTICIPATION_INVALID");
        Map<String, Object> session = session((UUID) p.get("session_id"));
        if ("EXTERNAL".equals(activity.get("kind")) || "SELF_READING".equals(session.get("method"))) throw new IllegalArgumentException("TRAINING_PARTICIPATION_NOT_APPLICABLE");
        if (p.get("person_user_id") != null && p.get("person_user_id").equals(actor.getId())) throw new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, TrainingStore.OBJECT_ACTIVITY, activity.get("training_number"), (UUID) activity.get("id"), "changing their own part in the training");
        String before = String.valueOf(p.get("participation_role"));
        boolean trainee = "TRAINEE".equals(request.role());
        String reason = trainee || request.reason() == null || request.reason().isBlank() ? null : request.reason().trim();
        if (before.equals(request.role()) && java.util.Objects.equals(reason, p.get("participation_reason"))) throw new IllegalArgumentException("TRAINING_PARTICIPATION_UNCHANGED");
        if (!trainee && reason == null) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (reason != null && reason.length() > 1000) throw new IllegalArgumentException("TRAINING_REASON_TOO_LONG");
        Integer used = jdbc.queryForObject("""
            select (select count(*) from training_assessments where participant_id = ?) + (select count(*) from training_exam_attempts where participant_id = ?)
                 + (select count(*) from training_transcription_lines where participant_id = ?)
            """, Integer.class, participantId, participantId, participantId);
        if ("FAILED".equals(p.get("result")) || (used != null && used > 0)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPATION_HAS_RESULT");
        String result = Set.of("ATTENDED", "ONLINE").contains(String.valueOf(p.get("state"))) ? (trainee ? "PENDING" : "PASSED") : String.valueOf(p.get("result"));
        jdbc.update("update training_participants set participation_role=?, participation_reason=?, participation_set_by=?, participation_set_at=now(), result=?, version=version+1 where id=?",
                request.role(), reason, actor.getId(), result, participantId);
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "PARTICIPATION_SET",
                Map.of("participant", String.valueOf(p.get("full_name")), "from", before, "to", request.role(), "reason", reason == null ? "" : reason), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_PARTICIPATION_SET", before, request.role(), p.get("full_name") + (reason == null ? "" : ": " + reason),
                com.eqms.util.AuditChanges.with("Reason", reason, com.eqms.util.AuditChanges.of("Participant",null,p.get("full_name")), com.eqms.util.AuditChanges.of("Role",before,request.role()),
                        com.eqms.util.AuditChanges.of("Result", p.get("result"), result)));
        return get(actor, activityId);
    }

    /** The result is computed here from the score and the pass mark in force; the screen cannot send a result. The person who marks is not the person marked. */
    @Transactional
    public Map<String, Object> recordAssessment(UserAccount actor, UUID participantId, AssessmentRequest request) {
        return shadow.around(actor, TYPE, (UUID) participant(participantId).get("activity_id"), "RECORD_ASSESSMENT", false, () -> recordAssessmentInner(actor, participantId, request));
    }

    private Map<String, Object> recordAssessmentInner(UserAccount actor, UUID participantId, AssessmentRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> participant = participant(participantId);
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "IN_PROGRESS");
        // Once the trainer has finished the training the results are written in the list and signed: they are not changed any more (a retraining is a supplementary training).
        if (activity.get("results_finished_at") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ALREADY_FINISHED");
        if (participant.get("person_user_id") != null && participant.get("person_user_id").equals(actor.getId())) throw new TrainingSegregationException("TRAINING_ASSESSMENT_SELF", actor, TrainingStore.OBJECT_ACTIVITY, activity.get("training_number"), (UUID) activity.get("id"), "recording their own assessment");
        String state = String.valueOf(participant.get("state"));
        if (!"ATTENDED".equals(state) && !"ONLINE".equals(state)) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
        if ("PASSED".equals(participant.get("result"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_RESULT_ALREADY_PASSED");
        Map<String, Object> session = session((UUID) participant.get("session_id"));
        if (session.get("assessment_method") == null || "SELF_READING_CONFIRMATION".equals(session.get("assessment_method"))) throw new IllegalArgumentException("TRAINING_ASSESSMENT_METHOD_INVALID");
        if (request == null || request.scoreObtained() == null || request.scoreMax() == null || request.scoreMax().signum() <= 0
                || request.scoreObtained().signum() < 0 || request.scoreObtained().compareTo(request.scoreMax()) > 0) throw new IllegalArgumentException("TRAINING_SCORE_INVALID");
        // A test and a checklist are passed with the pass mark of Training Properties (APD.0009: 7 of 10). A checklist in parts is marked on the part the person did.
        String part = requirePart(session, activity, request.part(), request.scoreObtained(), request.scoreMax());
        int pass = settings.passPercent();
        BigDecimal percent = request.scoreObtained().multiply(BigDecimal.valueOf(100)).divide(request.scoreMax(), 2, RoundingMode.HALF_UP);
        String result = percent.compareTo(BigDecimal.valueOf(pass)) >= 0 ? "PASSED" : "FAILED";
        Integer attempt = jdbc.queryForObject("select coalesce(max(attempt_no),0)+1 from training_assessments where participant_id=?", Integer.class, participantId);
        jdbc.update("""
            insert into training_assessments(id, participant_id, attempt_no, method, score_obtained, score_max, percent, pass_percent_snapshot, result, assessed_by, remarks, part)
            values (?,?,?,?,?,?,?,?,?,?,?,?)
            """, UUID.randomUUID(), participantId, attempt, session.get("assessment_method"), request.scoreObtained(), request.scoreMax(), percent, pass, result, actor.getId(), request.remarks(), part);
        // a checklist in parts: a part failed earlier and not passed since keeps the person failed
        List<String> stillFailed = part == null ? List.of() : jdbc.queryForList("""
            select part from (select distinct on (part) part, result from training_assessments where participant_id = ? and part is not null and part <> ? order by part, attempt_no desc) last
             where result = 'FAILED' order by part
            """, String.class, participantId, part);
        String overall = TrainingRules.overallResult(result, stillFailed);
        jdbc.update("update training_participants set result=?, version=version+1 where id=?", overall, participantId);
        // what the attempt before this one gave, for the old values of the Audit Trail
        Map<String, Object> before = attempt > 1 ? jdbc.queryForList("select percent, result from training_assessments where participant_id=? and attempt_no<? order by attempt_no desc limit 1", participantId, attempt)
                .stream().findFirst().orElse(Map.of()) : Map.of();
        // A failed assessment raises the "work suspended" flag; a pass (this attempt or the retraining) ends it.
        if ("FAILED".equals(overall)) suspensions.raise(actor, activity, participant, percent);
        else suspensions.clearOnPass(actor, activity, participant);
        store.auditActivity(actor, activity, "TRAINING_ASSESSMENT_RECORDED", null, result, participant.get("full_name") + ": " + percent + "% (pass mark " + pass + "%), attempt " + attempt + (part == null ? "" : ", " + part)
                        + (overall.equals(result) ? "" : ". Still failed: " + String.join(", ", stillFailed)),
                java.util.stream.Stream.concat(java.util.stream.Stream.of(TrainingStore.change("Participant", null, participant.get("full_name")), TrainingStore.change("Attempt", null, attempt), TrainingStore.change("Part", null, part),
                        TrainingStore.change("Pass Mark", null, pass + "%")), assessmentChanges(before, percent, result).stream()).toList());
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * The score and result of one attempt, with those of the attempt before when they differ. When they are the same no old value is given, so that the attempt's own score is still written
     * (the Audit Trail drops a line whose old and new value are equal; owner 2026-12-16).
     */
    static List<com.eqms.dto.audittrail.AuditTrailChangeResponse> assessmentChanges(Map<String, Object> before, BigDecimal percent, String result) {
        String score = percent + "%", words = TrainingStore.resultWords(result);
        String oldScore = before.get("percent") == null ? null : before.get("percent") + "%";
        String oldWords = before.get("result") == null ? null : TrainingStore.resultWords((String) before.get("result"));
        return List.of(TrainingStore.change("Score", score.equals(oldScore) ? null : oldScore, score), TrainingStore.change("Result", words.equals(oldWords) ? null : oldWords, words));
    }

    /** Self-reading: the person confirms having read and understood, with a signature (TR-16). Only for the person's own row. */
    @Transactional
    public Map<String, Object> confirmRead(UserAccount actor, UUID participantId, CommandRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "CONFIRM_READ", true, () -> confirmReadInner(actor, participantId, request));
    }

    private Map<String, Object> confirmReadInner(UserAccount actor, UUID participantId, CommandRequest request) {
        // who may do this (a conductor of the department, or the person invited for confirming the reading, and never one's own attendance) is decided by the Hybrid engine (TrainingShadow, TRAINING_PARTICIPANT)
        Map<String, Object> participant = participant(participantId);
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "NOTIFIED", "IN_PROGRESS");
        Map<String, Object> session = session((UUID) participant.get("session_id"));
        if (!"SELF_READING".equals(session.get("method")) || !"PLANNED".equals(session.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        if (!"INVITED".equals(participant.get("state"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
        UUID signature = sign(actor, activity, "TRAINING_READ_CONFIRMED", request);
        jdbc.update("update training_participants set state='READ_CONFIRMED', sign_mode='ESIGN', attend_signature_id=?, read_confirmed_at=now(), version=version+1 where id=?", signature, participantId);
        store.auditActivity(actor, activity, "TRAINING_READ_CONFIRMED", "INVITED", "READ_CONFIRMED", String.valueOf(participant.get("full_name")));
        return TrainingRows.camel(store.activity((UUID) activity.get("id")).orElseThrow());
    }

    /** A reminder by hand is not repeated within this time, so that the person is not flooded. */
    static final int READ_REMINDER_MINUTES = 60;

    /**
     * The trainer reminds a person who has not yet signed that they have read a self-reading (owner decision 2026-10-31). The person gets a notice in the application and an e-mail;
     * the time is kept on the line, and a person who has signed (or a row that is not a self-reading) cannot be reminded.
     */
    @Transactional
    public Map<String, Object> remindToRead(UserAccount actor, UUID participantId) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "REMIND_TO_READ", true, () -> remindToReadInner(actor, participantId));
    }

    private Map<String, Object> remindToReadInner(UserAccount actor, UUID participantId) {
        // who may do this (a conductor of the department, or the person invited for confirming the reading, and never one's own attendance) is decided by the Hybrid engine (TrainingShadow, TRAINING_PARTICIPANT)
        Map<String, Object> participant = participant(participantId);
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "NOTIFIED", "IN_PROGRESS");
        Map<String, Object> session = session((UUID) participant.get("session_id"));
        if (!"SELF_READING".equals(session.get("method")) || !"INVITED".equals(participant.get("state")) || participant.get("person_user_id") == null)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_READ_REMINDER_NOT_NEEDED");
        Integer recent = jdbc.queryForObject("select count(*) from training_participants where id = ? and last_read_reminder_at > now() - make_interval(mins => ?)", Integer.class, participantId, READ_REMINDER_MINUTES);
        if (recent != null && recent > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_READ_REMINDER_TOO_SOON");
        UserAccount person = users.findById((UUID) participant.get("person_user_id")).orElseThrow(() -> new IllegalArgumentException("TRAINING_PARTICIPANT_REQUIRED"));
        // a person who left or is suspended cannot sign: nothing is sent to them, the trainer records them with Cannot Read instead (D-SRM-6)
        Integer active = jdbc.queryForObject("select count(*) from app_users where id = ? and status = 'Active'", Integer.class, person.getId());
        if (active == null || active == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_READER_ACCOUNT_NOT_ACTIVE");
        jdbc.update("update training_participants set last_read_reminder_at = now() where id = ?", participantId);
        notifier.sendKeyed("TRAINING_READ_REMINDER", person, actor, "Training: please read and sign",
                readReminderText(activity), "TRAINING_ACTIVITY", (UUID) activity.get("id"), null, null, null, TrainingVi.of("Đào tạo: đề nghị đọc và ký", "Bạn chưa xác nhận đã đọc và hiểu khóa đào tạo " + activity.get("training_number")
                        + (activity.get("due_date") == null ? "" : ", hạn " + com.eqms.util.DateTimeFormatUtils.display(activity.get("due_date"))) + ". Mở Đào tạo của tôi, đọc tài liệu và ký điện tử."));
        store.auditActivity(actor, activity, "TRAINING_READ_REMINDED", null, null, String.valueOf(participant.get("full_name")));
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * A person of a self-reading who cannot read within this training (left the company, long leave, illness) is not taken off the list, as the SOP keeps every invited person on it: the organizer or
     * trainer records them as absent, with the reason and an electronic signature, and they become a candidate of the supplementary training (make-up) of SOP.0003 5.3.7. Nothing is recorded as read.
     */
    @Transactional
    public Map<String, Object> excuseReader(UserAccount actor, UUID participantId, CommandRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "EXCUSE_READER", true, () -> excuseReaderInner(actor, participantId, request));
    }

    private Map<String, Object> excuseReaderInner(UserAccount actor, UUID participantId, CommandRequest request) {
        // who may do this (a conductor of the department, or the person invited for confirming the reading, and never one's own attendance) is decided by the Hybrid engine (TrainingShadow, TRAINING_PARTICIPANT)
        Map<String, Object> participant = participant(participantId);
        Map<String, Object> activity = store.activityForUpdate((UUID) participant.get("activity_id")).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireStatus(activity, "NOTIFIED", "IN_PROGRESS");
        Map<String, Object> session = session((UUID) participant.get("session_id"));
        if (!"SELF_READING".equals(session.get("method")) || !"INVITED".equals(participant.get("state"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CANNOT_READ_NOT_APPLICABLE");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        UUID signature = sign(actor, activity, "TRAINING_READER_EXCUSED", request);
        String reason = request.reason().trim();
        // the state of the person's account at the time is part of the record: the reason is typed, the account state is a system fact (ALCOA+)
        String accountStatus = participant.get("person_user_id") == null ? "-" : jdbc.queryForList("select status from app_users where id = ?", String.class, participant.get("person_user_id")).stream().findFirst().orElse("-");
        jdbc.update("update training_participants set state='ABSENT', absence_reason=?, result='PENDING', sign_mode='NONE', attend_signature_id=?, version=version+1 where id=?", reason, signature, participantId);
        store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "READER_EXCUSED", Map.of("participant", String.valueOf(participant.get("full_name")), "reason", reason, "accountStatus", accountStatus), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_READER_EXCUSED", "INVITED", "ABSENT", participant.get("full_name") + " (account " + accountStatus + "): " + reason,
                com.eqms.util.AuditChanges.with("Reason", reason, com.eqms.util.AuditChanges.of("Participant",null,participant.get("full_name")), com.eqms.util.AuditChanges.of("Account Status",null,accountStatus)));
        return get(actor, (UUID) activity.get("id"));
    }

    static String readReminderText(Map<String, Object> activity) {
        Object due = activity.get("due_date");
        return "You have not yet confirmed that you have read and understood the training " + activity.get("training_number")
                + (due == null ? "" : ", due on " + com.eqms.util.DateTimeFormatUtils.display(due)) + ". Open My Training, read the document and sign electronically.";
    }

    /**
     * The head of a department confirms the self-reading of the people of that department who confirmed it (TR-16, APD.0108); they are then treated as having passed. The head is the Department Head
     * of the master data of departments (Settings, Departments); a person who is the head of no department that has people waiting cannot confirm. A head confirms only the people of their own
     * department, in one signature; the other departments are confirmed by their own heads. The head need not be a person of the organizing department.
     */
    @Transactional
    public Map<String, Object> verifySelfReading(UserAccount actor, UUID activityId, CommandRequest request) {
        Map<String, Object> activity = store.activityForUpdate(activityId).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.require(actor, "training.activity.view", "training.activity.conduct", "training.activity.organize");
        requireStatus(activity, "IN_PROGRESS", "NOTIFIED");
        List<Map<String, Object>> waiting = jdbc.queryForList("""
            select p.id, p.person_user_id, d.id as department_id from training_participants p
              left join departments d on lower(btrim(d.name)) = lower(btrim(p.department))
             where p.activity_id=? and p.state='READ_CONFIRMED' and p.result='PENDING'
            """, activityId);
        if (waiting.isEmpty()) throw new IllegalArgumentException("TRAINING_PARTICIPANT_REQUIRED");
        Set<UUID> headOf = new HashSet<>();
        for (UUID id : jdbc.queryForList("select id from departments where department_head_id = ?", UUID.class, actor.getId())) headOf.add(id);
        // A department without a head (or one that is not in the master data) is confirmed by a person who may close the training, in place of the head; the record says so.
        boolean canSubstitute = access.has(actor, "training.activity.close");
        Set<UUID> withHead = new HashSet<>(jdbc.queryForList("select id from departments where department_head_id is not null", UUID.class));
        Set<UUID> substituted = new HashSet<>();
        List<Map<String, Object>> rows = waiting.stream().filter(r -> {
            UUID dept = (UUID) r.get("department_id");
            if (dept != null && headOf.contains(dept)) return true;
            boolean noHead = dept == null || !withHead.contains(dept);
            if (canSubstitute && noHead) { substituted.add(dept == null ? new UUID(0, 0) : dept); return true; }
            return false;
        }).toList();
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "TRAINING_NOT_DEPARTMENT_HEAD");
        // The head confirms a department only when every person of it has signed or was recorded as not having read (owner decision 2026-10-31)
        Set<UUID> notSigned = new HashSet<>();
        for (Map<String, Object> r : jdbc.queryForList("""
            select d.id as department_id from training_participants p join training_sessions s on s.id = p.session_id and s.method = 'SELF_READING'
              left join departments d on lower(btrim(d.name)) = lower(btrim(p.department))
             where p.activity_id = ? and p.state = 'INVITED' and p.external_name is null
            """, activityId)) notSigned.add(r.get("department_id") == null ? new UUID(0, 0) : (UUID) r.get("department_id"));
        List<Map<String, Object>> settled = rows.stream().filter(r -> !notSigned.contains(r.get("department_id") == null ? new UUID(0, 0) : (UUID) r.get("department_id"))).toList();
        if (settled.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SELF_READING_NOT_ALL_SIGNED");
        rows = settled;
        if (rows.stream().anyMatch(r -> actor.getId().equals(r.get("person_user_id")))) throw new TrainingSegregationException(TrainingApprovalService.SEGREGATION, actor, TrainingStore.OBJECT_ACTIVITY, activity.get("training_number"), (UUID) activity.get("id"), "confirming a self-reading list that holds their own name");
        String remarks = request == null || request.remarks() == null ? null : request.remarks().trim();
        if (remarks != null && remarks.isEmpty()) remarks = null;
        if (remarks != null && remarks.length() > 1000) throw new IllegalArgumentException("TRAINING_REMARKS_TOO_LONG");
        UUID signature = sign(actor, activity, "TRAINING_READ_VERIFIED", request);
        for (Map<String, Object> row : rows) jdbc.update("update training_participants set result='PASSED', version=version+1 where id=?", row.get("id"));
        // A self-reading has no roll-call that starts its session, so the day it was done is the day the head confirmed it: without that day the training records of the people are not written
        // when the activity is completed (they are written for a session that has a held day). A session that already has a day keeps it.
        for (Map<String, Object> row : rows) {
            jdbc.update("update training_sessions set held_on = ?, version = version + 1 where held_on is null and status = 'PLANNED' and method = 'SELF_READING' and id = (select session_id from training_participants where id = ?)",
                    LocalDate.now(TrainingNumberService.ZONE), row.get("id"));
        }
        Map<UUID, Long> perDepartment = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) perDepartment.merge((UUID) row.get("department_id"), 1L, Long::sum);
        // the department is null for a name that is not in the master data
        for (Map.Entry<UUID, Long> e : perDepartment.entrySet()) {
            jdbc.update("insert into training_activity_confirmations(id, activity_id, session_id, kind, confirmed_by, signature_id, remark, department_id, head_remarks) values (?,?,?,?,?,?,?,?,?)",
                    UUID.randomUUID(), activityId, null, "HEAD_SELF_READING", actor.getId(), signature,
                    e.getValue() + " self-readings verified" + (substituted.contains(e.getKey() == null ? new UUID(0, 0) : e.getKey()) ? " in place of the department head (the department has none)" : ""), e.getKey(), remarks);
        }
        if ("NOTIFIED".equals(activity.get("status"))) transition(actor, activity, "IN_PROGRESS", "TRAINING_READ_VERIFIED", rows.size() + " self-readings verified" + (remarks == null ? "" : ". Head remarks: " + remarks));
        else store.auditActivity(actor, activity, "TRAINING_READ_VERIFIED", null, null, rows.size() + " self-readings verified",
                remarks == null ? List.of(TrainingStore.change("Self-Readings Verified", null, rows.size()))
                        : List.of(TrainingStore.change("Self-Readings Verified", null, rows.size()), TrainingStore.change("Head Remarks", null, remarks)));
        return get(actor, activityId);
    }

    /**
     * The trainer finishes the training with ONE signature once the attendance list is sent and every person who attended has a result. The results are written in the column "Training result"
     * of the list APD.0117 and, in the same act, sent to QA: the activity becomes Pending QA Confirmation and the people who hold the right to confirm are told (in the application and by e-mail,
     * with the list attached). The revision of a document is completed in Document Control only from here on.
     */
    @Transactional
    public Map<String, Object> finishTraining(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "FINISH", true, () -> finishTrainingInner(actor, id, request));
    }

    private Map<String, Object> finishTrainingInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = lockedForSender(actor, id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "IN_PROGRESS");
        if (selfReadingOnly(id)) {
            if (!readersSettled(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPANT_NOT_FINAL");
        } else if (activity.get("attendance_sent_at") == null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ATTENDANCE_NOT_SENT");
        }
        if (!allResultsIn(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_RESULT_PENDING");
        if (!allScansIn(id)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SCANS_PENDING");
        UUID signature = sign(actor, activity, "TRAINING_RESULTS_FINISHED", request);
        // A training that an earlier version of the system finished without sending the results to QA keeps its finishing day and goes on from there: this one signature sends them.
        if (activity.get("results_finished_at") == null) {
            // The training day is known from the finish on: the latest day a session was held (QA confirms later, and that is another signature).
            jdbc.update("update training_activities set results_finished_at = now(), results_finished_by = ?, results_signature_id = ?, completed_on = coalesce((select max(held_on) from training_sessions where activity_id = ? and status = 'PLANNED'), current_date), version = version + 1, updated_at = now() where id = ?", actor.getId(), signature, id, id);
            store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "TRAINING_FINISHED", Map.of(), actor.getId());
            store.auditActivity(actor, activity, "TRAINING_FINISHED", null, "FINISHED", "The trainer finished the training; the results are written in the list APD.0117");
        }
        sendResultsToQa(actor, activity, id);
        return get(actor, id);
    }

    /** The results go to QA: the status changes and the people who may confirm are told at once, with the list APD.0117 and its results attached to the e-mail. */
    private void sendResultsToQa(UserAccount actor, Map<String, Object> activity, UUID id) {
        Map<String, Object> qa = qaList(activity);
        boolean late = qa != null && "OVERDUE".equals(qa.get("state"));
        transition(actor, activity, "PENDING_QA_CONFIRMATION", "TRAINING_SUBMITTED_FOR_CONFIRMATION", late ? "Results sent to QA late: the list was due on " + qa.get("dueOn") + " (SOP.0003 5.3.6)" : "Results sent to QA");
        // QA is told at once, whatever the department that trained: the people who hold the right to confirm in the scope of all departments, or of the department of the training.
        String stamp = String.valueOf(System.currentTimeMillis());
        java.util.Map<UUID, UserAccount> toTell = new java.util.LinkedHashMap<>();
        for (UserAccount confirmer : approvals.eligibleUsers("ACTIVITY_COMPLETE", (UUID) activity.get("organizer_department_id"), keptApart(activity, "ACTIVITY_COMPLETE"))) toTell.put(confirmer.getId(), confirmer);
        for (UserAccount receiver : attendanceReceivers(activity)) toTell.putIfAbsent(receiver.getId(), receiver);
        if (toTell.isEmpty()) return;
        // The list APD.0117 with the results written in it goes with the e-mail.
        // A self-reading has no APD.0117: QA gets the lists APD.0108 signed in the system (owner decision 2026-10-31)
        boolean reading = selfReadingOnly(id);
        // The list is made into a PDF after the commit, on the background thread: the converter can take tens of seconds (it may be starting), which is longer than the screen waits for the
        // signature, and the status of the activity must not stay locked for it. The list is made from the committed data; if it cannot be made the notice goes without it.
        notifier.afterCommitInBackground(() -> {
            Map<String, Object> list = reading ? selfReadingLists(actor, id) : attendanceListFile(actor, id);
            byte[] pdf = list == null ? null : (byte[]) list.get("bytes");
            String fileName = list == null ? null : String.valueOf(list.get("name"));
            String formCode = reading ? "APD.0108" : "APD.0117";
            for (UserAccount confirmer : toTell.values()) {
                if (confirmer.getId().equals(actor.getId())) continue;
                notifier.sendKeyed("TRAINING_SUBMITTED_TO_QA", confirmer, actor, "Training: results are waiting for QA",
                        (reading ? "The self-reading of " : "The attendance list and the results of ") + activity.get("training_number") + " (" + activity.get("training_topics") + ") " + (reading ? "is finished: the people signed in the system and the heads of the departments confirmed it. It was sent to QA by " : "were sent to QA by ") + actor.getFullName()
                                + ". " + (pdf != null ? "The list (" + formCode + ")" + (reading ? "" : " with the results") + " is attached to the e-mail" + (pdf.length > 4 && pdf[0] == 'P' && pdf[1] == 'K' ? " (a ZIP with one list for each department). " : " as a PDF. ") : "")
                                + "Please check them and confirm that the training is completed, with your signature.", "TRAINING_ACTIVITY", id, "qa-submitted:" + id + ":" + confirmer.getId() + ":" + stamp,
                        fileName, pdf, TrainingVi.of("Đào tạo: kết quả chờ QA", (reading ? "Đợt tự đọc của " : "Danh sách tham dự và kết quả của ") + activity.get("training_number") + " (" + activity.get("training_topics") + ") " + (reading ? "đã xong: người học đã ký trên hệ thống và Trưởng bộ phận đã xác nhận. " : "đã được gửi cho QA. ") + "Người gửi: " + actor.getFullName() + ". " + (pdf != null ? "Danh sách (" + formCode + ") đính kèm e-mail. " : "") + "Đề nghị kiểm tra và xác nhận đào tạo đã hoàn thành bằng chữ ký."));
            }
        });
    }

    /** QA confirms the activity is complete (APD.0117 section 6): a person who holds the permission, not the one who prepared the list, with a signature. */
    @Transactional
    public Map<String, Object> confirmCompletion(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "CONFIRM_COMPLETION", true, () -> confirmCompletionInner(actor, id, request));
    }

    private Map<String, Object> confirmCompletionInner(UserAccount actor, UUID id, CommandRequest request) {
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "PENDING_QA_CONFIRMATION");
        UUID assignment = approvals.requireCanSign(actor, TrainingApprovalService.activity(activity), "ACTIVITY_COMPLETE", keptApart(activity, "ACTIVITY_COMPLETE"));
        UUID signature = sign(actor, activity, "TRAINING_COMPLETED", request);
        approvals.complete(assignment, signature);
        LocalDate completedOn = jdbc.queryForObject("select coalesce(max(held_on), current_date) from training_sessions where activity_id=? and status='PLANNED'", LocalDate.class, id);
        // SOP.0001 5.3.3: the actual completion date is the day the last session was held; Document Control may put another (the day it received the list), with a reason, between the approval and today
        if (request != null && request.completionDate() != null && !request.completionDate().isBlank()) {
            LocalDate chosen;
            try { chosen = LocalDate.parse(request.completionDate().trim()); } catch (java.time.format.DateTimeParseException e) { throw new IllegalArgumentException("TRAINING_COMPLETION_DATE_INVALID"); }
            LocalDate approvedOn = activity.get("approved_on") == null ? null : ((java.sql.Date) activity.get("approved_on")).toLocalDate();
            if (chosen.isAfter(LocalDate.now(TrainingNumberService.ZONE)) || (approvedOn != null && chosen.isBefore(approvedOn))) throw new IllegalArgumentException("TRAINING_COMPLETION_DATE_INVALID");
            if (!chosen.equals(completedOn) && (request.reason() == null || request.reason().isBlank())) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
            completedOn = chosen;
        }
        jdbc.update("update training_activities set status='COMPLETED', confirmed_by=?, confirmed_at=now(), confirm_signature_id=?, completed_on=?, version=version+1, updated_at=now() where id=?",
                actor.getId(), signature, completedOn, id);
        confirmation(id, null, "QA_COMPLETION", actor, signature, assignment, null);
        // the related documents approved between the start and now are read with the others; then the records and the evidence of the related revisions are written from the list
        documents.freeze(id, "COMPLETION");
        int records = writeRecords(activity, completedOn);
        int covered = documents.cover(actor, activity, completedOn);
        // SOP.0001 5.3.3: Document Control confirmed the actual completion, so the revisions of this training are completed now (Ready for Publishing), with the same date and the same signature
        int completedRevisions = documentCompletion == null ? 0 : documentCompletion.completeRevisionsOfTraining(id, actor, completedOn, "Rests on the signature of the confirmation of the training " + label(activity) + " (meaning TRAINING_COMPLETED, signature " + signature + ").");
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "COMPLETED", Map.of("completedOn", String.valueOf(completedOn), "records", records, "coveredRevisions", covered, "completedRevisions", completedRevisions), actor.getId());
        // hybrid operation: a numbered paper copy that is still Issued does not stop the confirmation (a warning on the screen); that it was open is in the Audit Trail
        Integer open = jdbc.queryForObject("select count(*) from training_paper_packs p where p.activity_id = ? and not exists (select 1 from training_paper_pack_events e where e.pack_id = p.id)", Integer.class, id);
        store.auditActivity(actor, activity, "TRAINING_ACTIVITY_COMPLETED", "PENDING_QA_CONFIRMATION", "COMPLETED",
                records + " personal training records written" + (open != null && open > 0 ? "; " + open + " numbered paper copy(ies) were still Issued" : ""),
                java.util.List.of(com.eqms.util.AuditChanges.of("Training Records Written",null,records)));
        String on = com.eqms.util.DateTimeFormatUtils.display(completedOn);
        tell("TRAINING_COMPLETED", actor, organizersOf(activity), "Training: completed", actor.getFullName() + " confirmed that the training " + label(activity) + " is completed on " + on + ".", "Đào tạo: đã hoàn thành", actor.getFullName() + " đã xác nhận đào tạo " + label(activity) + " hoàn thành ngày " + on + ".", id);
        tell("TRAINING_RECORDED", actor, jdbc.queryForList("select distinct person_user_id from training_records where activity_id = ? and person_user_id is not null", UUID.class, id),
                "Training: recorded", "The training " + label(activity) + " is confirmed as completed on " + on + " and is written in your personal training record.", "Đào tạo: đã ghi vào hồ sơ", "Đào tạo " + label(activity) + " được xác nhận hoàn thành ngày " + on + " và đã ghi vào hồ sơ đào tạo cá nhân của bạn.", id);
        tellDocumentControl(actor, activity, id, on);
        tellQaWhenLate(actor, activity, id, completedOn);
        return get(actor, id);
    }

    /** SOP.0003 5.1.3: the training of a new or upgraded document was confirmed after the 10-day term: QA (the people who confirm the completion and who receive the attendance lists) is told by e-mail, once. Nothing is blocked. */
    private void tellQaWhenLate(UserAccount actor, Map<String, Object> activity, UUID id, LocalDate completedOn) {
        if (activity.get("document_id") == null || activity.get("due_date") == null) return;
        if (!"NEW_SOP".equals(activity.get("kind_reason")) && !"SOP_VERSION".equals(activity.get("kind_reason"))) return;
        LocalDate due = ((java.sql.Date) activity.get("due_date")).toLocalDate();
        if (!completedOn.isAfter(due)) return;
        // QA, as in the notice that the results wait for it: the people who confirm the completion of the training of the department and the people who receive the attendance lists
        java.util.Map<UUID, UserAccount> toTell = new java.util.LinkedHashMap<>();
        for (UserAccount confirmer : approvals.eligibleUsers("ACTIVITY_COMPLETE", (UUID) activity.get("organizer_department_id"), java.util.Set.of())) toTell.put(confirmer.getId(), confirmer);
        for (UserAccount receiver : attendanceReceivers(activity)) toTell.putIfAbsent(receiver.getId(), receiver);
        for (UserAccount qa : toTell.values()) {
            if (qa.getId().equals(actor.getId())) continue;
            notifier.sendKeyed("TRAINING_COMPLETED_LATE", qa, actor, "Training: completed late",
                    "The training " + label(activity) + " was confirmed as completed on " + com.eqms.util.DateTimeFormatUtils.display(completedOn) + ", after the term of " + com.eqms.util.DateTimeFormatUtils.display(due)
                            + " (10 days from the approval of the document, SOP.0003 5.1.3).", "TRAINING_ACTIVITY", id, "completed-late:" + id + ":" + qa.getId(), null, null,
                    Map.of("trainingLabel", label(activity), "completedOn", com.eqms.util.DateTimeFormatUtils.display(completedOn), "dueDate", com.eqms.util.DateTimeFormatUtils.display(due)));
        }
    }

    /**
     * QA confirmed the training: the people of Document Control who may complete the training of a revision (the permissions of that action) are told, in the application and by e-mail, for each
     * revision of this training that waits for "Complete Training". The notice opens the screen of that revision. Nobody is told before QA confirms, because before that the action is not offered.
     */
    private void tellDocumentControl(UserAccount actor, Map<String, Object> activity, UUID id, String on) {
        List<Map<String, Object>> waiting = jdbc.queryForList("select id, document_number, revision_number from document_revisions where training_activity_id = ? and status_code = 'PENDING_TRAINING' order by document_number", id);
        if (waiting.isEmpty()) return;
        List<UserAccount> completers = new ArrayList<>();
        for (UserAccount candidate : users.findAll()) {
            if (candidate.getStatus() == UserStatus.Active && !candidate.getId().equals(actor.getId())
                    && access.has(candidate, "documents.training.complete", "documents.training.manage", "training.material.manage")) completers.add(candidate);
        }
        for (Map<String, Object> revision : waiting) {
            UUID revisionId = (UUID) revision.get("id");
            for (UserAccount completer : completers) {
                notifier.sendKeyed("TRAINING_REVISION_READY", completer, actor, "Training: confirm completion",
                        "QA confirmed that the training " + label(activity) + " is completed on " + on + ". Revision " + revision.get("document_number") + " " + revision.get("revision_number")
                                + " is waiting in Document Control: open it and complete its training.",
                        "DOCUMENT_REVISION_TRAINING", revisionId, "revision-ready:" + revisionId + ":" + completer.getId(), null, null, TrainingVi.of("Đào tạo: đề nghị hoàn tất đào tạo", "QA đã xác nhận đào tạo " + label(activity) + " hoàn thành ngày " + on + ". Phiên bản " + revision.get("document_number") + " " + revision.get("revision_number") + " đang chờ tại Kiểm soát Tài liệu: mở và hoàn tất đào tạo."));
            }
        }
    }

    /** One record per passed or verified person and topic. The server writes them; no screen or API can add, change or delete one. */
    private int writeRecords(Map<String, Object> activity, LocalDate completedOn) {
        List<Map<String, Object>> people = jdbc.queryForList("""
            select p.*, s.method as session_method, s.held_on, s.id as sid from training_participants p join training_sessions s on s.id = p.session_id
             where p.activity_id=? and p.person_user_id is not null and p.result='PASSED' and s.status='PLANNED' and s.held_on is not null
            """, activity.get("id"));
        int count = 0;
        List<Map<String, Object>> readWith = documents.rows((UUID) activity.get("id"));
        java.util.Set<String> doneForms = new java.util.HashSet<>();
        for (Map<String, Object> person : people) {
            // The record says what the person did: read, attended (external training, or no assessment taken), or passed the assessment.
            String role = String.valueOf(person.get("participation_role"));
            String result = "READ_CONFIRMED".equals(person.get("state")) ? "READ"
                    : "EXTERNAL".equals(activity.get("kind")) || !"TRAINEE".equals(role) ? "ATTENDED" : "PASSED";
            for (Map<String, Object> topic : jdbc.queryForList("select topic_text, document_number, revision_number from training_session_topics where session_id=?", person.get("sid"))) {
                String text = String.valueOf(topic.get("topic_text"));
                String hash = sha256(activity.get("training_number") + "|" + person.get("person_user_id") + "|" + text + "|" + topic.get("document_number") + "|" + topic.get("revision_number") + "|" + person.get("held_on") + "|" + result);
                jdbc.update("""
                    insert into training_records(id, person_user_id, activity_id, session_id, participant_id, training_number, topic_text, document_number, document_revision, completed_on,
                      method, result, employee_code, full_name, department, position, content_sha256) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), person.get("person_user_id"), activity.get("id"), person.get("sid"), person.get("id"), activity.get("training_number"), text,
                        topic.get("document_number"), topic.get("revision_number"), person.get("held_on") == null ? completedOn : ((java.sql.Date) person.get("held_on")).toLocalDate(),
                        person.get("session_method") == null ? "EXTERNAL" : person.get("session_method"), result, person.get("employee_code"), person.get("full_name"), person.get("department"), person.get("position"), hash);
                count++;
            }
            // One line for each related document that was read with the document (DEC-TRAINING-2026-11-25-6): once for each person, with the revision that was frozen
            for (Map<String, Object> doc : readWith) {
                if (!doneForms.add(person.get("person_user_id") + "|" + doc.get("document_id"))) continue;
                String text = doc.get("document_number") + " " + (doc.get("document_name") == null ? "" : doc.get("document_name")) + " (read with " + activity.get("document_number") + ")";
                String hash = sha256(activity.get("training_number") + "|" + person.get("person_user_id") + "|" + text + "|" + doc.get("document_number") + "|" + doc.get("revision_number") + "|" + person.get("held_on") + "|READ_WITH");
                jdbc.update("""
                    insert into training_records(id, person_user_id, activity_id, session_id, participant_id, training_number, topic_text, document_number, document_revision, completed_on,
                      method, result, employee_code, full_name, department, position, content_sha256) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), person.get("person_user_id"), activity.get("id"), person.get("sid"), person.get("id"), activity.get("training_number"), text,
                        doc.get("document_number"), doc.get("revision_number"), person.get("held_on") == null ? completedOn : ((java.sql.Date) person.get("held_on")).toLocalDate(),
                        person.get("session_method") == null ? "EXTERNAL" : person.get("session_method"), "READ", person.get("employee_code"), person.get("full_name"), person.get("department"), person.get("position"), hash);
                count++;
            }
        }
        // The trainer of a held session is not on the list and takes no assessment: the training is recorded for them as "Trainer" (owner decision 2026-10-28), so the matrix counts them as trained on the topic.
        List<Map<String, Object>> trainers = jdbc.queryForList("""
            select s.id as sid, s.method as session_method, s.held_on, u.id as person_user_id, u.employee_code, u.full_name, u.department, u.position
              from training_sessions s join app_users u on u.id = s.trainer_user_id
             where s.activity_id=? and s.status='PLANNED' and s.held_on is not null
               and not exists (select 1 from training_participants p where p.session_id = s.id and p.person_user_id = s.trainer_user_id and p.result='PASSED')
            """, activity.get("id"));
        for (Map<String, Object> trainer : trainers) {
            for (Map<String, Object> topic : jdbc.queryForList("select topic_text, document_number, revision_number from training_session_topics where session_id=?", trainer.get("sid"))) {
                String text = String.valueOf(topic.get("topic_text"));
                String hash = sha256(activity.get("training_number") + "|" + trainer.get("person_user_id") + "|" + text + "|" + topic.get("document_number") + "|" + topic.get("revision_number") + "|" + trainer.get("held_on") + "|TRAINER");
                jdbc.update("""
                    insert into training_records(id, person_user_id, activity_id, session_id, participant_id, training_number, topic_text, document_number, document_revision, completed_on,
                      method, result, employee_code, full_name, department, position, content_sha256) values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                    """, UUID.randomUUID(), trainer.get("person_user_id"), activity.get("id"), trainer.get("sid"), null, activity.get("training_number"), text,
                        topic.get("document_number"), topic.get("revision_number"), ((java.sql.Date) trainer.get("held_on")).toLocalDate(),
                        trainer.get("session_method") == null ? "EXTERNAL" : trainer.get("session_method"), "TRAINER", trainer.get("employee_code"), trainer.get("full_name"), trainer.get("department"), trainer.get("position"), hash);
                count++;
            }
        }
        return count;
    }

    @Transactional
    public Map<String, Object> cancel(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "CANCEL", true, () -> cancelInner(actor, id, request));
    }

    private Map<String, Object> cancelInner(UserAccount actor, UUID id, CommandRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "PLANNED", "NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION");
        if (activity.get("revision_id") != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_OF_DOCUMENT");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        Integer passed = jdbc.queryForObject("select count(*) from training_participants where activity_id=? and result='PASSED'", Integer.class, id);
        if (passed != null && passed > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_HAS_RESULTS");
        // Every change of state is signed, the cancellation too (before the notice as well as after it).
        sign(actor, activity, "TRAINING_ACTIVITY_CANCELLED", request);
        store.cancel(activity, request.reason().trim(), actor);
        tellRoom(actor, id, false);
        if (NOTIFIED_OR_LATER.contains(String.valueOf(activity.get("status")))) {
            tell("TRAINING_CANCELLED", actor, listedPeople(id), "Training: cancelled", "The training " + label(activity) + " was cancelled by " + actor.getFullName() + ". Reason: " + request.reason().trim(), "Đào tạo: đã hủy", "Đào tạo " + label(activity) + " đã bị " + actor.getFullName() + " hủy. Lý do: " + request.reason().trim(), id);
        }
        return get(actor, id);
    }

    /** Make-up for people who were absent, or retraining for people who failed: a new activity under the same number with the next letter (TR-02). */
    @Transactional
    public Map<String, Object> supplementary(UserAccount actor, UUID id, SupplementaryRequest request) {
        return shadow.around(actor, TYPE, id, "SUPPLEMENTARY", true, () -> supplementaryInner(actor, id, request));
    }

    private Map<String, Object> supplementaryInner(UserAccount actor, UUID id, SupplementaryRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> parent = lockedUnderEngine(id);
        requireStatus(parent, "COMPLETED");
        if (request == null || request.participantIds() == null || request.participantIds().isEmpty()) throw new IllegalArgumentException("TRAINING_PARTICIPANT_REQUIRED");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (parent.get("parent_activity_id") != null) throw new IllegalArgumentException("TRAINING_SUPPLEMENTARY_OF_ROOT_ONLY");
        List<Map<String, Object>> people = new ArrayList<>();
        boolean failed = false;
        for (UUID participantId : request.participantIds()) {
            Map<String, Object> p = participant(participantId);
            if (!id.equals(p.get("activity_id"))) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
            if (!"ABSENT".equals(p.get("state")) && !"FAILED".equals(p.get("result"))) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
            // a person who left the company, or is suspended, cannot be trained: they stay Absent on the original list and are offered the make-up when the account is Active again (D-SRM-6)
            Integer active = p.get("person_user_id") == null ? 1 : jdbc.queryForObject("select count(*) from app_users where id = ? and status = 'Active'", Integer.class, p.get("person_user_id"));
            if (active == null || active == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SUPPLEMENTARY_PERSON_NOT_ACTIVE");
            failed |= "FAILED".equals(p.get("result"));
            people.add(p);
        }
        String suffix = numbers.nextSuffix(id);
        UUID childId = UUID.randomUUID();
        String number = parent.get("base_number") + suffix;
        jdbc.update("""
            insert into training_activities(id, training_number, base_number, suffix, parent_activity_id, organizer_department_id, year, serial, kind, kind_reason, status,
              document_id, revision_id, revision_number, document_number, document_name, remarks, created_by)
            values (?,?,?,?,?,?,?,?,'RETRAINING',?,'PLANNED',?,?,?,?,?,?,?)
            """, childId, number, parent.get("base_number"), suffix, id, parent.get("organizer_department_id"), parent.get("year"), parent.get("serial"),
                failed ? "FAILED_ASSESSMENT" : "ABSENT_MAKEUP", parent.get("document_id"), parent.get("revision_id"), parent.get("revision_number"),
                parent.get("document_number"), parent.get("document_name"), request.reason().trim(), actor.getId());
        // The new activity has a session for each session the people missed or failed (an initial training has three), and each person is put on the sessions of their own rows; the organizer still
        // confirms the list with a signature as for any activity (SOP.0003 5.1.4, 5.3.7: the make-up is of what was missed).
        copySessionsOfPeople(actor, id, childId, people, request.reason().trim());
        Map<String, Object> child = store.activity(childId).orElseThrow();
        store.event(TrainingStore.OBJECT_ACTIVITY, childId, childId, "NUMBER_ISSUED", Map.of("number", number, "parent", String.valueOf(parent.get("training_number"))), actor.getId());
        store.auditActivity(actor, child, "TRAINING_ACTIVITY_CREATED", null, "PLANNED", "Supplementary of " + parent.get("training_number") + ": " + request.reason().trim(),
                com.eqms.util.AuditChanges.with("Reason", request.reason(), com.eqms.util.AuditChanges.of("Supplementary Of",null,parent.get("training_number")), com.eqms.util.AuditChanges.of("Training Number",null,child.get("training_number"))));
        copyContent(actor, parent, child);
        return get(actor, childId);
    }

    /**
     * The training material and the assessment of the original come with the new activity, to be corrected or replaced before the content is reviewed (the tabs Training Materials and Assessment stay editable).
     * An assessment of the library is chosen again, so its exam file and answer key carry the new Training Number; any other file (the content, an uploaded exam) is listed again from the same stored file, and
     * a change made in the new activity writes a new file and leaves the original as it was. A link is listed again. The exemptions of the original are kept.
     */
    private void copyContent(UserAccount actor, Map<String, Object> parent, Map<String, Object> child) {
        UUID parentId = (UUID) parent.get("id");
        UUID childId = (UUID) child.get("id");
        jdbc.update("update training_activities set materials_exempt = ?, materials_exempt_reason = ?, assessment_exempt = ?, assessment_exempt_reason = ? where id = ?",
                parent.get("materials_exempt"), parent.get("materials_exempt_reason"), parent.get("assessment_exempt"), parent.get("assessment_exempt_reason"), childId);
        boolean chosenAgain = false;
        if (parent.get("assessment_def_id") != null) {
            List<Map<String, Object>> def = jdbc.queryForList("select status, kind from training_assessment_defs where id = ?", parent.get("assessment_def_id"));
            List<String> methods = jdbc.queryForList("select assessment_method from training_sessions where activity_id = ? and status <> 'CANCELLED'", String.class, childId);
            if (!def.isEmpty() && "EFFECTIVE".equals(def.get(0).get("status")) && methods.contains("CHECKLIST".equals(def.get(0).get("kind")) ? "CHECKLIST" : "TEST")) {
                assessmentLibrary.choose(actor, childId, new TrainingAssessmentLibraryService.ChooseRequest((UUID) parent.get("assessment_def_id")));
                chosenAgain = true;
            }
        }
        for (Map<String, Object> m : jdbc.queryForList("select * from training_materials where activity_id = ? and removed_at is null order by created_at", parentId)) {
            String purpose = String.valueOf(m.get("purpose"));
            if (chosenAgain && !"CONTENT".equals(purpose)) continue;
            UUID id = UUID.randomUUID();
            String title = String.valueOf(m.get("title"));
            if (m.get("link_url") != null) {
                jdbc.update("insert into training_materials(id, activity_id, title, purpose, link_url, uploaded_by) values (?,?,?,'CONTENT',?,?)", id, childId, title, m.get("link_url"), actor.getId());
                store.auditActivity(actor, child, "TRAINING_MATERIAL_LINK_ADDED", null, null, title + " (" + m.get("link_url") + ")",
                        List.of(TrainingStore.change("Material", null, title), TrainingStore.change("Link", null, String.valueOf(m.get("link_url")))));
            } else {
                jdbc.update("insert into training_materials(id, activity_id, title, purpose, original_name, provider, stored_path, content_type, size_bytes, sha256, uploaded_by) values (?,?,?,?,?,?,?,?,?,?,?)",
                        id, childId, title, purpose, m.get("original_name"), m.get("provider"), m.get("stored_path"), m.get("content_type"), m.get("size_bytes"), m.get("sha256"), actor.getId());
                store.auditActivity(actor, child, "TRAINING_MATERIAL_ADDED", null, null, title + " (copied from " + parent.get("training_number") + ")",
                        List.of(TrainingStore.change("Material", null, title), TrainingStore.change("File Name", null, String.valueOf(m.get("original_name"))), TrainingStore.change("Purpose", null, TrainingStore.words(purpose))));
            }
            store.event(TrainingStore.OBJECT_ACTIVITY, id, childId, m.get("link_url") != null ? "MATERIAL_LINK_ADDED" : "MATERIAL_ADDED", Map.of("title", title, "copiedFrom", String.valueOf(parent.get("training_number"))), actor.getId());
        }
    }

    /** The training unit (HR, QA or the related department) of the session that was just added to the class: who is to teach it (SOP.0003 5.1). */
    private void setUnitOfLastSession(UUID activityId, String unit) {
        if (unit == null || !TrainingMatrixService.TRAINING_UNITS.contains(unit)) return;
        jdbc.update("update training_sessions set training_unit = ? where activity_id = ? and session_no = (select max(session_no) from training_sessions where activity_id = ?)", unit, activityId, activityId);
    }

    static final String SUPPLEMENTARY_TOPIC_PREFIX = "Supplementary training: ";

    /**
     * An initial training class for new employees (SOP.0003 5.1.1, 5.1.4): one activity and one Training Number, with a session for each group of what is to be learned, or
     * copied from an earlier initial class (sessions, trainers, materials, assessment) without its dates, people, signatures or results. Only a person who gives training
     * numbers may make it (5.3.3). The content is still reviewed and approved before the people are notified (5.3.5).
     */
    @Transactional
    public UUID createInitialClass(UserAccount actor, UUID copyFrom, List<InitialSession> sessions, String remarks) {
        access.require(actor, "training.code.allocate");
        Map<String, Object> created = create(actor, new CreateRequest(null, "INITIAL", "NEW_HIRE", null, null, remarks, null, null));
        UUID id = (UUID) created.get("id");
        if (copyFrom != null) {
            Map<String, Object> parent = store.activity(copyFrom).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
            if (!"INITIAL".equals(parent.get("kind"))) throw new IllegalArgumentException("TRAINING_KIND_INVALID");
            access.requireScope(actor, (UUID) parent.get("organizer_department_id"));
            for (Map<String, Object> source : jdbc.queryForList("select * from training_sessions where activity_id = ? and status <> 'CANCELLED' order by session_no", copyFrom)) {
                List<Map<String, Object>> topics = jdbc.queryForList("select topic_text, document_revision_id from training_session_topics where session_id = ? order by topic_text", source.get("id"));
                if (topics.isEmpty()) continue;
                UUID trainer = (UUID) source.get("trainer_user_id");
                if (trainer != null && users.findById(trainer).filter(u -> u.getStatus() == UserStatus.Active).isEmpty()) trainer = null;
                try {
                    addSessionInner(actor, id, new SessionRequest((String) source.get("method"), (String) source.get("assessment_method"), trainer, (String) source.get("external_trainer_name"), null,
                            (String) source.get("venue"), (String) source.get("location_type"), (String) source.get("online_platform"), (String) source.get("meeting_link"),
                            topics.stream().map(t -> new TopicRequest((String) t.get("topic_text"), (UUID) t.get("document_revision_id"))).toList()));
                    setUnitOfLastSession(id, (String) source.get("training_unit"));
                } catch (IllegalArgumentException notCopiable) {
                    // a session that cannot be copied as it is (an old one without a place or a method) is left out; the organizer adds one
                }
            }
            copyContent(actor, store.activity(copyFrom).orElseThrow(), store.activity(id).orElseThrow());
        }
        // what the person still has to learn and the copied sessions do not teach is added as sessions by group
        for (InitialSession wanted : sessions == null ? List.<InitialSession>of() : sessions) {
            if (wanted.topics() == null || wanted.topics().isEmpty()) continue;
            boolean taught = jdbc.queryForObject("""
                select count(*) = ? from training_session_topics t join training_sessions s on s.id = t.session_id where s.activity_id = ? and s.status <> 'CANCELLED'
                   and (t.topic_text in (%s))
                """.formatted(String.join(",", java.util.Collections.nCopies(wanted.topics().size(), "?"))), Boolean.class,
                    java.util.stream.Stream.concat(java.util.stream.Stream.of((Object) wanted.topics().size(), id), wanted.topics().stream().map(TopicRequest::topicText)).toArray());
            // the place is a first guess the organizer corrects before the people are notified
            if (!taught) {
                addSessionInner(actor, id, new SessionRequest("CLASSROOM", "TEST", null, null, null, "Training room", "ONSITE", null, null, wanted.topics()));
                setUnitOfLastSession(id, wanted.unit());
            }
        }
        return id;
    }

    /**
     * The new activity opens with the sessions the people missed or failed, each like the original (mode, assessment, trainer, place, topic with the prefix above), so the organizer corrects it instead of
     * typing it again. The date is left empty. Each person is put on the sessions of their own rows (a person absent from session 1 and unable to read session 2 is on both), not on the others. A session
     * that cannot be copied as it is (an imported one without a place or a method) is left out and the organizer adds one.
     */
    private void copySessionsOfPeople(UserAccount actor, UUID parentId, UUID childId, List<Map<String, Object>> people, String reason) {
        Set<UUID> wanted = new HashSet<>();
        for (Map<String, Object> p : people) wanted.add((UUID) p.get("session_id"));
        for (Map<String, Object> source : jdbc.queryForList("select * from training_sessions where activity_id = ? and status <> 'CANCELLED' order by session_no", parentId)) {
            if (!wanted.contains((UUID) source.get("id"))) continue;
            UUID created = copySession(actor, source, childId);
            if (created == null) continue;
            for (Map<String, Object> p : people) {
                if (!source.get("id").equals(p.get("session_id"))) continue;
                // the trainer of a session is not on its list
                if (p.get("person_user_id") != null && p.get("person_user_id").equals(jdbc.queryForObject("select trainer_user_id from training_sessions where id = ?", UUID.class, created))) continue;
                jdbc.update("""
                    insert into training_participants(id, activity_id, session_id, person_user_id, external_name, external_org, employee_code, full_name, department, position, added_reason, created_by)
                    select gen_random_uuid(), ?, ?, person_user_id, external_name, external_org, employee_code, full_name, department, position, ?, ? from training_participants where id = ?
                    """, childId, created, "Make-up of Session " + source.get("session_no") + ": " + reason, actor.getId(), p.get("id"));
            }
        }
        // the participants are put on the sessions above
    }

    /** One session like the original one, in the new activity; returns its id, or null when it cannot be copied. */
    private UUID copySession(UserAccount actor, Map<String, Object> s, UUID childId) {
        List<Map<String, Object>> topics = jdbc.queryForList("select topic_text, document_revision_id from training_session_topics where session_id = ? order by topic_text", s.get("id"));
        if (topics.isEmpty()) return null;
        // one topic for each topic of the original session, so that a record of it counts for the requirement of that topic (owner 2026-12-15, C1)
        List<TopicRequest> copied = new ArrayList<>();
        for (Map<String, Object> t : topics) {
            String text = SUPPLEMENTARY_TOPIC_PREFIX + t.get("topic_text");
            copied.add(new TopicRequest(text.length() > 500 ? text.substring(0, 500) : text, (UUID) t.get("document_revision_id")));
        }
        UUID trainer = (UUID) s.get("trainer_user_id");
        if (trainer != null && users.findById(trainer).filter(u -> u.getStatus() == UserStatus.Active).isEmpty()) trainer = null;
        try {
            addSessionInner(actor, childId, new SessionRequest((String) s.get("method"), (String) s.get("assessment_method"), trainer, (String) s.get("external_trainer_name"), null,
                    (String) s.get("venue"), (String) s.get("location_type"), (String) s.get("online_platform"), (String) s.get("meeting_link"),
                    copied));
        } catch (IllegalArgumentException oldSessionNotValid) {
            return null;
        }
        return jdbc.queryForObject("select id from training_sessions where activity_id = ? order by session_no desc limit 1", UUID.class, childId);
    }

    // ------------------------------------------------------------------------------------------------------------------------------ helpers

    /**
     * Who reads an activity: the permission to view activities with the level chosen in the Access Profile (own department, or all departments: admin, DCO, management), the head of a department
     * that has people in it, or a person named in its flow (TrainingAccess.namedInActivityFlow, owner 2026-12-04).
     */
    private Map<String, Object> visible(UserAccount actor, UUID id) {
        Map<String, Object> activity = store.activity(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (access.namedInActivityFlow(actor, id)) return activity;
        return visibleByPermission(actor, activity);
    }

    /** Only by permission and level (and the head of a department of its people): for what a person named in the flow has no part in, such as choosing the approvers. */
    private Map<String, Object> visibleByPermission(UserAccount actor, Map<String, Object> activity) {
        access.require(actor, "training.activity.view");
        try {
            access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        } catch (SecurityException outOfScope) {
            if (!headOfParticipantDepartment(actor, (UUID) activity.get("id"))) throw outOfScope;
        }
        return activity;
    }

    /** The head of a department that has people in the activity reads it, to confirm the self-reading of their own people (APD.0108). Nothing else is opened to them by this. */
    private boolean headOfParticipantDepartment(UserAccount actor, UUID activityId) {
        Integer n = jdbc.queryForObject("""
            select count(*) from departments d join training_participants p on lower(btrim(p.department)) = lower(btrim(d.name))
             where d.department_head_id = ? and p.activity_id = ?
            """, Integer.class, actor.getId(), activityId);
        return n != null && n > 0;
    }

    /**
     * Takes a person off the attendee list before the list is confirmed and before anything was recorded for the person. Nothing is changed afterwards: a person who
     * cannot come is marked absent instead. What was removed, by whom and why stays in the Audit Trail.
     */
    @Transactional
    public Map<String, Object> removeParticipant(UserAccount actor, UUID participantId, ReasonRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "REMOVE_PARTICIPANT", true, () -> removeParticipantInner(actor, participantId, request));
    }

    private Map<String, Object> removeParticipantInner(UserAccount actor, UUID participantId, ReasonRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> p = jdbc.queryForList("select * from training_participants where id=? for update", participantId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) p.get("activity_id");
        Map<String, Object> activity = lockedUnderEngine(activityId);
        requireStatus(activity, "PLANNED");
        if (activity.get("list_prepared_by") != null || !"INVITED".equals(p.get("state"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPANT_LOCKED");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        jdbc.update("delete from training_participants where id=?", participantId);
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "PARTICIPANT_REMOVED", Map.of("name", String.valueOf(p.get("full_name")), "reason", request.reason().trim()), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_PARTICIPANT_REMOVED", null, null, p.get("full_name") + ": " + request.reason().trim(),
                com.eqms.util.AuditChanges.with("Reason", request.reason(), com.eqms.util.AuditChanges.of("Participant Removed",p.get("full_name"),null)));
        return get(actor, activityId);
    }

    /** Marks a person who is known to be away before the training (an empty reason clears the mark). The person stays in the attendee list, as the SOP requires. */
    @Transactional
    public Map<String, Object> setPlannedAbsence(UserAccount actor, UUID participantId, ReasonRequest request) {
        return shadow.around(actor, "TRAINING_PARTICIPANT", participantId, "SET_PLANNED_ABSENCE", true, () -> setPlannedAbsenceInner(actor, participantId, request));
    }

    private Map<String, Object> setPlannedAbsenceInner(UserAccount actor, UUID participantId, ReasonRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> p = jdbc.queryForList("select * from training_participants where id=? for update", participantId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        UUID activityId = (UUID) p.get("activity_id");
        Map<String, Object> activity = lockedUnderEngine(activityId);
        requireStatus(activity, "PLANNED", "NOTIFIED");
        if (!"INVITED".equals(p.get("state"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_PARTICIPANT_LOCKED");
        String reason = request == null || request.reason() == null || request.reason().isBlank() ? null : request.reason().trim();
        jdbc.update("update training_participants set planned_absence=?, version=version+1 where id=?", reason, participantId);
        store.auditActivity(actor, activity, reason == null ? "TRAINING_PLANNED_ABSENCE_CLEARED" : "TRAINING_PLANNED_ABSENCE_SET", null, null, p.get("full_name") + (reason == null ? "" : ": " + reason),
                com.eqms.util.AuditChanges.with("Reason", reason, com.eqms.util.AuditChanges.of("Participant",null,p.get("full_name")), com.eqms.util.AuditChanges.of("Planned Absence",reason == null ? "Yes" : "No",reason == null ? "No" : "Yes")));
        return get(actor, activityId);
    }

    private boolean isExternal(UUID id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select kind = 'EXTERNAL' from training_activities where id=?", Boolean.class, id));
    }

    private static String blankToNull(String value) { return value == null || value.isBlank() ? null : value.trim(); }

    /**
     * The person who sends the attendance list and the results to QA is the trainer (APD.0117 item 5): the trainer of a session of the activity. When a session has no trainer in the system
     * (an outside trainer), the person who conducts the training in the department does it for that session.
     */
    private boolean isSender(UserAccount actor, Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        Integer asTrainer = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ? and status <> 'CANCELLED' and trainer_user_id = ?", Integer.class, id, actor.getId());
        if (asTrainer != null && asTrainer > 0) return true;
        Integer withoutTrainer = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ? and status <> 'CANCELLED' and trainer_user_id is null", Integer.class, id);
        return withoutTrainer != null && withoutTrainer > 0
                && access.has(actor, "training.activity.conduct", "training.activity.organize") && access.inScope(actor, (UUID) activity.get("organizer_department_id"));
    }

    private Map<String, Object> lockedForSender(UserAccount actor, UUID id) {
        Map<String, Object> activity = store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!isSender(actor, activity)) throw new SecurityException(TrainingAccess.DENIED);
        return activity;
    }

    /** Everyone who attended has a result (a person who was absent has none). */
    /**
     * A session held on paper (or mixed) has the scan of the written test of each person kept in the system, or one scan for the whole session, before the trainer may finish the training;
     * an electronic session has nothing to scan.
     */
    /** Every session that is not cancelled is a self-reading: the activity has no attendance list APD.0117 and no check-in (owner decision 2026-10-31). */
    boolean selfReadingOnly(UUID activityId) {
        Integer other = jdbc.queryForObject("select count(*) filter (where method <> 'SELF_READING') from training_sessions where activity_id = ? and status <> 'CANCELLED'", Integer.class, activityId);
        Integer all = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ? and status <> 'CANCELLED'", Integer.class, activityId);
        return all != null && all > 0 && other != null && other == 0;
    }

    /** Nobody is left Invited (each person signed, or was recorded as not having read) and at least one person read: the self-reading can be finished. */
    private boolean readersSettled(UUID activityId) {
        Integer invited = jdbc.queryForObject("select count(*) from training_participants where activity_id = ? and state = 'INVITED'", Integer.class, activityId);
        Integer read = jdbc.queryForObject("select count(*) from training_participants where activity_id = ? and state = 'READ_CONFIRMED'", Integer.class, activityId);
        return (invited == null || invited == 0) && read != null && read > 0;
    }

    private boolean allScansIn(UUID activityId) {
        Integer onPaper = jdbc.queryForObject("select count(*) from training_sessions where activity_id=? and status <> 'CANCELLED' and method <> 'SELF_READING' and delivery_mode is not null and delivery_mode <> 'ELECTRONIC'", Integer.class, activityId);
        if (onPaper == null || onPaper == 0) return true;
        Integer whole = jdbc.queryForObject("select count(*) from training_paper_evidence where activity_id=? and kind='ASSESSMENT' and participant_id is null", Integer.class, activityId);
        if (whole != null && whole > 0) return true;
        Integer missing = jdbc.queryForObject("""
            select count(*) from training_participants p join training_sessions s on s.id = p.session_id and s.status <> 'CANCELLED' and s.method <> 'SELF_READING' and s.delivery_mode is not null and s.delivery_mode <> 'ELECTRONIC'
             where p.activity_id=? and p.state <> 'ABSENT' and coalesce(p.participation_role,'TRAINEE') <> 'NAME_ONLY'
               and not exists (select 1 from training_paper_evidence e where e.participant_id = p.id and e.kind='ASSESSMENT')
            """, Integer.class, activityId);   // only the people of a session that is on paper have a scan to give: those of an electronic or self-reading session of the same activity do not
        return missing == null || missing == 0;
    }

    private boolean allResultsIn(UUID activityId) {
        Integer pending = jdbc.queryForObject("select count(*) from training_participants where activity_id=? and state in ('ATTENDED','ONLINE','READ_CONFIRMED') and result='PENDING'", Integer.class, activityId);
        return pending == null || pending == 0;
    }

    /** The activity, locked, for a step whose person is decided by the Hybrid engine before the step runs: the record must exist, nothing else is checked here. */
    private Map<String, Object> lockedUnderEngine(UUID id) {
        return store.activityForUpdate(id).orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    private static void requireVersion(Map<String, Object> activity, Integer version) {
        if (version == null || version.intValue() != ((Number) activity.get("version")).intValue()) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_VERSION_CHANGED");
    }

    private static void requireStatus(Map<String, Object> activity, String... allowed) {
        String status = String.valueOf(activity.get("status"));
        for (String s : allowed) if (s.equals(status)) return;
        throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_ACTIVITY_INVALID_TRANSITION");
    }

    /** Where the session is held, checked as the form asks: a venue on site, a platform and an https link online, or both when it is hybrid. Returns type, venue, platform, link. */
    private static String[] location(String locationType, String venueText, String platformText, String linkText) {
        if (locationType != null && !Set.of("ONSITE", "ONLINE", "HYBRID").contains(locationType)) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        boolean hybrid = "HYBRID".equals(locationType);
        boolean online = "ONLINE".equals(locationType) || hybrid;
        String venue = blankToNull(venueText);
        String platform = blankToNull(platformText);
        String meeting = blankToNull(linkText);
        if (online) {
            if (platform == null || platform.length() > 30 || meeting == null || meeting.length() > 1000) throw new IllegalArgumentException("TRAINING_LOCATION_INVALID");
            java.net.URI uri;
            try { uri = java.net.URI.create(meeting); } catch (IllegalArgumentException e) { throw new IllegalArgumentException("TRAINING_LOCATION_INVALID"); }
            if (uri.getHost() == null || !"https".equalsIgnoreCase(uri.getScheme())) throw new IllegalArgumentException("TRAINING_LOCATION_INVALID");
            if (hybrid) {
                if (venue == null) throw new IllegalArgumentException("TRAINING_LOCATION_INVALID");
                return new String[] {"HYBRID", venue, platform, meeting};
            }
            return new String[] {"ONLINE", null, platform, meeting};
        }
        if (venue == null) throw new IllegalArgumentException("TRAINING_LOCATION_INVALID");
        return new String[] {"ONSITE", venue, null, null};
    }

    /**
     * The trainer, the date and the place of a session can be changed until the training starts (the activity is Planned or Notified and the session has not been held); once
     * the training is in progress they are fixed, because the attendance and the results rest on them. A reason is always written; the old and the new values are in the Audit Trail.
     * A trainer exception that was asked for the old trainer must be dealt with first.
     */
    @Transactional
    public Map<String, Object> updateSession(UserAccount actor, UUID sessionId, SessionUpdateRequest request) {
        return shadow.around(actor, TYPE, (UUID) session(sessionId).get("activity_id"), "UPDATE_SESSION", false, () -> updateSessionInner(actor, sessionId, request));
    }

    private Map<String, Object> updateSessionInner(UserAccount actor, UUID sessionId, SessionUpdateRequest request) {
        // who may do this is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY, V816)
        Map<String, Object> session = session(sessionId);
        Map<String, Object> activity = lockedUnderEngine((UUID) session.get("activity_id"));
        requireStatus(activity, "PLANNED");
        if (!TrainingSessionState.notStarted(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_STARTED");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        requireSensibleDate(request.scheduledOn());
        // a change that names no day keeps the day the session has: a day is moved by postponing it, never erased (SOP.0003 5.3.3)
        LocalDate day = request.scheduledOn() != null ? request.scheduledOn() : session.get("scheduled_on") == null ? null : ((java.sql.Date) session.get("scheduled_on")).toLocalDate();
        boolean externalActivity = "EXTERNAL".equals(activity.get("kind"));
        if (externalActivity && request.trainerUserId() != null) throw new IllegalArgumentException("TRAINING_SESSION_INVALID");
        if (request.trainerUserId() != null) {
            UserAccount trainer = users.findById(request.trainerUserId()).orElseThrow(() -> new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND"));
            if (trainer.getStatus() != UserStatus.Active) throw new IllegalArgumentException("TRAINING_TRAINER_NOT_FOUND");
        }
        String[] place = location(request.locationType() == null ? String.valueOf(session.get("location_type")) : request.locationType(), request.venue(), request.onlinePlatform(), request.meetingLink());
        String externalTrainer = blankToNull(request.externalTrainerName());
        UUID oldTrainer = (UUID) session.get("trainer_user_id");
        boolean trainerChanged = !java.util.Objects.equals(oldTrainer, request.trainerUserId()) || !java.util.Objects.equals(blankToNull((String) session.get("external_trainer_name")), externalTrainer);
        if (!externalActivity && request.trainerUserId() == null && externalTrainer == null) throw new IllegalArgumentException("TRAINING_TRAINER_REQUIRED");
        if (trainerChanged && request.trainerUserId() != null) {
            Integer onList = jdbc.queryForObject("select count(*) from training_participants where session_id=? and person_user_id=?", Integer.class, sessionId, request.trainerUserId());
            if (onList != null && onList > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_IS_PARTICIPANT");
        }
        if (trainerChanged) {
            Integer open = jdbc.queryForObject("select count(*) from training_trainer_exceptions where session_id=? and status in ('PENDING','APPROVED')", Integer.class, sessionId);
            if (open != null && open > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_EXCEPTION_OPEN");
        }
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes = new ArrayList<>();
        java.util.function.BiConsumer<String, String[]> diff = (label, values) -> { if (!java.util.Objects.equals(values[0], values[1])) changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse(label, values[0], values[1])); };
        diff.accept("Session " + session.get("session_no") + " Trainer", new String[] {trainerName(oldTrainer, (String) session.get("external_trainer_name")), trainerName(request.trainerUserId(), externalTrainer)});
        diff.accept("Session " + session.get("session_no") + " Scheduled date", new String[] {session.get("scheduled_on") == null ? null : session.get("scheduled_on").toString(), day == null ? null : day.toString()});
        diff.accept("Session " + session.get("session_no") + " Location type", new String[] {(String) session.get("location_type"), place[0]});
        diff.accept("Session " + session.get("session_no") + " Venue", new String[] {(String) session.get("venue"), place[1]});
        diff.accept("Session " + session.get("session_no") + " Online platform", new String[] {(String) session.get("online_platform"), place[2]});
        diff.accept("Session " + session.get("session_no") + " Meeting link", new String[] {(String) session.get("meeting_link"), place[3]});
        if (changes.isEmpty()) throw new IllegalArgumentException("TRAINING_SESSION_UNCHANGED");
        int fieldChanges = changes.size();
        changes.add(0, new com.eqms.dto.audittrail.AuditTrailChangeResponse("Component", null, "Training Session (Session " + session.get("session_no") + ")"));
        jdbc.update("update training_sessions set trainer_user_id=?, external_trainer_name=?, scheduled_on=?, venue=?, location_type=?, online_platform=?, meeting_link=?, version=version+1 where id=?",
                request.trainerUserId(), externalTrainer, day, place[1], place[0], place[2], place[3], sessionId);
        // The trainer is not told here: the trainers are told by e-mail when the training is notified, and a trainer replaced after that notice is told then (the previous one "no longer", the new one
        // "you are the trainer": noticeTrainers). Here the people who run the training get a short in-app result (DEC-TRAINING-2026-11-24-7).
        List<String> fields = new ArrayList<>();
        for (int i = 1; i < changes.size(); i++) fields.add(changes.get(i).field());
        String coordinators = coordinatorNotice(actor, activity, "Training: Session " + session.get("session_no") + " updated",
                "Session " + session.get("session_no") + " of " + activity.get("training_number") + " was updated (" + String.join(", ", fields).replace("Session " + session.get("session_no") + " ", "") + ").", "Đào tạo: buổi " + session.get("session_no") + " đã cập nhật", "Buổi " + session.get("session_no") + " của " + activity.get("training_number") + " đã được cập nhật.");
        changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("In-App Result To", null, coordinators));
        if (trainerChanged) changes.add(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Trainer Notice", null, "By e-mail when the training is notified: the previous trainer (if already told) and the new trainer, with different texts"));
        store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "SESSION_CHANGED", Map.of("sessionNo", session.get("session_no"), "changes", fieldChanges), actor.getId());
        store.auditActivity(actor, activity, "TRAINING_SESSION_UPDATED", null, null,
                "Session " + session.get("session_no") + " changed before the training: " + fieldChanges + " change" + (fieldChanges == 1 ? "" : "s") + ". Reason: " + request.reason().trim(), changes);
        return get(actor, (UUID) activity.get("id"));
    }

    /**
     * A session that was added and is not needed can be cancelled while the activity is Planned (owner decision 2026-11-24, DEC-TRAINING-2026-11-24-4): with a reason and a signature, only when
     * nothing was done in it, and only when another session is left (otherwise the activity itself is cancelled). The row stays as CANCELLED; the people on it were not told yet (the notice
     * comes after the approval), so their rows go with it and the Audit Trail names them. The confirmed list of the other sessions is not touched. The permission is the one of changing a session.
     */
    @Transactional
    public Map<String, Object> cancelSession(UserAccount actor, UUID sessionId, CommandRequest request) {
        return shadow.around(actor, TYPE, (UUID) session(sessionId).get("activity_id"), "UPDATE_SESSION", false, () -> cancelSessionInner(actor, sessionId, request));
    }

    private Map<String, Object> cancelSessionInner(UserAccount actor, UUID sessionId, CommandRequest request) {
        Map<String, Object> session = session(sessionId);
        Map<String, Object> activity = lockedUnderEngine((UUID) session.get("activity_id"));
        UUID activityId = (UUID) activity.get("id");
        requireStatus(activity, "PLANNED");
        if (!TrainingSessionState.notStarted(session)) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_STARTED");
        if (request == null || request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        Integer others = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ? and id <> ? and status <> 'CANCELLED'", Integer.class, activityId, sessionId);
        if (others == null || others == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LAST_SESSION");
        Integer done = jdbc.queryForObject("select count(*) from training_participants where session_id = ? and (state <> 'INVITED' or result <> 'PENDING')", Integer.class, sessionId);
        if (done != null && done > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_SESSION_STARTED");
        Integer openException = jdbc.queryForObject("select count(*) from training_trainer_exceptions where session_id = ? and status in ('PENDING','APPROVED')", Integer.class, sessionId);
        if (openException != null && openException > 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_TRAINER_EXCEPTION_OPEN");
        sign(actor, activity, "TRAINING_SESSION_CANCELLED", request);
        String no = "Session " + session.get("session_no");
        String names = String.join(", ", jdbc.queryForList("select coalesce(full_name, external_name) from training_participants where session_id = ? order by 1", String.class, sessionId));
        String details = sessionDetails(sessionId);
        Map<String, String> vars = sessionNoticeVars(actor, sessionId, request.reason().trim());
        // who knows of the session: the people on it who were told, and its trainer if told (an activity that was notified once and reopened); first time in Planned: nobody
        java.util.Set<UUID> listedOnSession = new java.util.HashSet<>(jdbc.queryForList("select distinct person_user_id from training_participants where session_id = ? and person_user_id is not null", UUID.class, sessionId));
        java.util.Set<UUID> informed = new java.util.LinkedHashSet<>(jdbc.queryForList("select distinct person_user_id from training_participants where session_id = ? and person_user_id is not null and notified_at is not null", UUID.class, sessionId));
        if (session.get("notified_trainer_id") != null) informed.add((UUID) session.get("notified_trainer_id"));
        informed.remove(actor.getId());
        int people = jdbc.update("delete from training_participants where session_id = ?", sessionId);
        jdbc.update("update training_sessions set status = 'CANCELLED', postpone_reason = ?, version = version + 1 where id = ?", request.reason().trim(), sessionId);
        String coordinators = coordinatorNotice(actor, activity, "Training: " + no + " cancelled", no + " of " + activity.get("training_number") + " was cancelled.", "Đào tạo: buổi " + session.get("session_no") + " đã hủy", "Buổi " + session.get("session_no") + " của " + activity.get("training_number") + " đã hủy.");
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "SESSION_CANCELLED", Map.of("sessionNo", session.get("session_no"), "people", people, "reason", request.reason().trim()), actor.getId());
        // Audit Trail (DEC-TRAINING-2026-11-24-5): module Training Management, object Training Activity <Training Number>, component = the session; every field names the component it is about.
        store.auditActivity(actor, activity, "TRAINING_SESSION_CANCELLED", "PLANNED", "PLANNED", no + " cancelled before the training. Reason: " + request.reason().trim(),
                List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Component", null, "Training Session (" + no + ")"),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse(no + " Status", "Planned", "Cancelled"),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse(no + " Details", details, "Kept in the record as cancelled"),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse(no + " People", people + (names.isBlank() ? "" : ": " + names), "0 (taken off the session)"),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("Sessions in the Activity", String.valueOf(others + 1), String.valueOf(others)),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse(no + " Cancellation Reason", null, request.reason().trim()),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("E-mail Notice Sent To", null, informed.isEmpty() ? "- (nobody had been told of this session yet)" : namesOf(informed)),
                        new com.eqms.dto.audittrail.AuditTrailChangeResponse("In-App Result To", null, coordinators)));
        for (UUID personId : informed) {
            mailSession("TRAINING_SESSION_CANCELLED", actor, personId, "Training: " + no + " cancelled", no + " of " + activity.get("training_number") + " was cancelled. Reason: " + request.reason().trim(), activityId,
                    TrainingVi.with(vars, "Đào tạo: buổi " + session.get("session_no") + " đã hủy", "Buổi " + session.get("session_no") + " của " + activity.get("training_number") + " đã hủy. Lý do: " + request.reason().trim()), listedOnSession.contains(personId));
        }
        tellRoom(actor, activityId, false);
        return get(actor, activityId);
    }

    /**
     * Who is told when a session is postponed (DEC-TRAINING-2026-11-24-7): the people on the list of the session who were told (notified_at) and the trainer who was told (notified_trainer_id), never the
     * person who postponed. Whoever has not been told knows nothing of the session, so there is nothing to correct for them.
     */
    private java.util.Set<UUID> postponeTold(Map<String, Object> session, UUID sessionId, UserAccount actor) {
        java.util.Set<UUID> told = new java.util.LinkedHashSet<>(jdbc.queryForList("select distinct person_user_id from training_participants where session_id = ? and person_user_id is not null and notified_at is not null", UUID.class, sessionId));
        if (session.get("notified_trainer_id") != null) told.add((UUID) session.get("notified_trainer_id"));
        told.remove(actor.getId());
        return told;
    }

    /** The names of some people for an Audit Trail entry ("-" when there is nobody). */
    private String namesOf(java.util.Collection<UUID> people) {
        List<String> names = new ArrayList<>();
        for (UUID personId : people) names.addAll(jdbc.queryForList("select full_name from app_users where id = ?", String.class, personId));
        java.util.Collections.sort(names);
        return names.isEmpty() ? "-" : String.join(", ", names);
    }

    /** The placeholders of a notice about one session; the wording is the template of the event in the Notifications Administration (DEC-TRAINING-2026-11-24-7). */
    private Map<String, String> sessionNoticeVars(UserAccount actor, UUID sessionId, String reason) {
        Map<String, Object> row = jdbc.queryForList("""
            select s.session_no, s.scheduled_on, s.venue, coalesce(u.full_name, s.external_trainer_name) as trainer,
                   (select t.topic_text from training_session_topics t where t.session_id = s.id order by t.id limit 1) as topic
              from training_sessions s left join app_users u on u.id = s.trainer_user_id where s.id = ?
            """, sessionId).stream().findFirst().orElse(Map.of());
        Map<String, String> vars = new java.util.LinkedHashMap<>();
        vars.put("sessionNo", String.valueOf(row.get("session_no")));
        vars.put("sessionTopic", row.get("topic") == null ? "" : String.valueOf(row.get("topic")));
        vars.put("sessionDate", row.get("scheduled_on") == null ? "the day is not announced yet" : com.eqms.util.DateTimeFormatUtils.display(row.get("scheduled_on")));
        vars.put("venue", row.get("venue") == null ? "" : String.valueOf(row.get("venue")));
        vars.put("trainerName", row.get("trainer") == null ? "" : String.valueOf(row.get("trainer")));
        vars.put("reason", reason == null ? "" : reason);
        vars.put("changedBy", actor == null || actor.getFullName() == null ? "" : actor.getFullName());
        return vars;
    }

    /** The e-mail of a notice about a session to one person (the event is e-mail only by default); never to the person who acts. */
    private void mailSession(String event, UserAccount actor, UUID personId, String title, String message, UUID activityId, Map<String, String> vars) {
        mailSession(event, actor, personId, title, message, activityId, vars, false);
    }

    /** `onTheList`: the person is on the list of the session, so the link of the notice is their own screen of trainings and not the activity (which they may not be allowed to open). */
    private void mailSession(String event, UserAccount actor, UUID personId, String title, String message, UUID activityId, Map<String, String> vars, boolean onTheList) {
        if (personId == null || (actor != null && personId.equals(actor.getId()))) return;
        Map<String, String> sent = vars;
        if (onTheList) {
            sent = new java.util.LinkedHashMap<>(vars);
            sent.put("actionUrl", TrainingNotifier.MY_TRAINING);
        }
        Map<String, String> finalVars = sent;
        users.findById(personId).ifPresent(person -> notifier.sendWith(event, person, actor, title, message, "TRAINING_ACTIVITY", activityId, finalVars));
    }

    /**
     * The short in-app result for the people who run the training: the person who made the change and the person who opened the activity (DEC-TRAINING-2026-11-24-7). The in-app notice is only for
     * this; the people concerned by the change are told by e-mail. Returns the names, for the Audit Trail entry.
     */
    private String coordinatorNotice(UserAccount actor, Map<String, Object> activity, String title, String message, String titleVi, String messageVi) {
        java.util.Set<UUID> coordinators = new java.util.LinkedHashSet<>();
        coordinators.add(actor.getId());
        if (activity.get("created_by") != null) coordinators.add((UUID) activity.get("created_by"));
        for (UUID personId : coordinators) users.findById(personId).ifPresent(person -> notifier.sendKeyed("TRAINING_SESSION_CHANGED", person, actor, title, message, "TRAINING_ACTIVITY", (UUID) activity.get("id"), null, null, null, TrainingVi.of(titleVi, messageVi)));
        return namesOf(coordinators);
    }

    /**
     * When the training is notified the trainers are told, by e-mail, of the sessions they conduct: the trainer of a session who has not been told yet gets "you are the trainer"; a trainer who was
     * replaced after an earlier notice gets "you are no longer the trainer" and the new one gets "you are the trainer" (a different text). A trainer already told of the same session is not told again.
     */
    private void noticeTrainers(UserAccount actor, Map<String, Object> activity) {
        UUID id = (UUID) activity.get("id");
        for (Map<String, Object> s : jdbc.queryForList("select id, session_no, trainer_user_id, notified_trainer_id from training_sessions where activity_id = ? and status = 'PLANNED' order by session_no", id)) {
            UUID sessionId = (UUID) s.get("id");
            UUID current = (UUID) s.get("trainer_user_id");
            UUID known = (UUID) s.get("notified_trainer_id");
            if (java.util.Objects.equals(current, known)) continue;
            Map<String, String> vars = sessionNoticeVars(actor, sessionId, null);
            String no = "Session " + s.get("session_no");
            if (known != null) {
                Map<String, String> removed = new java.util.LinkedHashMap<>(vars);
                removed.put("newTrainerName", current == null ? vars.get("trainerName") : trainerName(current, null));
                mailSession("TRAINING_TRAINER_REMOVED", actor, known, "Training: trainer removed",
                        "You are no longer the trainer of " + no + " of " + activity.get("training_number") + ". " + removed.get("newTrainerName") + " takes the session over.", id, TrainingVi.with(removed, "Đào tạo: bạn không còn là giảng viên", "Bạn không còn là giảng viên của buổi " + s.get("session_no") + " thuộc " + activity.get("training_number") + ". " + removed.get("newTrainerName") + " tiếp nhận buổi đào tạo."));
            }
            if (current != null) {
                Map<String, String> assigned = new java.util.LinkedHashMap<>(vars);
                assigned.put("previousTrainerName", known == null ? "-" : trainerName(known, null));
                mailSession("TRAINING_TRAINER_ASSIGNED", actor, current, "Training: you are a trainer",
                        "You are the trainer of " + no + " of " + activity.get("training_number") + " on " + vars.get("sessionDate") + ", " + vars.get("venue") + ".", id, TrainingVi.with(assigned, "Đào tạo: bạn là giảng viên", "Bạn là giảng viên của buổi " + s.get("session_no") + " thuộc " + activity.get("training_number") + " ngày " + vars.get("sessionDate") + ", " + vars.get("venue") + "."));
            }
            jdbc.update("update training_sessions set notified_trainer_id = ? where id = ?", current, sessionId);
        }
    }

    /** One line that tells a session apart in an Audit Trail entry or a notice: the first topic, the day, the place and the trainer. */
    private String sessionDetails(UUID sessionId) {
        Map<String, Object> s = jdbc.queryForList("""
            select (select t.topic_text from training_session_topics t where t.session_id = s.id order by t.id limit 1) as topic, s.scheduled_on, s.venue, coalesce(u.full_name, s.external_trainer_name) as trainer
              from training_sessions s left join app_users u on u.id = s.trainer_user_id where s.id = ?
            """, sessionId).stream().findFirst().orElse(Map.of());
        List<String> parts = new ArrayList<>();
        for (String k : new String[] {"topic", "scheduled_on", "venue", "trainer"}) {
            Object v = s.get(k);
            if (v != null && !String.valueOf(v).isBlank()) parts.add("scheduled_on".equals(k) ? com.eqms.util.DateTimeFormatUtils.display(v) : String.valueOf(v));
        }
        return String.join("; ", parts);
    }

    private String trainerName(UUID userId, String externalName) {
        if (userId == null) return blankToNull(externalName);
        return jdbc.queryForList("select full_name from app_users where id=?", String.class, userId).stream().findFirst().orElse(String.valueOf(userId));
    }

    /**
     * Approved content can be reopened before the training starts (Planned or Notified) with a reason and a signature. The review and approval that were given stay on record
     * but no longer count, the open steps are closed, and the activity goes back to Planned if it had been notified, so that the people are told again once the new content is approved.
     */
    @Transactional
    public Map<String, Object> reopenContent(UserAccount actor, UUID id, CommandRequest request) {
        return shadow.around(actor, TYPE, id, "REOPEN_CONTENT", true, () -> reopenContentInner(actor, id, request));
    }

    private Map<String, Object> reopenContentInner(UserAccount actor, UUID id, CommandRequest request) {
        // who may do this (the permission to organize and the department of the activity) is decided by the Hybrid engine (TrainingShadow, TRAINING_ACTIVITY / TRAINING_PARTICIPANT)
        Map<String, Object> activity = lockedUnderEngine(id);
        requireVersion(activity, request == null ? null : request.version());
        requireStatus(activity, "PENDING_APPROVAL", "NOTIFIED");
        if (request.reason() == null || request.reason().isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        List<Map<String, Object>> given = jdbc.queryForList("select id, kind from training_active_confirmations where activity_id=? and kind in ('CONTENT_REVIEWED','CONTENT_APPROVED_FIRST','CONTENT_APPROVED')", id);
        // in Pending Approval nothing may have been signed yet: Edit Content then takes the content back from the approvers
        if (given.isEmpty() && "NOTIFIED".equals(activity.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_CONTENT_NOT_APPROVED");
        UUID signature = sign(actor, activity, "TRAINING_CONTENT_REOPENED", request);
        for (Map<String, Object> c : given) {
            jdbc.update("insert into training_confirmation_supersessions(confirmation_id, superseded_by, reason, signature_id) values (?,?,?,?)", c.get("id"), actor.getId(), request.reason().trim(), signature);
        }
        jdbc.update("update training_approval_assignments set status='CANCELLED', completed_at=now(), reason=? where object_type='TRAINING_ACTIVITY' and object_id=? and step_code in ('CONTENT_REVIEW','CONTENT_APPROVE_FIRST','CONTENT_APPROVE') and status='PENDING'",
                "Content reopened", id);
        String kinds = String.join(" and ", given.stream().map(c -> "CONTENT_REVIEWED".equals(c.get("kind")) ? "review" : "approval").toList());
        transition(actor, activity, "PLANNED", "TRAINING_CONTENT_REOPENED", "Content taken back to edit" + (kinds.isEmpty() ? "" : " (" + kinds + " no longer count)") + "; approve and notify again. Reason: " + request.reason().trim());
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "CONTENT_REOPENED", Map.of("reason", request.reason().trim()), actor.getId());
        return get(actor, id);
    }

    private void transition(UserAccount actor, Map<String, Object> activity, String to, String action, String comment) {
        UUID id = (UUID) activity.get("id");
        String from = String.valueOf(activity.get("status"));
        store.setStatus(id, to);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, to, Map.of("from", from), actor.getId());
        store.auditActivity(actor, activity, action, from, to, comment);
    }

    private Map<String, Object> session(UUID id) {
        return jdbc.queryForList("select * from training_sessions where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    private Map<String, Object> participant(UUID id) {
        return jdbc.queryForList("select * from training_participants where id=?", id).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
    }

    private boolean confirmed(UUID activityId, String kind) {
        Integer count = jdbc.queryForObject("select count(*) from training_active_confirmations where activity_id=? and kind=?", Integer.class, activityId, kind);
        return count != null && count > 0;
    }

    /** The content is fixed once the approver has signed it (an activity reviewed before the review step was retired is fixed from its review): the materials, the assessment and their exemptions do not change until it is reopened. */
    private boolean contentLocked(UUID activityId) {
        return confirmed(activityId, "CONTENT_APPROVED_FIRST") || confirmed(activityId, "CONTENT_APPROVED") || confirmed(activityId, "CONTENT_REVIEWED");
    }

    private void confirmation(UUID activityId, UUID sessionId, String kind, UserAccount actor, UUID signatureId, UUID assignmentId, String remark) {
        jdbc.update("insert into training_activity_confirmations(id, activity_id, session_id, kind, confirmed_by, signature_id, assignment_id, remark) values (?,?,?,?,?,?,?,?)",
                UUID.randomUUID(), activityId, sessionId, kind, actor.getId(), signatureId, assignmentId, remark);
    }

    // ------------------------------------------------------------------------------------------------------------------------------ notices

    private static String label(Map<String, Object> activity) {
        return activity.get("training_number") + " (" + activity.get("training_topics") + ")";
    }

    /** The people who organize the activity: who opened it and who prepared its list. */
    private Set<UUID> organizersOf(Map<String, Object> activity) {
        Set<UUID> out = new java.util.LinkedHashSet<>();
        if (activity.get("created_by") != null) out.add((UUID) activity.get("created_by"));
        if (activity.get("list_prepared_by") != null) out.add((UUID) activity.get("list_prepared_by"));
        return out;
    }

    /** A notice to some people about the activity. The person who did the action is never told of it. */
    private void tell(String event, UserAccount actor, java.util.Collection<UUID> people, String title, String message, String titleVi, String messageVi, UUID activityId) {
        for (UUID personId : people) {
            if (actor != null && personId.equals(actor.getId())) continue;
            users.findById(personId).ifPresent(person -> notifier.sendKeyed(event, person, actor, title, message, "TRAINING_ACTIVITY", activityId, null, null, null, TrainingVi.of(titleVi, messageVi)));
        }
    }

    private static String methodText(Object method) {
        return switch (String.valueOf(method)) {
            case "CLASSROOM" -> "classroom training";
            case "SELF_READING" -> "self-reading";
            case "HYBRID" -> "hybrid training (on site and online)";
            case "PRACTICAL" -> "practical training";
            default -> "training";
        };
    }

    /** What the person is invited to: the Training Number and title, and for each of the sessions of the person the day, the place, the way and the trainer. */
    private String invitation(Map<String, Object> activity, UUID personId) {
        StringBuilder text = new StringBuilder("You are invited to the training " + label(activity) + ".");
        for (Map<String, Object> s : jdbc.queryForList("""
            select s.session_no, s.scheduled_on, s.venue, s.location_type, s.online_platform, s.method, coalesce(u.full_name, s.external_trainer_name) as trainer
              from training_participants p join training_sessions s on s.id = p.session_id left join app_users u on u.id = s.trainer_user_id
             where p.activity_id = ? and p.person_user_id = ? and s.status <> 'CANCELLED' order by s.session_no
            """, activity.get("id"), personId)) {
            text.append(" Session ").append(s.get("session_no")).append(": ");
            text.append(s.get("scheduled_on") == null ? "day to be announced" : com.eqms.util.DateTimeFormatUtils.display(s.get("scheduled_on")));
            String onlineText = s.get("online_platform") == null ? "online" : "online, " + s.get("online_platform");
            String place = "HYBRID".equals(s.get("location_type")) ? (s.get("venue") == null ? "" : s.get("venue") + " and ") + onlineText
                    : "ONLINE".equals(s.get("location_type")) ? onlineText : (s.get("venue") == null ? null : String.valueOf(s.get("venue")));
            if (place != null) text.append(", ").append(place);
            if (s.get("method") != null) text.append(", ").append(methodText(s.get("method")));
            if (s.get("trainer") != null) text.append(", trainer ").append(s.get("trainer"));
            text.append(".");
        }
        if (activity.get("due_date") != null) text.append(" Due ").append(com.eqms.util.DateTimeFormatUtils.display(activity.get("due_date"))).append(".");
        return text.toString();
    }

    private String invitationVi(Map<String, Object> activity, UUID personId) {
        StringBuilder text = new StringBuilder("Bạn được mời tham dự đào tạo " + label(activity) + ".");
        for (Map<String, Object> s : jdbc.queryForList("""
            select s.session_no, s.scheduled_on, s.venue, s.location_type, s.online_platform, s.method, coalesce(u.full_name, s.external_trainer_name) as trainer
              from training_participants p join training_sessions s on s.id = p.session_id left join app_users u on u.id = s.trainer_user_id
             where p.activity_id = ? and p.person_user_id = ? and s.status <> 'CANCELLED' order by s.session_no
            """, activity.get("id"), personId)) {
            text.append(" Buổi ").append(s.get("session_no")).append(": ");
            text.append(s.get("scheduled_on") == null ? "ngày sẽ thông báo sau" : com.eqms.util.DateTimeFormatUtils.display(s.get("scheduled_on")));
            String online = s.get("online_platform") == null ? "trực tuyến" : "trực tuyến, " + s.get("online_platform");
            String place = "HYBRID".equals(s.get("location_type")) ? (s.get("venue") == null ? "" : s.get("venue") + " và ") + online
                    : "ONLINE".equals(s.get("location_type")) ? online : (s.get("venue") == null ? null : String.valueOf(s.get("venue")));
            if (place != null) text.append(", ").append(place);
            if (s.get("method") != null) text.append(", ").append(TrainingVi.method(s.get("method")));
            if (s.get("trainer") != null) text.append(", giảng viên ").append(s.get("trainer"));
            text.append(".");
        }
        if (activity.get("due_date") != null) text.append(" Hạn hoàn thành ").append(com.eqms.util.DateTimeFormatUtils.display(activity.get("due_date"))).append(".");
        return text.toString();
    }

    /** The people to tell when a session is postponed or the activity is cancelled: everyone on the list who has not been marked absent. */
    private List<UUID> listedPeople(UUID activityId) {
        return jdbc.queryForList("select distinct person_user_id from training_participants where activity_id = ? and person_user_id is not null and notified_at is not null", UUID.class, activityId);
    }

    private static final Set<String> NOTIFIED_OR_LATER = Set.of("NOTIFIED", "IN_PROGRESS", "PENDING_QA_CONFIRMATION");

    /** The helpers of the signing rules. */
    private UUID sign(UserAccount actor, Map<String, Object> activity, String meaning, CommandRequest request) {
        if (request == null || request.signatureToken() == null || request.signatureToken().isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        return signatures.createEntitySignature("TRAINING_ACTIVITY", (UUID) activity.get("id"), String.valueOf(activity.get("training_number")), actor,
                request.signatureToken(), meaning, signReason(request, meaning), null, null, null).getId();
    }

    /** The signing rules ask for a reason with every signature: the one the person typed, else a plain sentence for the action signed. */
    private static String signReason(CommandRequest request, String meaning) {
        if (request.reason() != null && !request.reason().isBlank()) return request.reason().trim();
        return "Training Management: " + meaning.replace("TRAINING_", "").replace('_', ' ').toLowerCase(Locale.ROOT);
    }

    /** The persons who must not handle a step: whoever prepared what is being approved, and whoever reviewed before the approval. */
    private Set<UUID> keptApart(Map<String, Object> activity, String step) {
        Set<UUID> apart = new java.util.HashSet<>();
        UUID id = (UUID) activity.get("id");
        if ("CONTENT_APPROVE".equals(step) || "CONTENT_APPROVE_FIRST".equals(step)) {
            // each person is kept apart only while the rule of this step is ON (Separation Rules, V821)
            if (activity.get("created_by") != null && com.eqms.service.SeparationRuleSwitch.isOn(jdbc, "TRAINING_ACTIVITY", step, "CONTENT_CREATOR")) apart.add((UUID) activity.get("created_by"));
            if (com.eqms.service.SeparationRuleSwitch.isOn(jdbc, "TRAINING_ACTIVITY", "CONTENT_APPROVE", "CONTENT_REVIEWER")) apart.addAll(jdbc.queryForList("select confirmed_by from training_active_confirmations where activity_id=? and kind='CONTENT_REVIEWED'", UUID.class, id));
        } else if ("ACTIVITY_COMPLETE".equals(step)) {
            if (activity.get("list_prepared_by") != null && com.eqms.service.SeparationRuleSwitch.isOn(jdbc, "TRAINING_ACTIVITY", "CONFIRM_COMPLETION", "LIST_PREPARER")) apart.add((UUID) activity.get("list_prepared_by"));
        }
        return apart;
    }

    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
