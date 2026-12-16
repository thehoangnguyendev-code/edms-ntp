package com.eqms.service.training;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.service.TrainingRevisionHooks;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Training's side of the door with Document Control (SDS-TR-001 section 6). Nobody ticks "Requires Training" any more (DEC-TRAINING-2026-11-28): the departments of the Distribution List of a
 * document assess its impact on the training matrix, and when one of them needs training an activity with a Training Number is made for the document (SOP.0003 5.1.4: a number is issued
 * before a training activity, not for a document that needs none) and bound to its revision. The approval of the revision cannot be completed before every department has assessed and
 * sent its list; then the revision passes to Pending Training, the activity opens with its due date and a session for each department that needs training, with the people that department
 * sent; when the training is complete Document Control may let "Complete Training" through. Everything runs inside the transaction of the call, so a failure rolls both back.
 */
@Service
public class TrainingDocumentIntegrationService implements TrainingRevisionHooks {
    /** The people who prepare the training room are told when a training that held one is cancelled; absent in a unit test. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrainingVenueNotices venueNotices;

    public static final String MODE_INTEGRATED = "INTEGRATED";
    public static final String MODE_MANUAL = "MANUAL";
    /**
     * A revision of a related document that needs no training of its own and was published with the document whose training covered it (DEC-TRAINING-2026-11-24-8): it carries the Training
     * Number, the day and the link of that training as evidence, and nothing is asked of it (no Complete Training, no activity of its own).
     */
    public static final String MODE_COVERED = "COVERED";
    public static final String ORIGIN_LEGACY = "LEGACY_IMPORT";

    /** The statuses of a revision that is approved (Pending Training and after): the activity of a group opens when every revision of the group is there. */
    private static final Set<String> APPROVED = Set.of("PENDING_TRAINING", "READY_FOR_PUBLISHING", "EFFECTIVE");
    private static final Set<String> ENDED = Set.of("CLOSED_CANCELLED", "OBSOLETED");

    private final JdbcTemplate jdbc;
    private final TrainingStore store;
    private final TrainingNumberService numbers;
    private final TrainingSettingsService settings;
    @PersistenceContext
    private EntityManager entityManager;
    /** The departments that must assess the impact of the document, and the e-mails that tell them (owner decision 2026-11-28). Absent in a unit test: then nothing is sent. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingImpactService impacts;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TrainingImpactNotices impactNotices;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.DocumentDistributionService distribution;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.PermissionEvaluationService permissions;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.auth.CurrentUserService currentUsers;
    /** The stages a Document Type skips (owner decision 2026-11-30): a type that skips the training has no Distribution List, no notice and no activity. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.eqms.service.DocumentTypeFlow documentTypeFlow;

    private boolean skipsTraining(DocumentRecord document) {
        return documentTypeFlow != null && documentTypeFlow.skipTraining(document);
    }
    /** The copy "For only information" of the approved revision (SOP.0001 5.3.2), made in the background after the commit. Absent in a unit test: then none is made. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingInformationCopyService informationCopies;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private TrainingNotifier backgroundWork;

    private boolean manualNumbers() {
        return "MANUAL".equals(settings.trainingNumberEntryMode());
    }

    /** Lazy: the evidence service reaches Document Control's signature code, which reaches this door back. */
    private final TrainingLegacyEvidenceService legacyEvidence;

