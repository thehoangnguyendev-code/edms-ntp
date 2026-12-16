package com.eqms.service.training;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.service.AuditTrailService;
import com.eqms.service.ClamAvScanService;
import com.eqms.service.ElectronicSignatureService;
import com.eqms.service.FileStorageService;
import com.eqms.service.TrainingRevisionHooks.LegacyTraining;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Training evidence of documents imported from paper (decision D-27 and the owner decisions of LEGACY-IMPORT-TRAINING-2026-11-01). A revision that required training has the
 * Training Number written on its paper record (never issued by the system); that number is kept as a read-only historical activity (kind LEGACY) in Training Management, shared by
 * every revision that carries the same number. The evidence is the scan of the paper record (APD.0108 or APD.0117), or a declaration, with a reason, that the paper is lost. There is no
 * second person who verifies it (owner decision, 2026-11-01): the person who imports signs the import (the e-signature of the Legacy Import, with its justification), or, when the
 * evidence is attached later from the queue, signs that; the evidence is filed (status FILED) and read-only, and the training records of the persons named with it are written at once.
 * The queue shows every imported revision with what is still missing, so nothing is forgotten.
 */
@Service
public class TrainingLegacyEvidenceService {
    private static final String TYPE = "TRAINING_LEGACY_EVIDENCE";
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    private final JdbcTemplate jdbc;
    private final TrainingAccess access;
    private final ElectronicSignatureService signatures;
    private final AuditTrailService audit;
    private final FileStorageService files;
    private final ClamAvScanService virusScan;
    private final TrainingNumberService numbers;
    private final TrainingRecipients recipients;
    private final TrainingNotifier notifier;
    @PersistenceContext
    private EntityManager entityManager;

    public TrainingLegacyEvidenceService(JdbcTemplate jdbc, TrainingAccess access, ElectronicSignatureService signatures, AuditTrailService audit,
                                         FileStorageService files, ClamAvScanService virusScan, TrainingNumberService numbers, TrainingRecipients recipients, TrainingNotifier notifier) {
        this.jdbc = jdbc;
        this.access = access;
        this.signatures = signatures;
        this.audit = audit;
        this.files = files;
        this.virusScan = virusScan;
        this.numbers = numbers;
        this.recipients = recipients;
        this.notifier = notifier;
    }

    // ----------------------------------------------------------------------------------------------------------------------------- the queue

    /** Every imported revision that required training, with the state of its evidence. */
    @Transactional(readOnly = true)
    public Map<String, Object> queue(UserAccount actor, String status, String search, String sortBy, String sortDirection, int page, int limit) {
        return queue(actor, status, search, sortBy, sortDirection, page, limit, Map.of());
    }

