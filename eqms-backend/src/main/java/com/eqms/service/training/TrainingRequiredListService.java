package com.eqms.service.training;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.UserAccount;
import com.eqms.service.ElectronicSignatureService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The list of the people a department must have trained on a document (SOP.0003 5.3.4: the list holds every employee within the training scope, those who are away included). It is made from the
 * positions the head named in the assessment, the head changes it (a person added or taken off needs a reason, which stays in the Audit Trail) and sends it, signed, to Document Control before the
 * revision passes to Pending Training. What was sent is kept as a snapshot that is never changed; a change after sending needs a new submission. The training of the revision then starts from it.
 */
@Service
public class TrainingRequiredListService {
    static final String TYPE = "TRAINING_REQUIRED_LIST";
    /**
     * Who may be on the list of a department: the people of that department; for Quality Assurance also the Head of its Business Unit (owner decision 2026-11-29). Two parameters, both the id
     * of the department; the table of the people is {@code u}.
     */
    static final String OF_THE_DEPARTMENT = "(coalesce(u.department_id, (select hr.department_id from training_person_positions hp join training_job_roles hr on hr.id = hp.position_id and hr.holder_user_id = u.id where hp.person_user_id = u.id and hp.valid_to is null limit 1)) = ? or u.id = (select b.head_of_unit_id from departments d join business_units b on b.id = d.business_unit_id where d.id = ? and d.code = 'QA'))";

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final TrainingStore store;
    private final ElectronicSignatureService signatures;
    private final TrainingImpactService impacts;
    private final TrainingNotifier notifier;
    private final TrainingRecipients recipients;
    /** Gives a department that sends its list after the training opened a session of its own. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingDocumentIntegrationService integration;

    public TrainingRequiredListService(JdbcTemplate jdbc, TrainingAccess access, TrainingStore store, ElectronicSignatureService signatures, TrainingImpactService impacts, TrainingNotifier notifier, TrainingRecipients recipients) {
        this.jdbc = jdbc;
        this.access = access;
        this.store = store;
        this.signatures = signatures;
        this.impacts = impacts;
        this.notifier = notifier;
        this.recipients = recipients;
    }

    private Map<String, Object> viewable(UserAccount actor, UUID distributionId) {
        Map<String, Object> line = impacts.line(distributionId);
        UUID department = (UUID) line.get("assessing_department_id");
        // the department that sends the list, and Document Control that receives it (the people who hold the permission to confirm a training, for the departments they may act on)
        if (!access.has(actor, "training.matrix.view", "training.matrix.manage", "training.activity.close") || !access.inScope(actor, department)) throw new SecurityException(TrainingAccess.DENIED);
        return line;
    }

    /** Only a person of the department, who manages the matrix, while the line can still be acted on and the department needs training. */
    private Map<String, Object> editable(UserAccount actor, UUID distributionId) {
        Map<String, Object> line = impacts.line(distributionId);
        UUID department = (UUID) line.get("assessing_department_id");
        access.require(actor, "training.matrix.manage");
        if (!access.inOwnDepartment(actor, department)) throw new SecurityException(TrainingAccess.DENIED);
        if (!Boolean.TRUE.equals(line.get("assessable"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_IMPACT_AFTER_NOTICE");
        if (!Boolean.TRUE.equals(line.get("needs_training")) || !Boolean.TRUE.equals(line.get("new_style"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LIST_NOT_NEEDED");
        return line;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> get(UserAccount actor, UUID distributionId) {
        Map<String, Object> line = viewable(actor, distributionId);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("distributionId", distributionId);
        out.put("documentNumber", line.get("document_number"));
        out.put("documentName", line.get("document_name"));
        out.put("revisionNumber", line.get("revision_number"));
        out.put("departmentName", line.get("department_name"));
        out.put("needsTraining", line.get("needs_training"));
        out.put("pending", line.get("list_pending"));
        out.put("people", TrainingRows.camel(jdbc.queryForList("""
            select p.person_user_id as person_id, u.full_name, u.email, u.employee_code, u.department, u.position, u.status as account_status, p.source, p.reason,
                   -- the Work Positions the person holds now (not the job title above); named = the assessment named it, which is why the person is on the list
                   coalesce((select jsonb_agg(jsonb_build_object('name', r.name, 'named', exists (
                                      select 1 from jsonb_array_elements((select i.positions from training_impact_assessments i where i.distribution_id = p.distribution_id order by i.assessed_at desc limit 1)) e
                                       where e->>'id' = r.id::text)))
                               from training_person_positions pp join training_job_roles r on r.id = pp.position_id
                              where pp.person_user_id = p.person_user_id and pp.valid_to is null), '[]'::jsonb)::text as work_positions
              from training_required_people p join app_users u on u.id = p.person_user_id where p.distribution_id = ? order by u.full_name
            """, distributionId)));
        // people named on a paper training record who have no account (they left the company): kept for the history, no personal record
        out.put("paperTrainees", TrainingRows.camel(jdbc.queryForList("""
            select t.full_name, t.employee_code, d.name as department
              from training_legacy_trainees t join departments d on d.id = t.department_id
              join document_distribution dd on dd.revision_id = t.revision_id and dd.department_id = t.department_id
             where dd.id = ? order by t.full_name
            """, distributionId)));
        List<Map<String, Object>> sent = jdbc.queryForList("""
            select s.submitted_at, u.full_name as submitted_by_name, jsonb_array_length(s.people) as people_count
              from training_list_submissions s join app_users u on u.id = s.submitted_by where s.distribution_id = ? order by s.submitted_at desc limit 1
            """, distributionId);
        out.put("submission", sent.isEmpty() ? null : TrainingRows.camel(sent.getFirst()));
        boolean manage = access.has(actor, "training.matrix.manage") && access.inOwnDepartment(actor, (UUID) line.get("assessing_department_id"));
        boolean canEdit = manage && Boolean.TRUE.equals(line.get("assessable")) && Boolean.TRUE.equals(line.get("needs_training")) && Boolean.TRUE.equals(line.get("new_style"));
        out.put("canEdit", canEdit);
        out.put("canSubmit", canEdit && Boolean.TRUE.equals(line.get("list_pending")) && ((Number) line.get("required_count")).longValue() > 0);
        return out;
    }

    /** Adds people who must be trained although they do not hold the positions named; the reason stays on the row and in the Audit Trail. */
    @Transactional
    public Map<String, Object> add(UserAccount actor, UUID distributionId, List<UUID> personIds, String reason) {
        jdbc.queryForList("select id from document_distribution where id = ? for update", distributionId);
        Map<String, Object> line = editable(actor, distributionId);
        if (reason == null || reason.isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
        if (personIds == null || personIds.isEmpty()) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
        List<AuditTrailChangeResponse> changes = new ArrayList<>();
        for (UUID personId : new LinkedHashSet<>(personIds)) {
            UUID department = (UUID) line.get("assessing_department_id");
            List<String> names = jdbc.queryForList("select u.full_name from app_users u where u.id = ? and u.status in ('Active', 'Suspended') and " + OF_THE_DEPARTMENT, String.class, personId, department, department);
            if (names.isEmpty()) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
            int added = jdbc.update("insert into training_required_people(id, distribution_id, person_user_id, source, reason, created_by) values (gen_random_uuid(), ?, ?, 'ADDED', ?, ?) on conflict (distribution_id, person_user_id) do nothing",
                    distributionId, personId, reason.trim(), actor.getId());
            if (added > 0) changes.add(new AuditTrailChangeResponse("Person added to the list of the people to be trained", null, names.getFirst()));
        }
        audit(actor, line, changes, reason.trim());
        return get(actor, distributionId);
    }

    /** The people of the department (and, for Quality Assurance, the Head of its Business Unit) by name, user name or employee ID: the same shape as the people of a Training. */
    @Transactional(readOnly = true)
    public com.eqms.dto.user.PageResponse<Map<String, Object>> eligiblePeople(UserAccount actor, UUID distributionId, String search, int page, int limit) {
        Map<String, Object> line = editable(actor, distributionId);
        UUID department = (UUID) line.get("assessing_department_id");
        String like = "%" + (search == null ? "" : search.trim().toLowerCase(java.util.Locale.ROOT)).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
        String where = " where u.status = 'Active' and " + OF_THE_DEPARTMENT
                + " and (eqms_fold(u.full_name) like eqms_fold(?) escape '\\' or eqms_fold(u.username) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(u.employee_code, '')) like eqms_fold(?) escape '\\')";
        List<Object> args = new ArrayList<>(List.of(department, department, like, like, like));
        Long total = jdbc.queryForObject("select count(*) from app_users u" + where, Long.class, args.toArray());
        int safePage = Math.max(1, page);
        int size = Math.min(50, Math.max(1, limit));
        args.add(size);
        args.add((long) (safePage - 1) * size);
        var data = TrainingRows.camel(jdbc.queryForList("select u.id, u.full_name, u.username, u.email, u.employee_code, u.department, u.position, u.business_unit, u.avatar from app_users u"
                + where + " order by lower(u.full_name), u.id limit ? offset ?", args.toArray()));
        return new com.eqms.dto.user.PageResponse<>(data, new com.eqms.dto.user.PaginationResponse(safePage, size,
                total == null ? 0 : total, total == null ? 0 : (int) Math.ceil((double) total / size)));
    }

    @Transactional
    public Map<String, Object> remove(UserAccount actor, UUID distributionId, UUID personId, String reason) {
        jdbc.queryForList("select id from document_distribution where id = ? for update", distributionId);
        Map<String, Object> line = editable(actor, distributionId);
        // taking a person off needs a confirmation, not a reason (owner, 2026-12-01); a reason, if one is given, is kept in the Audit Trail. Adding a person still needs one.
        List<String> names = jdbc.queryForList("select u.full_name from training_required_people p join app_users u on u.id = p.person_user_id where p.distribution_id = ? and p.person_user_id = ?", String.class, distributionId, personId);
        if (names.isEmpty()) throw new IllegalArgumentException("TRAINING_PARTICIPANT_NOT_ELIGIBLE");
        jdbc.update("delete from training_required_people where distribution_id = ? and person_user_id = ?", distributionId, personId);
        audit(actor, line, List.of(new AuditTrailChangeResponse("Person taken off the list of the people to be trained", names.getFirst(), null)),
                reason == null || reason.isBlank() ? "Person taken off the list" : reason.trim());
        return get(actor, distributionId);
    }

    /** Sends the list to Document Control with a signature. The list must hold somebody; a department whose positions hold nobody has nothing to train. */
    @Transactional
    public Map<String, Object> submit(UserAccount actor, UUID distributionId, String signatureToken) {
        jdbc.queryForList("select id from document_distribution where id = ? for update", distributionId);
        Map<String, Object> line = editable(actor, distributionId);
        if (signatureToken == null || signatureToken.isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        long count = ((Number) line.get("required_count")).longValue();
        if (count == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LIST_EMPTY");
        if (!Boolean.TRUE.equals(line.get("list_pending"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LIST_ALREADY_SENT");
        UUID id = UUID.randomUUID();
        String number = String.valueOf(line.get("document_number"));
        UUID signature = signatures.createEntitySignature(TYPE, id, number + " list of the people to be trained (" + line.get("department_name") + ")", actor, signatureToken, "TRAINING_LIST_SUBMITTED",
                "Training Management: list of the people to be trained sent to Document Control", null, null, null).getId();
        jdbc.update("""
            insert into training_list_submissions(id, distribution_id, people, people_hash, submitted_by, signature_id)
            select ?, ?, coalesce(jsonb_agg(jsonb_build_object('personId', p.person_user_id, 'fullName', u.full_name, 'employeeCode', u.employee_code, 'department', u.department, 'position', u.position,
                                                               'source', p.source, 'reason', p.reason) order by u.full_name), '[]'::jsonb),
                   md5(coalesce(string_agg(p.person_user_id::text, ',' order by p.person_user_id::text), '')), ?, ?
              from training_required_people p join app_users u on u.id = p.person_user_id where p.distribution_id = ?
            """, id, distributionId, actor.getId(), signature, distributionId);
        String comment = "List of " + count + " people to be trained on " + number + " sent to Document Control by " + actor.getFullName() + " (" + line.get("department_name") + ")";
        audit(actor, line, List.of(new AuditTrailChangeResponse("List of the people to be trained sent", null, count + " people")), comment);
        UUID activityId = (UUID) line.get("activity_id");
        if (activityId != null) {
            store.activity(activityId).ifPresent(activity -> store.auditActivity(actor, activity, "TRAINING_LIST_SUBMITTED", null, null, comment));
            if (integration != null) integration.addLateDepartmentSession(activityId, distributionId, actor);
        }
        // Document Control is told: the people who confirm a training, for this department (e-mail and in the application)
        UUID departmentId = (UUID) line.get("assessing_department_id");
        for (UserAccount receiver : recipients.closers(departmentId)) {
            if (receiver.getId().equals(actor.getId())) continue;
            notifier.sendKeyed("TRAINING_REQUIRED_LIST_SUBMITTED", receiver, actor, "Training: people list received",
                    actor.getFullName() + " sent the list of the people of " + line.get("department_name") + " who must be trained on " + number + " (" + count + " people). The list is on the Distribution List of the revision; "
                            + "the approval of the revision can be completed when every department has assessed the impact and sent its list (SOP.0003 5.3.4).",
                    TrainingNotifier.IMPACT_LINE, distributionId, "required-list:" + id + ":" + receiver.getId(), null, null, TrainingVi.of("Đào tạo: đã nhận danh sách người cần đào tạo", actor.getFullName() + " đã gửi danh sách người của " + line.get("department_name") + " phải được đào tạo về " + number + " (" + count + " người). Danh sách nằm ở mục Phân phối của phiên bản; phiên bản được phê duyệt khi mọi bộ phận đã đánh giá tác động và gửi danh sách (SOP.0003 5.3.4)."));
        }
        return get(actor, distributionId);
    }

    private void audit(UserAccount actor, Map<String, Object> line, List<AuditTrailChangeResponse> changes, String comment) {
        if (changes.isEmpty()) return;
        store.auditService().logAs(actor, "DOCUMENT", String.valueOf(line.get("document_number")), (UUID) line.get("document_id"), "TRAINING_REQUIRED_PEOPLE_CHANGED", null, null,
                "Department " + line.get("department_name") + ": " + comment, changes);
    }
}