    public TrainingDocumentIntegrationService(JdbcTemplate jdbc, TrainingStore store, TrainingNumberService numbers, TrainingSettingsService settings,
                                              @org.springframework.context.annotation.Lazy TrainingLegacyEvidenceService legacyEvidence) {
        this.jdbc = jdbc;
        this.store = store;
        this.numbers = numbers;
        this.settings = settings;
        this.legacyEvidence = legacyEvidence;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------------
    // A document that has no revision yet
    // ------------------------------------------------------------------------------------------------------------------------------------------

    @Override
    public void onDocumentSaved(DocumentRecord document, UserAccount actor, String typedTrainingNumber) {
        if (typedTrainingNumber != null && !typedTrainingNumber.isBlank()) {
            throw new IllegalArgumentException("A Training Number cannot be typed when a document is saved: it is issued when a department needs training (SOP.0003 5.1.4).");
        }
        onDocumentSaved(document, actor);
    }

    /** Nothing: a document no longer requires training by itself; its Distribution List and the assessments of its departments say so. */
    @Override
    public void onDocumentSaved(DocumentRecord document, UserAccount actor) {
    }

    /**
     * The Save after the one that created the draft (before any revision is uploaded): the heads of the departments of the Distribution List are told, by e-mail and once, that the document is
     * distributed to them and waits for the assessment of its impact on the training matrix (SOP.0003 5.3.1). The key of the notice makes it once for each person and line.
     */
    @Override
    public void onDocumentDraftSaved(DocumentRecord document, UserAccount actor) {
        if (document == null || document.getId() == null || document.isTemplate() || skipsTraining(document)) return;
        entityManager.flush();
        Integer revisions = jdbc.queryForObject("select count(*) from document_revisions where document_id=?", Integer.class, document.getId());
        if (revisions != null && revisions > 0) return;
        List<UUID> open = impacts == null ? List.of() : impacts.unassessedLines(document.getId(), null);
        announce(open, false);
    }

    private void announce(java.util.Collection<UUID> lines, boolean blocking) {
        if (impactNotices == null || lines == null || lines.isEmpty()) return;
        if (blocking) impactNotices.blocking(lines);
        else impactNotices.required(lines);
    }

    @Override
    public void onDistributionChanged(UUID documentId, UUID revisionId, java.util.Collection<UUID> addedLines, UserAccount actor) {
        announce(addedLines, false);
    }

    @Override
    public java.util.List<Map<String, Object>> distributionStates(UUID documentId, UUID revisionId) {
        return impacts == null ? List.of() : impacts.states(documentId, revisionId);
    }

    /** Before the approval of a revision is completed: every department of its Distribution List has assessed, and those that need training have sent their list. */
    @Override
    public void requireDistributionReady(DocumentRevisionRecord revision) {
        if (impacts == null || revision == null || revision.getId() == null || revision.getDocument() == null) return;
        List<String> problems = impacts.readinessProblems(revision.getDocument().getId(), revision.getId());
        if (!problems.isEmpty()) throw new IllegalStateException(String.join(" ", problems) + " The approval cannot be completed until they have.");
    }

    /** Whether the revision requires training follows from the assessments of its departments; nothing changes for a revision that has no Distribution List (an older one, or a legacy import). */
    @Override
    public void settleRequiresTraining(DocumentRevisionRecord revision) {
        if (impacts == null || revision == null || revision.getId() == null || revision.getDocument() == null) return;
        UUID documentId = revision.getDocument().getId();
        Integer lines = jdbc.queryForObject("select count(*) from document_distribution where revision_id = ?", Integer.class, revision.getId());
        if (lines == null || lines == 0 || ORIGIN_LEGACY.equals(revision.getTrainingOrigin())) return;
        boolean needs = impacts.anyNeedsTraining(documentId, revision.getId());
        int days = daysFor(documentId, revision.getId());
        if (needs && store.byRevision(revision.getId()).isEmpty()) {
            entityManager.flush();
            createForDocument(revision.getDocument(), revision, days, currentUsers == null ? null : currentUsers.requireCurrentUser());
            persistColumns(revision);
        }
        revision.setRequiresTraining(needs);
        revision.setTrainingPeriodDays(needs ? days : null);
    }

    /**
     * Works out from the assessments of the departments whether the document needs training, and makes the training as they say: an activity with a Training Number when one department needs it,
     * none (the activity not yet opened is cancelled) when none does. Sets what the document and its revision say about training. Returns the id of the activity, or null. Called when a
     * department has assessed.
     */
    public UUID refreshTraining(UUID documentId, UUID revisionId, UserAccount actor) {
        boolean needs = impacts != null && impacts.anyNeedsTraining(documentId, revisionId);
        DocumentRecord document = entityManager.find(DocumentRecord.class, documentId);
        Optional<Map<String, Object>> existing = revisionId == null ? store.pendingByDocument(documentId) : store.byRevision(revisionId);
        int days = daysFor(documentId, revisionId);
        UUID activityId = existing.map(a -> (UUID) a.get("id")).orElse(null);
        if (needs) {
            if (existing.isEmpty()) {
                DocumentRevisionRecord revision = revisionId == null ? null : entityManager.find(DocumentRevisionRecord.class, revisionId);
                entityManager.flush();
                createForDocument(document, revision, days, actor);
                activityId = revision != null ? revision.getTrainingActivityId() : store.pendingByDocument(documentId).map(a -> (UUID) a.get("id")).orElse(null);
                if (revision != null) persistColumns(revision);
            }
        } else if (existing.isPresent()) {
            Map<String, Object> activity = existing.get();
            String status = String.valueOf(activity.get("status"));
            // an activity that has not opened yet is cancelled (its number stays in the log as cancelled); one that opened is left: the training has begun
            if ("RESERVED".equals(status) || "PLANNED".equals(status)) {
                store.cancel(activity, "No department of the Distribution List needs training", actor);
                if (venueNotices != null) venueNotices.sync(actor, (UUID) activity.get("id"), false);
                if (revisionId != null) jdbc.update("update document_revisions set training_activity_id = null, training_number = null, training_mode = null where id = ?", revisionId);
                activityId = null;
            }
        }
        boolean requires = needs;
        jdbc.update("update documents set requires_training = ?, training_period_days = ? where id = ?", requires, requires ? days : null, documentId);
        if (revisionId != null) {
            jdbc.update("update document_revisions set requires_training = ?, training_period_days = ? where id = ?", requires, requires ? days : null, revisionId);
        }
        return activityId;
    }

    // ------------------------------------------------------------------------------------------------------------------------------------------
    // A revision
    // ------------------------------------------------------------------------------------------------------------------------------------------

    @Override
    public void onRevisionCreated(DocumentRevisionRecord revision, UserAccount actor) {
        createdInner(revision, actor);
        persistColumns(revision);
        // the first moment a new version (or a document whose draft was never saved again) has lines to assess: the departments are told now when they were not told before
        if (revision != null && revision.getDocument() != null && !revision.getDocument().isTemplate() && !skipsTraining(revision.getDocument()) && impacts != null) {
            announce(impacts.unassessedLines(revision.getDocument().getId(), revision.getId()), false);
        }
    }

    /** The revision no longer carries a training configuration copied from the document: nothing to synchronise. */
    @Override
    public void onRevisionSynced(DocumentRevisionRecord revision, UserAccount actor) {
    }

    /**
     * The revision entity handed to the hooks is a copy that the caller may not save again, and a later save of an older copy could write the old values
     * back; so the four training columns are written to the row here as well as set on the entity.
     */
    private void persistColumns(DocumentRevisionRecord revision) {
        if (revision == null || revision.getId() == null) return;
        entityManager.flush();
        jdbc.update("update document_revisions set training_activity_id=?, training_number=?, training_mode=? where id=?",
                revision.getTrainingActivityId(), revision.getTrainingNumber(), revision.getTrainingMode(), revision.getId());
    }

    private void createdInner(DocumentRevisionRecord revision, UserAccount actor) {
        DocumentRecord document = revision == null ? null : revision.getDocument();
        if (document == null || document.isTemplate() || skipsTraining(document) || ORIGIN_LEGACY.equals(revision.getTrainingOrigin())) return;
        // The revision row must exist before the lines and the activity point at it.
        entityManager.flush();
        // The revision takes the Distribution List of the document (or a copy of the one before); the department of the document is always on it.
        if (distribution != null) distribution.attachToRevision(document, revision, actor);
        // A department that already said it needs training made the activity while the document was a draft: it goes to the revision now (a document that needs training itself has
        // an activity of its own; a related document is not part of the Training Number of another document, owner decision 2026-11-24).
        if (revision.getTrainingActivityId() == null) {
            Optional<Map<String, Object>> pending = store.pendingByDocument(document.getId());
            if (pending.isPresent()) bind(pending.get(), revision, actor);
        }
    }

    @Override
    public void onRevisionStatusChanged(DocumentRevisionRecord revision, String fromStatus, String toStatus, UserAccount actor) {
        if (revision == null || revision.getId() == null || toStatus == null) return;
        // The revision waits for its approval and a department has still not assessed: the approval cannot be completed without it, so the heads are told again, once.
        if ("PENDING_APPROVAL".equalsIgnoreCase(toStatus) && revision.getDocument() != null && impacts != null && !revision.getDocument().isTemplate()) {
            announce(impacts.unassessedLines(revision.getDocument().getId(), revision.getId()), true);
        }
        if (MODE_COVERED.equals(revision.getTrainingMode())) return;
        Optional<Map<String, Object>> existing = store.byRevision(revision.getId());
        if (existing.isEmpty()) return;
        Map<String, Object> activity = existing.get();
        String status = String.valueOf(activity.get("status"));
        switch (toStatus.toUpperCase()) {
            case "PENDING_TRAINING" -> {
                // The revision was approved. The activity of a group opens when every revision of the group is approved (the same release); its due date counts from the last approval.
                if ("RESERVED".equals(status)) openWhenGroupApproved(activity, revision.getId(), actor);
                queueInformationCopies((UUID) activity.get("id"), actor);
            }
            case "DRAFT" -> {
                // Returned to draft before the training started: the activity waits again and the clock stops.
                if ("PLANNED".equals(status)) {
                    jdbc.update("update training_activities set status='RESERVED', approved_on=null, due_date=null, version=version+1, updated_at=now() where id=?", activity.get("id"));
                    store.event(TrainingStore.OBJECT_ACTIVITY, (UUID) activity.get("id"), (UUID) activity.get("id"), "RETURNED_TO_DRAFT", Map.of(), actor == null ? null : actor.getId());
                    store.auditActivity(actor, activity, "TRAINING_ACTIVITY_RETURNED", "PLANNED", "RESERVED", "Revision returned to Draft");
                }
            }
            case "CLOSED_CANCELLED", "OBSOLETED" -> {
                if (!"COMPLETED".equals(status) && !"CANCELLED".equals(status) && ("RESERVED".equals(status) || "PLANNED".equals(status))) {
                    if (otherRevisionsOf(activity, revision.getId()) > 0) {
                        // Other revisions of the group go on with the Training Number: this one leaves the group.
                        leaveGroup(activity, revision, actor);
                        if ("RESERVED".equals(status)) openWhenGroupApproved(activity, revision.getId(), actor);
                    } else {
                        store.cancel(activity, "Revision " + toStatus.toLowerCase().replace('_', ' '), actor);
                        if (venueNotices != null) venueNotices.sync(actor, (UUID) activity.get("id"), false);
                    }
                }
            }
            default -> { /* nothing to do */ }
        }
    }

    /**
     * The people who signed the revision (prepared, reviewed, approved) are taken to have had the initial training on it (SOP.0003 5.1, D-45). One statement writes a record for each of
     * them; a person who already has one for this activity is skipped, so approving the same revision again changes nothing.
     */
    private void recordSignatories(UUID revisionId, UUID activityId, LocalDate approvedOn) {
        jdbc.update("""
            insert into training_records(id, person_user_id, activity_id, training_number, topic_text, document_number, document_revision, completed_on, method, result, source,
                                         employee_code, full_name, department, position, content_sha256)
            select gen_random_uuid(), u.id, a.id, a.training_number, training_activity_topics(a.id) as training_topics, a.document_number, a.revision_number, ?, 'SIGNATORY', 'READ', 'SIGNATORY_INITIAL',
                   u.employee_code, u.full_name, u.department, u.position,
                   encode(sha256(convert_to(a.training_number || '|' || u.id || '|' || coalesce(a.document_number, '') || '|' || coalesce(a.revision_number, '') || '|' || ? || '|SIGNATORY_INITIAL', 'UTF8')), 'hex')
              from (select distinct user_id from electronic_signatures where revision_id = ? and status = 'SIGNED' and meaning in ('PREPARED','SUBMITTED_FOR_REVIEW','REVIEWED','APPROVED')) s
              join app_users u on u.id = s.user_id join training_activities a on a.id = ?
            on conflict do nothing
            """, java.sql.Date.valueOf(approvedOn), approvedOn.toString(), revisionId, activityId);
    }

    @Override
    public boolean trainingNumberExists(String trainingNumber) {
        Boolean used = jdbc.queryForObject(
                "select exists(select 1 from training_activities where upper(training_number)=upper(?)) or exists(select 1 from document_revisions where upper(training_number)=upper(?))",
                Boolean.class, trainingNumber, trainingNumber);
        return Boolean.TRUE.equals(used);
    }

    @Override
    public String legacyTrainingProblem(UserAccount actor, DocumentRecord document, String revisionNumber, LegacyTraining entry) {
        return legacyEvidence.problem(actor, document, revisionNumber, entry);
    }

    @Override
    public void onLegacyImported(UserAccount actor, DocumentRecord document, List<DocumentRevisionRecord> revisions, List<LegacyTraining> entries) {
        legacyEvidence.imported(actor, document, revisions, entries);
    }

    @Override
    public String activityStatus(DocumentRevisionRecord revision) {
        if (revision == null || revision.getTrainingActivityId() == null) return null;
        List<String> rows = jdbc.queryForList("select status from training_activities where id=?", String.class, revision.getTrainingActivityId());
        return rows.isEmpty() ? null : rows.getFirst();
    }

    @Override
    public CompletionGate completionGate(DocumentRevisionRecord revision) {
        if (revision == null || revision.getId() == null || !MODE_INTEGRATED.equals(revision.getTrainingMode())) return null;
        Optional<Map<String, Object>> existing = store.byRevision(revision.getId());
        if (existing.isEmpty()) return null;
        Map<String, Object> a = existing.get();
        // The revision is completed in Document Control only after QA has confirmed the training (owner decision 2026-11-26): a trainer who finished and sent the results is not enough.
        boolean completed = "COMPLETED".equals(String.valueOf(a.get("status")));
        LocalDate completedOn = toDate(a.get("completed_on"));
        if (completedOn == null && completed) {
            java.sql.Date held = jdbc.queryForObject("select max(held_on) from training_sessions where activity_id = ? and status = 'PLANNED'", java.sql.Date.class, a.get("id"));
            completedOn = held == null ? LocalDate.now(TrainingNumberService.ZONE) : held.toLocalDate();
        }
        return new CompletionGate(completed, toDate(a.get("approved_on")), toDate(a.get("due_date")), completedOn, String.valueOf(a.get("training_number")));
    }

    // ------------------------------------------------------------------------------------------------------------------------------------------
    // internals
    // ------------------------------------------------------------------------------------------------------------------------------------------

    // ------------------------------------------------------------------------------------------------------------------------------------------
    // documents that go together: one Training Number (SOP.0003 5.1.4: one number for one topic)
    // ------------------------------------------------------------------------------------------------------------------------------------------

    private int otherRevisionsOf(Map<String, Object> activity, UUID revisionId) {
        Integer n = jdbc.queryForObject("select count(*) from document_revisions where training_activity_id = ? and id <> ? and status_code not in ('CLOSED_CANCELLED','OBSOLETED')", Integer.class, activity.get("id"), revisionId);
        return n == null ? 0 : n;
    }

    /** A revision that is cancelled leaves the group; when it carried the activity (the first document), another revision of the group takes its place. */
    private void leaveGroup(Map<String, Object> activity, DocumentRevisionRecord revision, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        jdbc.update("update document_revisions set training_activity_id = null, training_number = null, training_mode = null where id = ?", revision.getId());
        revision.setTrainingActivityId(null);
        revision.setTrainingNumber(null);
        revision.setTrainingMode(null);
        if (revision.getId().equals(activity.get("revision_id"))) {
            Map<String, Object> next = jdbc.queryForList("""
                select r.id, r.document_id, r.revision_number, r.document_number, r.revision_name from document_revisions r
                 where r.training_activity_id = ? and r.status_code not in ('CLOSED_CANCELLED','OBSOLETED') order by r.created_at limit 1
                """, id).getFirst();
            jdbc.update("update training_activities set document_id = ?, revision_id = ?, revision_number = ?, document_number = ?, document_name = ?, version = version + 1, updated_at = now() where id = ?",
                    next.get("document_id"), next.get("id"), next.get("revision_number"), next.get("document_number"), trim(String.valueOf(next.get("revision_name")), 255), id);
        }
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "RELATED_REVISION_LEFT", Map.of("document", String.valueOf(revision.getDocumentNumber())), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_RELATED_DOCUMENT_LEFT", String.valueOf(activity.get("status")), String.valueOf(activity.get("status")),
                "Revision " + revision.getRevisionNumber() + " of " + revision.getDocumentNumber() + " was cancelled and leaves this Training Number",
                java.util.List.of(com.eqms.util.AuditChanges.of("Related Document Left",revision.getDocumentNumber() + " Rev " + revision.getRevisionNumber(),null)));
    }