    @Transactional(readOnly = true)
    public Map<String, Object> queue(UserAccount actor, String status, String search, String sortBy, String sortDirection, int page, int limit, Map<String, String> more) {
        access.require(actor, "training.activity.view", "training.compliance.view", "training.activity.organize");
        List<Object> args = new ArrayList<>();
        StringBuilder where = new StringBuilder(" where r.training_origin = 'LEGACY_IMPORT' and r.requires_training");
        if (!access.allDepartments(actor)) {
            UUID own = access.departmentOf(actor);
            where.append(" and d.department_id = ?");
            args.add(own == null ? new UUID(0, 0) : own);
        }
        if (status != null && !status.isBlank()) {
            switch (status) {
                case "MISSING" -> where.append(" and le.id is null");
                case "FILED", "VERIFIED" -> { where.append(" and le.status = ?"); args.add(status); }
                default -> throw new IllegalArgumentException("TRAINING_STATUS_INVALID");
            }
        }
        if (search != null && !search.isBlank()) {
            String like = "%" + search.trim().toLowerCase(Locale.ROOT).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
            where.append(" and (eqms_fold(d.document_number) like eqms_fold(?) escape '\\' or eqms_fold(d.document_name) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.revision_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(r.training_number,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(le.original_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(su.full_name,'')) like eqms_fold(?) escape '\\' or eqms_fold(coalesce(vu.full_name,'')) like eqms_fold(?) escape '\\')");
            args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like); args.add(like);
        }
        TrainingListFilter extra = new TrainingListFilter().contains(more.get("submittedBy"), "su.full_name").contains(more.get("verifiedBy"), "vu.full_name")
                .dateRange("r.training_completion_date", more.get("completionFrom"), more.get("completionTo"))
                .timeRange("le.submitted_at", more.get("submittedFrom"), more.get("submittedTo")).timeRange("le.verified_at", more.get("verifiedFrom"), more.get("verifiedTo"));
        if (more.get("departmentId") != null && !more.get("departmentId").isBlank()) {
            try {
                extra.raw("d.department_id = ?", UUID.fromString(more.get("departmentId").trim()));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("TRAINING_FILTER_INVALID");
            }
        }
        if ("true".equals(more.get(TrainingWaiting.PARAM))) extra.raw(TrainingWaiting.assigned(TYPE, "le.id"), actor.getId());
        where.append(extra.and());
        args.addAll(extra.args());
        // The evidence of a revision is its own, or the one of the activity it shares with other revisions (one paper number for several SOPs).
        String from = """
             from document_revisions r join documents d on d.id = r.document_id
             left join training_legacy_evidence le on le.status in ('FILED','VERIFIED') and (le.revision_id = r.id or (r.training_activity_id is not null and le.activity_id = r.training_activity_id))
             left join app_users su on su.id = le.submitted_by left join app_users vu on vu.id = le.verified_by
            """;
        Long total = jdbc.queryForObject("select count(*)" + from + where, Long.class, args.toArray());
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        args.add(safeLimit); args.add((safePage - 1) * safeLimit);
        List<Map<String, Object>> rows = TrainingRows.camel(jdbc.queryForList("""
            select r.id as revision_id, d.id as document_id, d.document_number, d.document_name, r.revision_number, r.training_completion_date as completion_date, r.training_number as paper_training_number,
                   r.training_activity_id as activity_id, le.id as evidence_id, le.status as evidence_status, le.not_evidenced, le.not_evidenced_reason, le.original_name, le.content_type,
                   le.submitted_at, le.verified_at, su.full_name as submitted_by_name, vu.full_name as verified_by_name,
                   (select count(*) from training_legacy_people p where p.evidence_id = le.id and p.role = 'TRAINEE') as trainee_count
            """ + from + where + TrainingRows.orderBy(sortBy, sortDirection, Map.ofEntries(Map.entry("document", "d.document_number"), Map.entry("documentName", "d.document_name"),
                Map.entry("revision", "r.revision_number"), Map.entry("completion", "r.training_completion_date"), Map.entry("paperNo", "r.training_number"), Map.entry("evidence", "le.status"),
                Map.entry("detail", "le.original_name"), Map.entry("submittedBy", "su.full_name"), Map.entry("verifiedBy", "vu.full_name"), Map.entry("submittedOn", "le.submitted_at"),
                Map.entry("verifiedOn", "le.verified_at")), "d.document_number, r.revision_number") + " limit ? offset ?", args.toArray()));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", rows);
        long count = total == null ? 0 : total;
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", count, "totalPages", Math.max(1, (count + safeLimit - 1) / safeLimit)));
        result.put("canSubmit", access.has(actor, "training.activity.organize"));
        return result;
    }

    /** What the import form needs to know about a paper Training Number typed by the person: is it new, does it join an activity of another document, is there evidence already. */
    @Transactional(readOnly = true)
    public Map<String, Object> numberInfo(UserAccount actor, String number) {
        access.require(actor, "documents.document.create", "documents.workspace.operate", "training.activity.view", "training.activity.organize");
        Map<String, Object> out = new LinkedHashMap<>();
        String typed = number == null ? "" : number.trim();
        out.put("number", typed);
        out.put("exists", false);
        if (typed.isEmpty()) return out;
        List<Map<String, Object>> rows = jdbc.queryForList("select id, kind, status, revision_id from training_activities where upper(training_number) = upper(?)", typed);
        if (rows.isEmpty()) {
            boolean onRevision = numbers.isUsed(typed);
            out.put("usedElsewhere", onRevision);
            return out;
        }
        Map<String, Object> a = rows.getFirst();
        UUID activityId = (UUID) a.get("id");
        out.put("exists", true);
        out.put("legacy", "LEGACY".equals(a.get("kind")));
        out.put("activityId", activityId);
        Map<String, Object> evidence = openEvidence(activityId, (UUID) a.get("revision_id"));
        out.put("evidenceStatus", evidence == null ? null : evidence.get("status"));
        out.put("traineeCount", evidence == null ? 0 : jdbc.queryForObject("select count(*) from training_legacy_people where evidence_id = ? and role = 'TRAINEE'", Integer.class, evidence.get("id")));
        out.put("documents", TrainingRows.camel(jdbc.queryForList("""
            select d.document_number, d.document_name, r.revision_number from document_revisions r join documents d on d.id = r.document_id
             where r.training_activity_id = ? order by d.document_number, r.revision_number
            """, activityId)));
        return out;
    }

    /**
     * The persons named with the evidence of a historical activity: the persons who were trained on paper and the author, reviewers and approver of the revisions that are users of
     * the system, and whether their training record is written (it is, once the evidence is filed) or was voided afterwards.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> people(UserAccount actor, UUID activityId, int page, int limit) {
        access.require(actor, "training.activity.view", "training.compliance.view", "training.activity.organize");
        Map<String, Object> activity = jdbc.queryForList("select id, kind, organizer_department_id, revision_id from training_activities where id = ?", activityId).stream().findFirst()
                .orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        access.requireScope(actor, (UUID) activity.get("organizer_department_id"));
        if (!"LEGACY".equals(activity.get("kind"))) throw new IllegalArgumentException("TRAINING_LEGACY_NOT_APPLICABLE");
        Map<String, Object> evidence = openEvidence(activityId, (UUID) activity.get("revision_id"));
        int safeLimit = Math.min(Math.max(limit, 1), 100), safePage = Math.max(page, 1);
        List<Map<String, Object>> rows = List.of();
        long total = 0;
        if (evidence != null) {
            Long count = jdbc.queryForObject("select count(*) from training_legacy_people where evidence_id = ?", Long.class, evidence.get("id"));
            total = count == null ? 0 : count;
            rows = TrainingRows.camel(jdbc.queryForList("""
                select p.role, u.id as person_id, u.full_name, u.employee_code, u.department, u.position, d.document_number, rv.revision_number,
                       exists(select 1 from training_records x where x.person_user_id = u.id and x.activity_id = p.activity_id
                                 and (p.revision_id is null or (x.document_number = d.document_number and x.document_revision = rv.revision_number))
                                 and not exists (select 1 from training_record_voids v where v.record_id = x.id)) as record_written,
                       exists(select 1 from training_records x join training_record_voids v on v.record_id = x.id where x.person_user_id = u.id and x.activity_id = p.activity_id
                                 and (p.revision_id is null or (x.document_number = d.document_number and x.document_revision = rv.revision_number))) as record_voided
                  from training_legacy_people p join app_users u on u.id = p.person_user_id
                  left join document_revisions rv on rv.id = p.revision_id left join documents d on d.id = rv.document_id
                 where p.evidence_id = ? order by p.role desc, u.full_name, d.document_number limit ? offset ?
                """, evidence.get("id"), safeLimit, (safePage - 1) * safeLimit));
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("data", rows);
        result.put("evidenceStatus", evidence == null ? null : evidence.get("status"));
        result.put("pagination", Map.of("page", safePage, "limit", safeLimit, "total", total, "totalPages", Math.max(1, (total + safeLimit - 1) / safeLimit)));
        return result;
    }

    // ----------------------------------------------------------------------------------------------------------------------------- import (Document Control calls these)

    /** A problem with the paper training entered for a revision of an import, in words for the person, or null. Nothing is written. */
    @Transactional(readOnly = true)
    public String problem(UserAccount actor, DocumentRecord document, String revisionNumber, LegacyTraining entry) {
        String where = "Revision " + revisionNumber + ": ";
        if (entry == null) return where + "the paper training record (scan, or a declaration that it is lost) is required for a document that requires training.";
        String number = entry.paperTrainingNumber() == null ? "" : entry.paperTrainingNumber().trim();
        boolean hasTrainees = entry.traineeIds() != null && !entry.traineeIds().isEmpty();
        Map<String, Object> existing = number.isEmpty() ? null : jdbc.queryForList("select id, kind, revision_id from training_activities where upper(training_number) = upper(?)", number).stream().findFirst().orElse(null);
        if (!number.isEmpty()) {
            if (existing != null && !"LEGACY".equals(existing.get("kind"))) return where + "Training Number " + number + " was issued by Training Management; the number of a paper record cannot be the same.";
            if (existing == null && numbers.isUsed(number)) return where + "Training Number " + number + " is already used by another record.";
        }
        boolean joinsEvidence = existing != null && openEvidence((UUID) existing.get("id"), (UUID) existing.get("revision_id")) != null;
        boolean hasPaperDetails = notBlank(entry.topic()) || notBlank(entry.trainer()) || notBlank(entry.method());
        if (joinsEvidence) {
            if (entry.scan() != null || entry.notEvidenced() || hasTrainees || hasPaperDetails) return where + "Training Number " + number + " already has its evidence, its trainees and its topic (shared with another document); do not enter them again.";
            return null;
        }
        if (hasTrainees && number.isEmpty()) return where + "the persons who were trained can only be entered together with the Training Number of the paper record.";
        if (hasPaperDetails && number.isEmpty()) return where + "the Training Topic, the Trainer and the Mode of the paper record can only be entered together with its Training Number.";
        if (entry.method() != null && !entry.method().isBlank() && !List.of("SELF_READING", "CLASSROOM", "HYBRID", "PRACTICAL").contains(entry.method())) return where + "the Mode is not one of Self-reading, Classroom, Hybrid or Practical training.";
        if (notBlank(entry.topic()) && entry.topic().trim().length() > 1000) return where + "the Training Topic is longer than 1000 characters.";
        if (notBlank(entry.trainer()) && entry.trainer().trim().length() > 255) return where + "the Trainer is longer than 255 characters.";
        if (!access.has(actor, "training.activity.organize")) {
            return where + "you need the Training permission to organize to attach the training evidence.";
        }
        if (entry.notEvidenced()) {
            if (entry.reason() == null || entry.reason().isBlank()) return where + "say why there is no evidence of the paper training.";
            if (entry.scan() != null || hasTrainees) return where + "a declaration that the paper is lost cannot come with a scan or with trainees.";
        } else {
            if (entry.scan() == null || entry.scan().isEmpty()) return where + "attach the scan of the paper training record (APD.0108 or APD.0117), or declare that it is lost.";
            if (entry.scan().getSize() > MAX_BYTES) return where + "the scan is larger than 20 MB.";
            byte[] bytes;
            try {
                bytes = entry.scan().getBytes();
            } catch (IOException e) {
                return where + "the scan could not be read.";
            }
            if (!"application/pdf".equals(detect(bytes))) return where + "the scan must be a PDF file.";
            if (!virusScan.scan(bytes).clean()) return where + "the scan was rejected by the virus check.";
        }
        if (!number.isEmpty() && !entry.notEvidenced()) {
            if (!notBlank(entry.topic())) return where + "enter the Training Topic of the paper record.";
            if (!notBlank(entry.trainer())) return where + "enter the Trainer of the paper record.";
            if (!notBlank(entry.method())) return where + "choose the Mode of the paper training.";
        }
        if (entry.paperTrainees() != null) {
            for (com.eqms.service.TrainingRevisionHooks.PaperTrainee paper : entry.paperTrainees()) {
                if (paper == null || paper.fullName() == null || paper.fullName().isBlank()) return where + "a person without an account needs a name.";
                if (paper.departmentId() == null) return where + "a person without an account needs a department.";
                Integer found = jdbc.queryForObject("select count(*) from departments where id = ?", Integer.class, paper.departmentId());
                if (found == null || found == 0) return where + "the department of a person without an account is not in the system.";
            }
            if (!entry.paperTrainees().isEmpty() && number.isEmpty()) return where + "the persons who were trained can only be entered together with the Training Number of the paper record.";
        }
        if (hasTrainees) {
            for (UUID id : entry.traineeIds()) {
                Integer found = jdbc.queryForObject("select count(*) from app_users where id = ?", Integer.class, id);
                if (found == null || found == 0) return where + "a person chosen as trained is not a user of the system.";
            }
        }
        return null;
    }

    /** The revisions were created: keeps each paper number as a historical activity, files the evidence, names the persons, and tells the department. */
    @Transactional
    public void imported(UserAccount actor, DocumentRecord document, List<DocumentRevisionRecord> revisions, List<LegacyTraining> entries) {
        entityManager.flush();
        UUID departmentId = document.getDepartment() == null ? null : document.getDepartment().getId();
        List<String> done = new ArrayList<>();
        for (int i = 0; i < revisions.size(); i++) {
            LegacyTraining entry = i < entries.size() ? entries.get(i) : null;
            DocumentRevisionRecord revision = revisions.get(i);
            if (entry == null) {
                recordDistribution(actor, document, revision, null, "", List.of());
                continue;
            }
            Map<String, Object> r = revision(revision.getId());
            String number = entry.paperTrainingNumber() == null ? "" : entry.paperTrainingNumber().trim();
            UUID activityId = number.isEmpty() ? null : ensureActivity(actor, r, entry);
            if (activityId != null) {
                revision.setTrainingActivityId(activityId);
                revision.setTrainingMode("INTEGRATED");
            }
            // the Distribution List of the revision, from what the paper record says (SOP.0001 5.3.1 step 5; owner decision 2026-11-29)
            recordDistribution(actor, document, revision, activityId, number, entry.traineeIds() == null ? List.of() : entry.traineeIds(), entry.paperTrainees(), !number.isEmpty() || entry.notEvidenced());
            Map<String, Object> shared = activityId == null ? null : openEvidence(activityId, leadRevision(activityId));
            List<UUID> signatories = entry.signatoryIds() == null ? List.of() : entry.signatoryIds();
            if (shared != null) {
                addPeople(actor, (UUID) shared.get("id"), activityId, revision.getId(), "SIGNATORY", signatories);
                writeRecords((UUID) shared.get("id"), revision.getId());
                done.add(document.getDocumentNumber() + " Rev " + revision.getRevisionNumber() + " (evidence of " + number + " already filed)");
                continue;
            }
            UUID evidenceId = createEvidence(actor, r, activityId, entry.scan(), entry.notEvidenced(), entry.reason(), entry.traineeIds() == null ? List.of() : entry.traineeIds(), null);
            if (activityId != null) {
                addPeople(actor, evidenceId, activityId, revision.getId(), "SIGNATORY", signatories);
                // The persons are taken to have been trained from the day the import is signed: their records are written now.
                writeRecords(evidenceId, null);
            }
            done.add(document.getDocumentNumber() + " Rev " + revision.getRevisionNumber());
        }
        if (!done.isEmpty()) tellDepartment(actor, document, departmentId, done);
    }

    /**
     * The Distribution List of a revision imported from paper, made from the paper training record: the department of the document, and the department of each person named on the record (the record
     * names the person, the employee ID and the department). A department with trained people is recorded as assessed with the people it trained (the list is the one on the paper, filed as sent);
     * the department of the document with nobody trained, and every revision without a paper training record, is recorded as "no training". The person who imports signs the import, which is the
     * signature of these records. Safe to call twice: a line, an assessment or a list that exists is left as it is.
     */
    private void recordDistribution(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision, UUID activityId, String number, List<UUID> trainees) {
        recordDistribution(actor, document, revision, activityId, number, trainees, List.of(), !trainees.isEmpty());
    }

    private void recordDistribution(UserAccount actor, DocumentRecord document, DocumentRevisionRecord revision, UUID activityId, String number, List<UUID> trainees,
                                    List<com.eqms.service.TrainingRevisionHooks.PaperTrainee> paperTrainees, boolean held) {
        if (document == null || revision == null || revision.getId() == null || document.isTemplate()) return;
        UUID owner = document.getDepartment() == null ? null : document.getDepartment().getId();
        Map<UUID, List<UUID>> byDepartment = new LinkedHashMap<>();
        if (owner != null) byDepartment.put(owner, new ArrayList<>());
        for (UUID person : trainees) {
            List<UUID> own = jdbc.queryForList("select department_id from app_users where id = ? and department_id is not null", UUID.class, person);
            UUID department = own.isEmpty() ? owner : own.getFirst();
            if (department != null) byDepartment.computeIfAbsent(department, k -> new ArrayList<>()).add(person);
        }
        // people named on the paper who have no account: kept with the revision and their department, no personal record
        Map<UUID, Integer> withoutAccount = new LinkedHashMap<>();
        for (com.eqms.service.TrainingRevisionHooks.PaperTrainee paper : paperTrainees == null ? List.<com.eqms.service.TrainingRevisionHooks.PaperTrainee>of() : paperTrainees) {
            if (paper == null || paper.fullName() == null || paper.fullName().isBlank() || paper.departmentId() == null) continue;
            int added = jdbc.update("insert into training_legacy_trainees(id, revision_id, department_id, full_name, employee_code, created_by) values (gen_random_uuid(), ?, ?, ?, ?, ?) on conflict do nothing",
                    revision.getId(), paper.departmentId(), paper.fullName().trim(), blankToNull(paper.employeeCode()), actor.getId());
            byDepartment.computeIfAbsent(paper.departmentId(), k -> new ArrayList<>());
            if (added > 0) withoutAccount.merge(paper.departmentId(), 1, Integer::sum);
        }
        for (Map.Entry<UUID, List<UUID>> entry : byDepartment.entrySet()) {
            UUID department = entry.getKey();
            List<UUID> people = entry.getValue();
            Integer paperOnly = jdbc.queryForObject("select count(*) from training_legacy_trainees where revision_id = ? and department_id = ?", Integer.class, revision.getId(), department);
            // training was held for the revision: the department of the document is covered even when the paper names nobody (the paper record is lost)
            boolean trained = !people.isEmpty() || (paperOnly != null && paperOnly > 0) || (held && department.equals(owner));
            List<UUID> lines = jdbc.queryForList("select id from document_distribution where revision_id = ? and department_id = ?", UUID.class, revision.getId(), department);
            UUID line;
            if (lines.isEmpty()) {
                line = UUID.randomUUID();
                jdbc.update("insert into document_distribution(id, document_id, revision_id, department_id, locked, added_by, added_reason) values (?,?,?,?,?,?,?)",
                        line, document.getId(), revision.getId(), department, department.equals(owner), actor.getId(), "Imported from the paper record");
            } else {
                line = lines.getFirst();
            }
            // the assessments are never changed: a later record that says "training" supersedes an earlier "no training" (the screen reads the newest)
            List<String> latest = jdbc.queryForList("select outcome from training_impact_assessments where distribution_id = ? order by assessed_at desc limit 1", String.class, line);
            if ((latest.isEmpty() && !trained) || (trained && (latest.isEmpty() || "NO_TRAINING_IMPACT".equals(latest.getFirst())))) {
                jdbc.update("insert into training_impact_assessments(id, activity_id, outcome, reason, positions, assessed_by, department_id, distribution_id) values (?,?,?,?,'[]'::jsonb,?,?,?)",
                        UUID.randomUUID(), trained ? activityId : null, trained ? "MATRIX_ALREADY_COVERS" : "NO_TRAINING_IMPACT",
                        trained ? "Imported from the paper training record" + (number == null || number.isBlank() ? "" : " " + number.trim()) : "Imported from paper: no training on record for this department",
                        actor.getId(), department, line);
            }
            for (UUID person : new java.util.LinkedHashSet<>(people)) {
                jdbc.update("insert into training_required_people(id, distribution_id, person_user_id, source, reason, created_by) values (gen_random_uuid(), ?, ?, 'ADDED', 'Named on the paper training record', ?) on conflict (distribution_id, person_user_id) do nothing",
                        line, person, actor.getId());
            }
            if (trained) {
                // the list the department "sent": the people of the paper, with and without an account; a new submission when the list changed
                String hash = jdbc.queryForObject("select md5(coalesce(string_agg(person_user_id::text, ',' order by person_user_id::text), '')) from training_required_people where distribution_id = ?", String.class, line);
                List<String> sent = jdbc.queryForList("select people_hash from training_list_submissions where distribution_id = ? order by submitted_at desc limit 1", String.class, line);
                Integer submittedPaperOnly = jdbc.queryForObject("select count(*) from training_list_submissions s cross join lateral jsonb_array_elements(s.people) e where s.id = (select x.id from training_list_submissions x where x.distribution_id = ? order by x.submitted_at desc limit 1) and e->>'source' = 'PAPER_NO_ACCOUNT'", Integer.class, line);
                if (sent.isEmpty() || !hash.equals(sent.getFirst()) || (submittedPaperOnly != null && !submittedPaperOnly.equals(paperOnly))) {
                    jdbc.update("""
                        insert into training_list_submissions(id, distribution_id, people, people_hash, submitted_by)
                        select gen_random_uuid(), ?, coalesce(jsonb_agg(q.x order by q.x->>'fullName'), '[]'::jsonb), ?, ?
                          from (
                            select jsonb_build_object('personId', p.person_user_id, 'fullName', u.full_name, 'employeeCode', u.employee_code, 'department', u.department, 'position', u.position, 'source', p.source, 'reason', p.reason) as x
                              from training_required_people p join app_users u on u.id = p.person_user_id where p.distribution_id = ?
                            union all
                            select jsonb_build_object('personId', null, 'fullName', t.full_name, 'employeeCode', t.employee_code, 'department', d.name, 'position', null, 'source', 'PAPER_NO_ACCOUNT', 'reason', 'Named on the paper training record (no account)')
                              from training_legacy_trainees t join departments d on d.id = t.department_id where t.revision_id = ? and t.department_id = ?
                          ) q
                        """, line, hash, actor.getId(), line, revision.getId(), department);
                }
            }
        }
    }

    private void tellDepartment(UserAccount actor, DocumentRecord document, UUID departmentId, List<String> done) {
        for (UserAccount head : recipients.holders("training.document_impact.manage", departmentId)) {
            if (head.getId().equals(actor.getId())) continue;
            notifier.sendKeyed("TRAINING_LEGACY_IMPORTED", head, actor, "Training: paper import",
                    document.getDocumentNumber() + " was imported from paper (" + String.join(", ", done) + "). Check which positions must be trained on it and the training matrix.",
                    TYPE, document.getId(), "legacy-import:" + document.getId() + ":" + head.getId(), null, null, TrainingVi.of("Đào tạo: tài liệu nhập từ giấy", document.getDocumentNumber() + " đã được nhập từ hồ sơ giấy (" + String.join(", ", done).replace(" Rev ", " phiên bản ").replace("(evidence of ", "(đã có hồ sơ của ").replace(" already filed)", ")") + "). Đề nghị kiểm tra vị trí nào phải được đào tạo và ma trận đào tạo."));
        }
    }

    // ----------------------------------------------------------------------------------------------------------------------------- the queue actions

    /**
     * Attaches, from the queue, the scan of the paper training record of a revision imported earlier without it, or declares that there is none (with a reason), and names the persons
     * trained. The person who attaches it signs (there is no second person to verify): the evidence is filed and the training records of the persons are written at once.
     */
    @Transactional
    public Map<String, Object> submit(UserAccount actor, UUID revisionId, MultipartFile file, boolean notEvidenced, String reason, List<UUID> traineeIds, String signatureToken) {
        Map<String, Object> r = revision(revisionId);
        access.require(actor, "training.activity.organize");
        access.requireScope(actor, (UUID) r.get("department_id"));
        if (signatureToken == null || signatureToken.isBlank()) throw new IllegalArgumentException("TRAINING_SIGNATURE_REQUIRED");
        UUID activityId = (UUID) r.get("training_activity_id");
        if (activityId == null && r.get("training_number") != null && !String.valueOf(r.get("training_number")).isBlank()) activityId = ensureActivity(actor, r, null);
        if (openEvidence(activityId, revisionId) != null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LEGACY_EVIDENCE_EXISTS");
        List<UUID> trainees = traineeIds == null ? List.of() : traineeIds;
        if (!trainees.isEmpty() && (activityId == null || notEvidenced)) throw new IllegalArgumentException("TRAINING_LEGACY_TRAINEES_NEED_NUMBER");
        UUID evidenceId = createEvidence(actor, r, activityId, file, notEvidenced, reason, trainees, signatureToken);
        // the paper record found later says who was trained: the Distribution List of the revision is made from it now (SOP.0001 5.3.1, SOP.0003 5.3.4)
        DocumentRevisionRecord lateRevision = entityManager.find(DocumentRevisionRecord.class, revisionId);
        if (lateRevision != null && !trainees.isEmpty()) recordDistribution(actor, lateRevision.getDocument(), lateRevision, activityId, r.get("training_number") == null ? "" : String.valueOf(r.get("training_number")), trainees);
        if (activityId != null) writeRecords(evidenceId, null);
        return queueRow(actor, revisionId);
    }

    @Transactional
    public Map<String, Object> download(UserAccount actor, UUID evidenceId) {
        return read(actor, evidenceId, "TRAINING_LEGACY_EVIDENCE_DOWNLOADED", "Downloaded");
    }

    /** Opens the scan in the viewer of the page: the same checks and integrity test as a download, written to the audit trail as a view. */
    @Transactional
    public Map<String, Object> view(UserAccount actor, UUID evidenceId) {
        return read(actor, evidenceId, "TRAINING_LEGACY_EVIDENCE_VIEWED", "Viewed");
    }

    private Map<String, Object> read(UserAccount actor, UUID evidenceId, String auditAction, String auditComment) {
        Map<String, Object> e = jdbc.queryForList("select * from training_legacy_evidence where id=?", evidenceId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        Map<String, Object> r = revision((UUID) e.get("revision_id"));
        access.require(actor, "training.activity.view", "training.compliance.view", "training.activity.organize");
        access.requireScope(actor, (UUID) r.get("department_id"));
        if (e.get("stored_path") == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_LEGACY_NO_FILE");
        try {
            byte[] bytes = files.readReportArtifact(String.valueOf(e.get("provider")), String.valueOf(e.get("stored_path")));
            if (!sha256(bytes).equals(e.get("sha256"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "TRAINING_FILE_INTEGRITY_FAILED");
            audit.logAs(actor, TYPE, auditCode(r), evidenceId, auditAction, null, null, auditComment);
            return Map.of("bytes", bytes, "contentType", String.valueOf(e.get("content_type")), "name", String.valueOf(e.get("original_name")));
        } catch (IOException ex) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "TRAINING_FILE_UNAVAILABLE");
        }
    }

    // ----------------------------------------------------------------------------------------------------------------------------- the activity, the evidence, the persons

    /** The historical activity of a paper Training Number: found when another revision already carries the number, made otherwise; the revision is linked to it. */
    private UUID ensureActivity(UserAccount actor, Map<String, Object> r, LegacyTraining paper) {
        String number = String.valueOf(r.get("training_number")).trim();
        List<Map<String, Object>> existing = jdbc.queryForList("select id, kind from training_activities where upper(training_number) = upper(?)", number);
        UUID id;
        if (existing.isEmpty()) {
            id = UUID.randomUUID();
            java.sql.Date completion = (java.sql.Date) r.get("training_completion_date");
            // The year and the serial of the activity are the ones of its number (the log of the Training Numbers is by the year of the number: TRN/DC/YY-XXX); a number of another form
            // has no year in it, so the day of the paper training gives it.
            Integer numberYear = yearOf(number);
            int year = numberYear != null ? numberYear : completion == null ? LocalDate.now(TrainingNumberService.ZONE).getYear() : completion.toLocalDate().getYear();
            int serial = serialOf(number);
            jdbc.update("""
                insert into training_activities(id, training_number, base_number, organizer_department_id, year, serial, kind, status, document_id, revision_id, revision_number, document_number,
                                                document_name, completed_on, remarks, created_by, paper_topic, paper_trainer, paper_method)
                values (?,?,?,?,?,?,'LEGACY','COMPLETED',?,?,?,?,?,?,?,?,?,?,?)
                """, id, number, number, r.get("department_id"), year, serial, r.get("document_id"), r.get("id"), r.get("revision_number"), r.get("document_number"), r.get("document_name"),
                    completion, "Paper training imported with the document (Legacy Import)", actor.getId(),
                    paper == null ? null : blankToNull(paper.topic()), paper == null ? null : blankToNull(paper.trainer()), paper == null ? null : blankToNull(paper.method()));
            numbers.reserveFromPaper(number);
            audit.logAs(actor, "TRAINING_ACTIVITY", number, id, "TRAINING_LEGACY_ACTIVITY_CREATED", null, "COMPLETED", "Paper Training Number " + number + " of " + r.get("document_number") + " Rev " + r.get("revision_number"),
                java.util.List.of(com.eqms.util.AuditChanges.of("Paper Training Number",null,number), com.eqms.util.AuditChanges.of("Document",null,r.get("document_number")), com.eqms.util.AuditChanges.of("Revision",null,r.get("revision_number"))));
        } else {
            if (!"LEGACY".equals(existing.getFirst().get("kind"))) throw new IllegalArgumentException("TRAINING_LEGACY_NUMBER_IN_USE");
            id = (UUID) existing.getFirst().get("id");
        }
        jdbc.update("update document_revisions set training_activity_id = ?, training_mode = 'INTEGRATED' where id = ?", id, r.get("id"));
        return id;
    }

    private static boolean notBlank(String text) {
        return text != null && !text.isBlank();
    }

    private static String blankToNull(String text) {
        return notBlank(text) ? text.trim() : null;
    }

    private static final java.util.regex.Pattern YEAR_OF_NUMBER = java.util.regex.Pattern.compile("(?i)^TRN/[A-Z0-9]{1,40}/([0-9]{2})-[0-9]{1,6}$");

    /** The year written in a Training Number of the form of the system (TRN/DC/YY-XXX), or null. */
    static Integer yearOf(String number) {
        java.util.regex.Matcher m = YEAR_OF_NUMBER.matcher(number == null ? "" : number.trim());
        return m.matches() ? 2000 + Integer.parseInt(m.group(1)) : null;
    }

    private static int serialOf(String number) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("-([0-9]{1,6})$").matcher(number);
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    private UUID leadRevision(UUID activityId) {
        return jdbc.queryForList("select revision_id from training_activities where id = ?", UUID.class, activityId).stream().findFirst().orElse(null);
    }

    /** The evidence of an activity that is on file (submitted or verified), whether it was filed for the activity or for its lead revision before the activity existed. */
    private Map<String, Object> openEvidence(UUID activityId, UUID revisionId) {
        return jdbc.queryForList("""
            select id, status from training_legacy_evidence
             where status in ('FILED','VERIFIED') and ((?::uuid is not null and activity_id = ?::uuid) or (?::uuid is not null and revision_id = ?::uuid))
             order by submitted_at desc limit 1
            """, activityId, activityId, revisionId, revisionId).stream().findFirst().orElse(null);
    }

    private UUID createEvidence(UserAccount actor, Map<String, Object> r, UUID activityId, MultipartFile file, boolean notEvidenced, String reason, List<UUID> trainees, String signatureToken) {
        UUID revisionId = (UUID) r.get("id");
        UUID id = UUID.randomUUID();
        // Attached later from the queue: the person signs it. Attached by the import: the e-signature of the import (with its justification) is the signature.
        UUID signatureId = signatureToken == null ? null : signatures.createEntitySignature(TYPE, id, label(r), actor, signatureToken, "TRAINING_LEGACY_FILED",
                "Training Management: legacy training evidence filed", null, null, null).getId();
        if (notEvidenced) {
            if (reason == null || reason.isBlank()) throw new IllegalArgumentException("TRAINING_REASON_REQUIRED");
            jdbc.update("insert into training_legacy_evidence(id, revision_id, activity_id, document_number, revision_number, document_name, completion_date, paper_training_number, not_evidenced, not_evidenced_reason, submitted_by, status, signature_id) values (?,?,?,?,?,?,?,?,true,?,?,'FILED',?)",
                    id, revisionId, activityId, r.get("document_number"), r.get("revision_number"), r.get("document_name"), r.get("training_completion_date"), r.get("training_number"), reason.trim(), actor.getId(), signatureId);
        } else {
            if (file == null || file.isEmpty() || file.getSize() > MAX_BYTES) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
            byte[] bytes;
            try { bytes = file.getBytes(); } catch (IOException e) { throw new IllegalArgumentException("TRAINING_FILE_REJECTED"); }
            String type = detect(bytes);
            if (!"application/pdf".equals(type) || !virusScan.scan(bytes).clean()) throw new IllegalArgumentException("TRAINING_FILE_REJECTED");
            String original = file.getOriginalFilename() == null ? "scan" : file.getOriginalFilename().replace('\\', '/');
            original = original.substring(original.lastIndexOf('/') + 1).replaceAll("[\\p{Cntrl}]", "");
            FileStorageService.StorageWriteResult stored;
            try {
                stored = files.storeReportArtifact("training/legacy-evidence/" + revisionId + "/" + id + ".pdf", new ByteArrayInputStream(bytes), type);
            } catch (IOException e) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "TRAINING_FILE_UNAVAILABLE");
            }
            cleanUpIfNotCommitted(stored.storedPath());
            jdbc.update("""
                insert into training_legacy_evidence(id, revision_id, activity_id, document_number, revision_number, document_name, completion_date, paper_training_number, original_name, provider, stored_path, content_type, size_bytes, sha256, submitted_by, status, signature_id)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'FILED',?)
                """, id, revisionId, activityId, r.get("document_number"), r.get("revision_number"), r.get("document_name"), r.get("training_completion_date"), r.get("training_number"),
                    original.length() > 255 ? original.substring(0, 255) : original, stored.provider(), stored.storedPath(), type, bytes.length, sha256(bytes), actor.getId(), signatureId);
        }
        if (activityId != null) addPeople(actor, id, activityId, null, "TRAINEE", trainees);
        audit.logAs(actor, TYPE, auditCode(r), id, "TRAINING_LEGACY_EVIDENCE_FILED", null, "FILED",
                (notEvidenced ? "Declared without evidence: " + reason.trim() : "Scan of the paper record attached") + (trainees.isEmpty() ? "" : "; " + trainees.size() + " trainee(s) named"),
                com.eqms.util.AuditChanges.with("Reason", notEvidenced ? reason : null, com.eqms.util.AuditChanges.of("Evidence",null,notEvidenced ? "Declared without evidence" : "Scan of the paper record attached"), com.eqms.util.AuditChanges.of("Trainees Named",null,trainees.size())));
        return id;
    }

    /**
     * The scan is written to the store at once, but the evidence row belongs to a transaction that can still roll back (the import is all or nothing). When it does, the scan has no row that
     * points to it. The store is locked (Object Lock), so it cannot be removed: asking to remove it makes the storage service write the blocked deletion down for the reconciliation, which is
     * the only way such an object is ever found again.
     */
    void cleanUpIfNotCommitted(String storedPath) {
        if (!TransactionSynchronizationManager.isActualTransactionActive()) return;
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == TransactionSynchronization.STATUS_COMMITTED) return;
                try {
                    files.deleteReportArtifact(storedPath);
                } catch (Exception blocked) {
                    // locked by retention: the storage service has recorded it (DELETE_BLOCKED_BY_RETENTION)
                }
            }
        });
    }

    private void addPeople(UserAccount actor, UUID evidenceId, UUID activityId, UUID revisionId, String role, List<UUID> persons) {
        for (UUID person : persons) {
            jdbc.update("insert into training_legacy_people(id, evidence_id, activity_id, revision_id, person_user_id, role, created_by) select ?,?,?,?,u.id,?,? from app_users u where u.id = ? on conflict do nothing",
                    UUID.randomUUID(), evidenceId, activityId, revisionId, role, actor.getId(), person);
        }
    }

    /**
     * Writes the training records of the persons named with a verified evidence: a record for each trainee and each revision that shares the activity, and the initial record (D-45) of
     * the author, reviewers and approver of a revision that are users of the system (method SIGNATORY, source LEGACY_IMPORT: the unique index of the native initial record allows one
     * for each person and activity, and a number shared by several documents needs one for each document). {@code onlyRevision} limits it to one revision (a revision that joined
     * the activity later). A person who already has the record of the document and revision is skipped, so verifying again changes nothing.
     */
    private int writeRecords(UUID evidenceId, UUID onlyRevision) {
        int trainees = jdbc.update("""
            insert into training_records(id, person_user_id, activity_id, training_number, topic_text, document_number, document_revision, completed_on, method, result, source,
                                         employee_code, full_name, department, position, content_sha256)
            select gen_random_uuid(), u.id, a.id, a.training_number, coalesce(nullif(btrim(a.paper_topic), ''), d.document_name), d.document_number, r.revision_number, r.training_completion_date, 'PAPER', 'ATTENDED', 'LEGACY_IMPORT',
                   u.employee_code, u.full_name, u.department, u.position,
                   encode(sha256(convert_to(a.training_number || '|' || u.id || '|' || d.document_number || '|' || r.revision_number || '|' || r.training_completion_date || '|LEGACY_IMPORT', 'UTF8')), 'hex')
              from training_legacy_people p join training_activities a on a.id = p.activity_id join document_revisions r on r.training_activity_id = a.id
              join documents d on d.id = r.document_id join app_users u on u.id = p.person_user_id
             where p.evidence_id = ? and p.role = 'TRAINEE' and r.training_completion_date is not null and (?::uuid is null or r.id = ?::uuid)
               and not exists (select 1 from training_records x where x.person_user_id = u.id and x.activity_id = a.id and x.document_number = d.document_number
                               and x.document_revision = r.revision_number and x.source = 'LEGACY_IMPORT')
            """, evidenceId, onlyRevision, onlyRevision);
        int signatories = jdbc.update("""
            insert into training_records(id, person_user_id, activity_id, training_number, topic_text, document_number, document_revision, completed_on, method, result, source,
                                         employee_code, full_name, department, position, content_sha256)
            select gen_random_uuid(), u.id, a.id, a.training_number, coalesce(nullif(btrim(a.paper_topic), ''), d.document_name), d.document_number, r.revision_number, r.training_completion_date, 'SIGNATORY', 'READ', 'LEGACY_IMPORT',
                   u.employee_code, u.full_name, u.department, u.position,
                   encode(sha256(convert_to(a.training_number || '|' || u.id || '|' || d.document_number || '|' || r.revision_number || '|' || r.training_completion_date || '|LEGACY_SIGNATORY', 'UTF8')), 'hex')
              from training_legacy_people p join training_activities a on a.id = p.activity_id join document_revisions r on r.id = p.revision_id
              join documents d on d.id = r.document_id join app_users u on u.id = p.person_user_id
             where p.evidence_id = ? and p.role = 'SIGNATORY' and r.training_completion_date is not null and (?::uuid is null or r.id = ?::uuid)
               and not exists (select 1 from training_records x where x.person_user_id = u.id and x.activity_id = a.id and x.document_number = d.document_number
                               and x.document_revision = r.revision_number and x.source = 'LEGACY_IMPORT')
            """, evidenceId, onlyRevision, onlyRevision);
        return trainees + signatories;
    }

    // ----------------------------------------------------------------------------------------------------------------------------- helpers

    private Map<String, Object> queueRow(UserAccount actor, UUID revisionId) {
        Map<String, Object> page = queue(actor, null, null, null, null, 1, 100);
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> rows = (List<Map<String, Object>>) page.get("data");
        return rows.stream().filter(x -> revisionId.equals(x.get("revisionId"))).findFirst().orElse(Map.of());
    }

    private Map<String, Object> revision(UUID revisionId) {
        Map<String, Object> r = jdbc.queryForList("""
            select r.id, r.revision_number, r.training_completion_date, r.training_number, r.training_origin, r.requires_training, r.training_activity_id,
                   d.id as document_id, d.document_number, d.document_name, d.department_id
              from document_revisions r join documents d on d.id = r.document_id where r.id=?
            """, revisionId).stream().findFirst().orElseThrow(() -> new SecurityException(TrainingAccess.DENIED));
        if (!"LEGACY_IMPORT".equals(r.get("training_origin")) || !Boolean.TRUE.equals(r.get("requires_training"))) throw new IllegalArgumentException("TRAINING_LEGACY_NOT_APPLICABLE");
        return r;
    }

    /** What the Audit Trail names a piece of legacy evidence by: the paper Training Number and the Document Number (AUDIT-OBJECT-REGISTRY-2026-11-17). */
    private static String auditCode(Map<String, Object> r) {
        Object training = r.get("paper_training_number");
        String document = r.get("document_number") + " Rev " + r.get("revision_number");
        return training == null || String.valueOf(training).isBlank() ? document : training + " / " + document;
    }

    private static String label(Map<String, Object> r) {
        return "Legacy training evidence " + r.get("document_number") + " Rev " + r.get("revision_number");
    }

    static String detect(byte[] b) {
        if (b.length > 5 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        if (b.length > 8 && (b[0] & 0xFF) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        if (b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF) return "image/jpeg";
        return null;
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