    /** The activity opens when every revision of the group has been approved (the group is one release); the day of the last approval starts the period. */
    /** SOP.0001 5.3.2: after the commit, the copy "For only information" of each approved revision of the activity is added to its Training Materials (a conversion that can take a while). */
    private void queueInformationCopies(UUID activityId, UserAccount actor) {
        if (informationCopies == null || backgroundWork == null || activityId == null) return;
        UUID actorId = actor == null ? null : actor.getId();
        backgroundWork.afterCommitInBackground(() -> informationCopies.addCopies(activityId, actorId));
    }

    private void openWhenGroupApproved(Map<String, Object> activity, UUID justApproved, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        // The first document of the activity has no revision yet: its approval is still to come.
        if (activity.get("revision_id") == null) return;
        Integer waiting = jdbc.queryForObject("""
            select count(*) from document_revisions where training_activity_id = ? and id <> ? and status_code not in ('PENDING_TRAINING','READY_FOR_PUBLISHING','EFFECTIVE','CLOSED_CANCELLED','OBSOLETED')
            """, Integer.class, id, justApproved);
        if (waiting != null && waiting > 0) return;
        int days = activity.get("training_period_days") == null ? settings.documentTrainingDaysDefault() : ((Number) activity.get("training_period_days")).intValue();
        LocalDate approvedOn = LocalDate.now(TrainingNumberService.ZONE);
        store.open(activity, approvedOn, approvedOn.plusDays(days), actor);
        prepareDepartmentSessions(activity, actor);
        for (UUID revisionId : jdbc.queryForList("select id from document_revisions where training_activity_id = ? and status_code not in ('CLOSED_CANCELLED','OBSOLETED')", UUID.class, id)) {
            recordSignatories(revisionId, id, approvedOn);
        }
        recordSignatories(justApproved, id, approvedOn);
    }

    /**
     * One session for each department that needs training, with as proposed trainer (SOP.0003 5.3.6) the head of each unit for its own unit, and for a first version the head of the drafting
     * department for every one of them, and the people the department sent to Document Control as the participants (SOP.0003 5.3.4). The organizer
     * changes the sessions as needed and confirms the list with a signature. An activity whose lines were made before the Distribution List (an older one) gets a session for each department
     * whose matrix says its positions must learn the document, as before. Nothing is prepared when sessions exist or the document is in the factory-wide list (everybody learns it together).
     */
    private void prepareDepartmentSessions(Map<String, Object> activity, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        Integer sessions = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ?", Integer.class, id);
        if (sessions == null || sessions > 0) return;
        List<Map<String, Object>> departments = impacts == null ? List.of() : impacts.linesNeedingTraining(id);
        boolean fromLists = !departments.isEmpty();
        if (!fromLists && "SOP_VERSION".equals(activity.get("kind_reason"))) {
            departments = jdbc.queryForList("""
                select d.id as department_id, d.name as department_name, (select u.id from app_users u where u.id = d.department_head_id and u.status = 'Active') as head_id, null::uuid as distribution_id
                  from departments d
                 where not exists (select 1 from training_effective_requirements f where f.factory and f.document_id = ?)
                   and (exists (select 1 from training_effective_requirements r where r.department_id = d.id and r.document_id = ? and (r.all_employees or exists (select 1 from training_matrix_cells c where c.row_id = r.id)))
                        or exists (select 1 from training_impact_departments t where t.activity_id = ? and t.department_id = d.id))
                 order by (d.id = ?) desc, d.name
                """, activity.get("document_id"), activity.get("document_id"), id, activity.get("organizer_department_id"));
        }
        if (departments.isEmpty()) return;
        UUID createdBy = actor != null ? actor.getId() : (UUID) activity.get("created_by");
        int number = 0;
        for (Map<String, Object> department : departments) {
            number = addDepartmentSession(activity, department, number + 1, createdBy);
        }
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "SESSION_ADDED", Map.of("sessionNo", number), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_SESSION_ADDED", null, null,
                number + " session(s) prepared, one for each department that needs training: " + departments.stream().map(d -> String.valueOf(d.get("department_name"))).collect(java.util.stream.Collectors.joining(", ")),
                List.of(TrainingStore.change("Sessions Prepared", null, number)));
    }

    /** The reason written on the people of a department who were put on its session from the list it sent. */
    static String listReason(Object departmentName) {
        return "Sent to Document Control before the approval (" + departmentName + ")";
    }

    private int addDepartmentSession(Map<String, Object> activity, Map<String, Object> department, int sessionNo, UUID createdBy) {
        UUID id = (UUID) activity.get("id");
        UUID session = UUID.randomUUID();
        jdbc.update("insert into training_sessions(id, activity_id, session_no, method, assessment_method, trainer_user_id, created_by) values (?,?,?,'CLASSROOM','TEST',?,?)",
                session, id, sessionNo, proposedTrainer(activity, department), createdBy);
        jdbc.update("insert into training_session_topics(id, session_id, topic_text, document_id, document_revision_id, document_number, revision_number) values (?,?,?,?,?,?,?)",
                UUID.randomUUID(), session, String.valueOf(activity.get("document_name")), activity.get("document_id"), activity.get("revision_id"), activity.get("document_number"), activity.get("revision_number"));
        if (department.get("distribution_id") != null) {
            insertListParticipants(id, session, department, createdBy, false);
        }
        return sessionNo;
    }

    /** SOP.0003 5.3.6: the drafting department trains a first version, also for the related departments; otherwise the head of the unit trains their own unit. */
    private Object proposedTrainer(Map<String, Object> activity, Map<String, Object> department) {
        Object head = "NEW_SOP".equals(activity.get("kind_reason"))
                ? jdbc.queryForList("select u.id from departments d join app_users u on u.id = d.department_head_id and u.status = 'Active' where d.id = ?", UUID.class, activity.get("organizer_department_id"))
                        .stream().findFirst().orElse(null)
                : department.get("head_id");
        if (head != null) return head;
        // no head: the person who drafted the document is proposed (SOP.0003 5.1; TRAINING-OPEN-QUESTIONS-2026-12-16, Q3)
        return jdbc.queryForList("select u.id from documents d join app_users u on u.id = d.author_user_id and u.status = 'Active' where d.id = ?", UUID.class, activity.get("document_id"))
                .stream().findFirst().orElse(null);
    }

    /**
     * Puts on a session the people the department sent (the latest list it submitted); a person who is away stays on the list, as SOP.0003 5.3.4 asks. With onlyMissing a person who is
     * already on the session is not added again (the department sent its list once more).
     */
    private int insertListParticipants(UUID activityId, UUID session, Map<String, Object> department, UUID createdBy, boolean onlyMissing) {
        return jdbc.update("""
            insert into training_participants(id, activity_id, session_id, person_user_id, employee_code, full_name, department, position, added_reason, created_by, planned_absence)
            select gen_random_uuid(), ?, ?, u.id, u.employee_code, u.full_name, u.department, u.position, ?, ?, case when u.status = 'Suspended' then 'Account suspended (long leave or away)' end
              from training_list_submissions s cross join lateral jsonb_array_elements(s.people) e join app_users u on u.id = (e->>'personId')::uuid
             where s.id = (select x.id from training_list_submissions x where x.distribution_id = ? order by x.submitted_at desc limit 1)
               and u.status in ('Active', 'Suspended') and u.id is distinct from (select trainer_user_id from training_sessions where id = ?)
               and (? = false or not exists (select 1 from training_participants tp where tp.session_id = ? and tp.person_user_id = u.id))
            """, activityId, session, listReason(department.get("department_name")), createdBy, department.get("distribution_id"), session, onlyMissing, session);
    }

    /**
     * A department that needs training sent its list after the training opened. DEC-TRAINING-2026-12-02-02: until the participants are notified (the lock, SOP.0003 5.3.4) the people of the
     * training follow the list of the department, even after the organizer confirmed the list: a department that had no session gets one, a department that had one sees its people follow the
     * new list. From Notified on nothing is changed (a person who is not on it is trained in a make-up or a new training).
     */
    public void addLateDepartmentSession(UUID activityId, UUID distributionId, UserAccount actor) {
        Optional<Map<String, Object>> found = store.activity(activityId);
        if (found.isEmpty() || impacts == null) return;
        Map<String, Object> activity = found.get();
        String status = String.valueOf(activity.get("status"));
        // an activity that has not opened reads the latest list of each department when it opens
        if ("RESERVED".equals(status)) return;
        Integer sessions = jdbc.queryForObject("select count(*) from training_sessions where activity_id = ?", Integer.class, activityId);
        if (sessions == null || sessions == 0) return;
        // the lock is Notified: the same statuses in which a department may still assess the impact and send its list
        boolean open = TrainingImpactService.ASSESSABLE.contains(status);
        for (Map<String, Object> line : impacts.linesNeedingTraining(activityId)) {
            if (!distributionId.equals(line.get("distribution_id"))) continue;
            String reason = listReason(line.get("department_name"));
            Integer done = jdbc.queryForObject("select count(*) from training_participants where activity_id = ? and added_reason = ?", Integer.class, activityId, reason);
            UUID createdBy = actor != null ? actor.getId() : (UUID) activity.get("created_by");
            if (!open) {
                // the participants were notified (or the training went on): the list is locked; the organizer is told what happened
                reportListAfterLock(activity, line, done != null && done > 0, actor);
                return;
            }
            if (done != null && done > 0) {
                syncDepartmentList(activity, line, reason, createdBy, actor);
                return;
            }
            Integer last = jdbc.queryForObject("select coalesce(max(session_no), 0) from training_sessions where activity_id = ?", Integer.class, activityId);
            addDepartmentSession(activity, line, (last == null ? 0 : last) + 1, createdBy);
            store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "SESSION_ADDED", Map.of("sessionNo", (last == null ? 0 : last) + 1), actor == null ? null : actor.getId());
            if (activity.get("list_prepared_by") != null) {
                tellOrganizer(activity, line, actor, "Training: late people list",
                        "The department " + line.get("department_name") + " sent its list of people after the list of the training " + activity.get("training_number")
                                + " was confirmed. A session for its people was added; check the list before the participants are notified.");
            }
        }
    }

    /** The department sent its list again before the participants were notified: the people of its session follow the new list (people added, people taken off), and the Audit Trail says which. */
    private void syncDepartmentList(Map<String, Object> activity, Map<String, Object> line, String reason, UUID createdBy, UserAccount actor) {
        UUID activityId = (UUID) activity.get("id");
        List<UUID> sessionIds = jdbc.queryForList("select distinct session_id from training_participants where activity_id = ? and added_reason = ?", UUID.class, activityId, reason);
        if (sessionIds.isEmpty()) return;
        UUID session = sessionIds.getFirst();
        List<String> removed = jdbc.queryForList("""
            delete from training_participants p
             where p.activity_id = ? and p.added_reason = ?
               and not exists (select 1 from training_list_submissions s cross join lateral jsonb_array_elements(s.people) e
                                where s.id = (select x.id from training_list_submissions x where x.distribution_id = ? order by x.submitted_at desc limit 1) and (e->>'personId')::uuid = p.person_user_id)
            returning p.full_name
            """, String.class, activityId, reason, line.get("distribution_id"));
        int added = insertListParticipants(activityId, session, line, createdBy, true);
        if (added == 0 && removed.isEmpty()) return;
        List<com.eqms.dto.audittrail.AuditTrailChangeResponse> changes = new java.util.ArrayList<>();
        if (added > 0) changes.add(TrainingStore.change("People added from the list sent again", null, added + " people"));
        if (!removed.isEmpty()) changes.add(TrainingStore.change("People taken off after the list was sent again", String.join(", ", removed), null));
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "LIST_RESENT", Map.of("department", String.valueOf(line.get("department_name")), "added", added, "removed", removed.size()), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_LIST_RESENT", String.valueOf(activity.get("status")), String.valueOf(activity.get("status")),
                "The list of " + line.get("department_name") + " was sent again: " + added + " added, " + removed.size() + " taken off. The people of its session follow the new list.", changes);
        if (activity.get("list_prepared_by") != null) {
            // the organizer confirmed the list before: told once for each list sent, so that the list is checked again before the participants are notified
            tellOrganizer(activity, line, actor, "Training: people list changed",
                    "The department " + line.get("department_name") + " sent its list of people again after the list of the training " + activity.get("training_number") + " was confirmed: "
                            + added + " added, " + removed.size() + " taken off. The people of the training follow the new list; check it before the participants are notified.");
        }
    }

    /** The participants were already notified (the list is locked): nothing is changed on it, the Audit Trail keeps the fact and the organizer is told (in the application and by e-mail). */
    private void reportListAfterLock(Map<String, Object> activity, Map<String, Object> line, boolean sentBefore, UserAccount actor) {
        UUID activityId = (UUID) activity.get("id");
        String text = "The department " + line.get("department_name") + (sentBefore ? " sent its list of people again" : " sent its list of people") + " after the participants of the training "
                + activity.get("training_number") + " were notified. The people of the training were not changed; a person who is not on it is trained in a make-up or a new training (SOP.0003 5.3.4).";
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "LIST_SENT_AFTER_CONFIRMATION", Map.of("department", String.valueOf(line.get("department_name"))), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_LIST_SENT_AFTER_CONFIRMATION", String.valueOf(activity.get("status")), String.valueOf(activity.get("status")), text);
        tellOrganizer(activity, line, actor, "Training: late people list", text);
    }

    /** The organizer of the activity is told (in the application and by e-mail), once for each list the department sent. */
    private void tellOrganizer(Map<String, Object> activity, Map<String, Object> line, UserAccount actor, String title, String text) {
        Object organizer = activity.get("created_by");
        if (backgroundWork == null || organizer == null) return;
        UserAccount receiver = entityManager.find(UserAccount.class, organizer);
        if (receiver == null) return;
        Long submissions = jdbc.queryForObject("select count(*) from training_list_submissions where distribution_id = ?", Long.class, line.get("distribution_id"));
        backgroundWork.send("TRAINING_REQUIRED_LIST_SUBMITTED", receiver, actor, title, text,
                "TRAINING_ACTIVITY", (UUID) activity.get("id"), "list-after-confirmation:" + line.get("distribution_id") + ":" + submissions);
    }

    /** The statuses of an activity whose Training Number may still be changed by hand: it has not opened, so nothing outside has used the number. */
    private static final Set<String> NUMBER_CHANGEABLE = Set.of("RESERVED", "PLANNED");

    public String entryMode() {
        return manualNumbers() ? "MANUAL" : "AUTO";
    }

    public record NumberState(boolean manual, boolean editable, String reasonCode, String message, UUID departmentId) {}

    private NumberState numberState(UUID activityId, UserAccount actor) {
        Optional<Map<String, Object>> found = store.activity(activityId);
        if (found.isEmpty()) throw new IllegalArgumentException("Training activity not found");
        Map<String, Object> activity = found.get();
        UUID department = (UUID) activity.get("organizer_department_id");
        if (!manualNumbers()) return new NumberState(false, false, "TRAINING_NUMBER_MANUAL_OFF", "Training numbers are issued by the system.", department);
        if (activity.get("parent_activity_id") != null || !NUMBER_CHANGEABLE.contains(String.valueOf(activity.get("status")))) {
            return new NumberState(true, false, "TRAINING_NUMBER_LOCKED", "The Training Number can no longer be changed: the training has opened.", department);
        }
        UUID documentId = (UUID) activity.get("document_id");
        boolean allowed = documentId == null;
        if (documentId != null) {
            List<Map<String, Object>> rows = jdbc.queryForList("select author_user_id, owner_user_id from documents where id=?", documentId);
            if (!rows.isEmpty()) {
                allowed = actor.getId().equals(rows.getFirst().get("author_user_id")) || actor.getId().equals(rows.getFirst().get("owner_user_id"))
                        || (permissions != null && permissions.hasPermission(actor, "documents.workspace.operate"));
            }
        }
        if (!allowed) return new NumberState(true, false, "TRAINING_NUMBER_NOT_ALLOWED", "You are not allowed to change this Training Number.", department);
        return new NumberState(true, true, null, null, department);
    }

    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public NumberState numberState(UUID activityId) {
        return numberState(activityId, currentUsers.requireCurrentUser());
    }

    /** Changes the Training Number of an activity that has not opened (and of its revision), for a reason that goes to the Audit Trail. */
    @org.springframework.transaction.annotation.Transactional
    public void changeNumber(UUID activityId, String typed, String reason) {
        UserAccount actor = currentUsers.requireCurrentUser();
        NumberState state = numberState(activityId, actor);
        if (!state.editable()) {
            if ("TRAINING_NUMBER_NOT_ALLOWED".equals(state.reasonCode())) throw new org.springframework.security.access.AccessDeniedException(state.message());
            throw new IllegalStateException(state.reasonCode() + ": " + state.message());
        }
        if (reason == null || reason.isBlank()) throw new IllegalArgumentException("A reason is required to change the Training Number.");
        TrainingNumberService.Check check = numbers.check(state.departmentId(), typed, activityId);
        if (!check.valid()) throw new IllegalArgumentException(check.message());
        Map<String, Object> activity = store.activity(activityId).orElseThrow();
        String old = String.valueOf(activity.get("training_number"));
        if (old.equalsIgnoreCase(check.number())) return;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^TRN/[A-Z0-9]+/([0-9]{2})-([0-9]+)$").matcher(check.number());
        m.matches();
        jdbc.update("update training_activities set training_number=?, base_number=?, year=?, serial=?, version=version+1, updated_at=now() where id=?",
                check.number(), check.number(), 2000 + Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), activityId);
        jdbc.update("update document_revisions set training_number=? where training_activity_id=?", check.number(), activityId);
        numbers.reserveFromPaper(check.number());
        store.event(TrainingStore.OBJECT_ACTIVITY, activityId, activityId, "NUMBER_CHANGED", Map.of("from", old, "to", check.number()), actor.getId());
        store.auditActivity(actor, store.activity(activityId).orElseThrow(), "TRAINING_NUMBER_CHANGED", String.valueOf(activity.get("status")), String.valueOf(activity.get("status")),
                "Training Number changed by hand. Reason: " + reason.trim(),
                java.util.List.of(new com.eqms.dto.audittrail.AuditTrailChangeResponse("Training Number", old, check.number())));
    }

    private void createForDocument(DocumentRecord document, DocumentRevisionRecord revision, int days, UserAccount actor) {
        if (document.getDepartment() == null || document.getDepartment().getId() == null) throw new IllegalArgumentException("TRAINING_DEPARTMENT_NOT_FOUND");
        UUID id = UUID.randomUUID();
        TrainingNumberService.Issued issued = numbers.issueRoot(document.getDepartment().getId());
        boolean first = (revision == null
                ? jdbc.queryForObject("select count(*) from document_revisions where document_id=?", Integer.class, document.getId())
                : jdbc.queryForObject("select count(*) from document_revisions where document_id=? and id<>?", Integer.class, document.getId(), revision.getId())) == 0;
        jdbc.update("""
            insert into training_activities(id, training_number, base_number, organizer_department_id, year, serial, kind, kind_reason, status,
                                            document_id, revision_id, revision_number, document_number, document_name, training_period_days, created_by)
            values (?,?,?,?,?,?, 'UNPLANNED', ?, 'RESERVED', ?,?,?,?,?,?,?)
            """,
                id, issued.baseNumber(), issued.baseNumber(), document.getDepartment().getId(), issued.year(), issued.serial(),
                first ? "NEW_SOP" : "SOP_VERSION",
                document.getId(), revision == null ? null : revision.getId(), revision == null ? null : revision.getRevisionNumber(),
                document.getDocumentNumber(), trim(document.getDocumentName(), 255), days, actor == null ? null : actor.getId());
        Map<String, Object> created = store.activity(id).orElseThrow();
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "NUMBER_ISSUED", Map.of("trainingNumber", issued.baseNumber(), "document", String.valueOf(document.getDocumentNumber())), actor == null ? null : actor.getId());
        store.auditActivity(actor, created, "TRAINING_NUMBER_ASSIGNED", null, "RESERVED", "Training Number assigned to " + (revision == null ? "the first revision of " : "revision of ") + document.getDocumentNumber(),
                List.of(TrainingStore.change("Training Number", null, issued.baseNumber()), TrainingStore.change("Document", null, document.getDocumentNumber())));
        if (revision != null) {
            revision.setTrainingActivityId(id);
            revision.setTrainingNumber(issued.baseNumber());
            revision.setTrainingMode(MODE_INTEGRATED);
        }
    }

    private void bind(Map<String, Object> activity, DocumentRevisionRecord revision, UserAccount actor) {
        UUID id = (UUID) activity.get("id");
        jdbc.update("update training_activities set revision_id=?, revision_number=?, training_period_days=?, version=version+1, updated_at=now() where id=?",
                revision.getId(), revision.getRevisionNumber(), daysFor(revision.getDocument().getId(), revision.getId()), id);
        revision.setTrainingActivityId(id);
        revision.setTrainingNumber(String.valueOf(activity.get("training_number")));
        revision.setTrainingMode(MODE_INTEGRATED);
        // a department said it needs training on this document: the revision requires it
        revision.setRequiresTraining(true);
        revision.setTrainingPeriodDays(daysFor(revision.getDocument().getId(), revision.getId()));
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "BOUND_TO_REVISION", Map.of("revision", String.valueOf(revision.getRevisionNumber())), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_ACTIVITY_LINKED", String.valueOf(activity.get("status")), String.valueOf(activity.get("status")),
                "Linked to revision " + revision.getRevisionNumber(),
                List.of(TrainingStore.change("Revision", null, revision.getRevisionNumber())));
    }

    /** The days of the training of a document: the number the Document Control Officer chose (SOP.0001 5.3.1 step 5), else the default of Training Properties. */
    private int daysFor(UUID documentId, UUID revisionId) {
        List<Integer> own = revisionId != null
                ? jdbc.queryForList("select training_days_override from document_revisions where id = ? and training_days_override is not null", Integer.class, revisionId)
                : jdbc.queryForList("select training_days_override from documents where id = ? and training_days_override is not null", Integer.class, documentId);
        return own.isEmpty() ? settings.documentTrainingDaysDefault() : own.getFirst();
    }

    /** The Officer changed the days: an activity that has not begun follows (due date included); what the document and its revision say about the period follows too. */
    @Override
    public void onTrainingDaysChanged(UUID documentId, UUID revisionId, int days, UserAccount actor) {
        Optional<Map<String, Object>> existing = revisionId == null ? store.pendingByDocument(documentId) : store.byRevision(revisionId);
        if (existing.isEmpty()) return;
        updatePeriod(existing.get(), days, actor);
        jdbc.update("update documents set training_period_days = ? where id = ? and requires_training", days, documentId);
        if (revisionId != null) jdbc.update("update document_revisions set training_period_days = ? where id = ? and requires_training", days, revisionId);
    }

    private void updatePeriod(Map<String, Object> activity, int days, UserAccount actor) {
        Integer current = activity.get("training_period_days") == null ? null : ((Number) activity.get("training_period_days")).intValue();
        if (current != null && current == days) return;
        String status = String.valueOf(activity.get("status"));
        if (!"RESERVED".equals(status) && !"PLANNED".equals(status)) throw new IllegalStateException("TRAINING_ACTIVITY_IN_PROGRESS");
        UUID id = (UUID) activity.get("id");
        LocalDate approvedOn = toDate(activity.get("approved_on"));
        jdbc.update("update training_activities set training_period_days=?, due_date=?, version=version+1, updated_at=now() where id=?",
                days, approvedOn == null ? null : approvedOn.plusDays(days), id);
        store.event(TrainingStore.OBJECT_ACTIVITY, id, id, "PERIOD_CHANGED", Map.of("from", String.valueOf(current), "to", days), actor == null ? null : actor.getId());
        store.auditActivity(actor, activity, "TRAINING_PERIOD_CHANGED", status, status, "Training period " + current + " -> " + days + " days",
                java.util.List.of(com.eqms.util.AuditChanges.of("Training Period (Days)",current,days)));
    }

    private void cancelOrRefuse(Map<String, Object> activity, String reason, UserAccount actor) {
        String status = String.valueOf(activity.get("status"));
        // After the training has started the number cannot simply be cancelled by unticking a box.
        if (!"RESERVED".equals(status) && !"PLANNED".equals(status)) throw new IllegalStateException("TRAINING_ACTIVITY_IN_PROGRESS");
        store.cancel(activity, reason, actor);
        if (venueNotices != null) venueNotices.sync(actor, (UUID) activity.get("id"), false);
    }

    private static LocalDate toDate(Object value) {
        if (value == null) return null;
        if (value instanceof java.sql.Date d) return d.toLocalDate();
        if (value instanceof LocalDate d) return d;
        return LocalDate.parse(String.valueOf(value));
    }

    private static String trim(String value, int max) {
        if (value == null) return null;
        String v = value.trim();
        return v.length() <= max ? v : v.substring(0, max);
    }
}
