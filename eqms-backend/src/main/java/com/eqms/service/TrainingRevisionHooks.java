package com.eqms.service;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;

import java.time.LocalDate;

/**
 * The narrow door between Document Control and Training Management (SDS-TR-001 section 6). Document Control defines it and calls it when a document or
 * revision that requires training is saved, changes status, or is about to complete its training; Training implements it. Document Control never
 * imports a Training class, and works as before when no implementation is present.
 */
public interface TrainingRevisionHooks {

    /** A document draft was created or saved. Only a document that has no revision yet is handled here (its first revision is created later). */
    void onDocumentSaved(DocumentRecord document, UserAccount actor);

    /**
     * The same, from a screen that lets the person type the Training Number (Document Properties > Training Number entry = MANUAL). {@code typedTrainingNumber}
     * is what was typed (null or blank when nothing was); the default ignores it.
     */
    default void onDocumentSaved(DocumentRecord document, UserAccount actor, String typedTrainingNumber) {
        onDocumentSaved(document, actor);
    }

    /**
     * An existing document draft (one that has no revision yet) was saved again, whether or not anything changed: the Save after the one that created it. Training uses it to tell the
     * departments that the document, when it requires training, waits for the assessment of its impact on the training matrix (once). The default does nothing.
     */
    default void onDocumentDraftSaved(DocumentRecord document, UserAccount actor) {
    }

    /**
     * Where each line of a Distribution List stands in Training Management: one map for each line, with its {@code id} (the line of the list) and the state of the department (assessment, whether
     * training is needed, the list of the people to be trained and whether it was sent, the training). Empty when Training has nothing to say.
     */
    default java.util.List<java.util.Map<String, Object>> distributionStates(java.util.UUID documentId, java.util.UUID revisionId) {
        return java.util.List.of();
    }

    /**
     * Called before the approval of a revision is completed, that is before it passes to Pending Training or Ready for Publishing. Throws an {@link IllegalStateException} that says in words what
     * the departments of the Distribution List still have to do (assess the impact, send the list of the people to be trained). Does nothing when the revision has no list.
     */
    default void requireDistributionReady(DocumentRevisionRecord revision) {
    }

    /** Works out from the assessments of the departments whether the revision requires training, and sets it (with the period and the reason) on the revision. */
    default void settleRequiresTraining(DocumentRevisionRecord revision) {
    }

    /** Departments were added to the Distribution List of a revision (the lines that were added): they are told that the document waits for their assessment. */
    default void onDistributionChanged(java.util.UUID documentId, java.util.UUID revisionId, java.util.Collection<java.util.UUID> addedLines, UserAccount actor) {
    }

    /** The Document Control Officer changed the number of days of the training of a document (days is the one now in force: the one chosen, or the default). */
    default void onTrainingDaysChanged(java.util.UUID documentId, java.util.UUID revisionId, int days, UserAccount actor) {
    }

    /** A revision was created from a document (new revision, upload, upgrade). */
    void onRevisionCreated(DocumentRevisionRecord revision, UserAccount actor);

    /** The training settings of an open revision were re-synchronised from its document. */
    void onRevisionSynced(DocumentRevisionRecord revision, UserAccount actor);

    /** The status of a revision changed (to Pending Training, back to Draft, cancelled...). */
    void onRevisionStatusChanged(DocumentRevisionRecord revision, String fromStatus, String toStatus, UserAccount actor);

    /**
     * What Document Control needs before it lets "Complete Training" through. {@code null} when the revision does not use the integrated mode (the
     * dates are then typed as before).
     */
    CompletionGate completionGate(DocumentRevisionRecord revision);

    /** True when the number is already used by a training activity or by a revision (any case). */
    default boolean trainingNumberExists(String trainingNumber) {
        return false;
    }

    /** The status of the training activity of the revision (for a list), or null when it has none. */
    default String activityStatus(DocumentRevisionRecord revision) {
        return null;
    }

    record CompletionGate(boolean completed, LocalDate plannedOn, LocalDate periodEndOn, LocalDate completedOn, String trainingNumber) {}

    /**
     * What the person who imports a document from paper entered about the paper training of ONE revision (Legacy Import). The Training Number is the one written on the paper
     * record (never issued by the system); {@code traineeIds} are the persons who were trained, {@code signatoryIds} the author, reviewers and approver of the revision that are users
     * of the system; {@code scan} is the scan of APD.0108 or APD.0117, or {@code notEvidenced} with a reason declares that the paper is lost (nobody else verifies it: the person who
     * imports signs the import). {@code topic}, {@code trainer}
     * (as written on the paper) and {@code method} (SELF_READING, CLASSROOM, HYBRID or PRACTICAL) say what the paper training was; they are kept on the historical activity.
     */
    record LegacyTraining(String paperTrainingNumber, LocalDate completionDate, java.util.List<java.util.UUID> traineeIds, java.util.List<java.util.UUID> signatoryIds,
                          boolean notEvidenced, String reason, String topic, String trainer, String method,
                          org.springframework.web.multipart.MultipartFile scan, java.util.List<PaperTrainee> paperTrainees) {
        public LegacyTraining(String paperTrainingNumber, LocalDate completionDate, java.util.List<java.util.UUID> traineeIds, java.util.List<java.util.UUID> signatoryIds,
                              boolean notEvidenced, String reason, String topic, String trainer, String method, org.springframework.web.multipart.MultipartFile scan) {
            this(paperTrainingNumber, completionDate, traineeIds, signatoryIds, notEvidenced, reason, topic, trainer, method, scan, null);
        }
    }

    /** A person named on the paper record who has no account (left the company): name, employee ID and department as written. Kept with the revision, no personal training record. */
    record PaperTrainee(String fullName, String employeeCode, java.util.UUID departmentId) {}

    /** A problem with the paper training entered for a revision of an import, in words for the person, or {@code null} when it is acceptable. Called before anything is written. */
    default String legacyTrainingProblem(UserAccount actor, DocumentRecord document, String revisionNumber, LegacyTraining entry) {
        return null;
    }

    /**
     * The revisions of a document imported from paper were created, in the same transaction. {@code entries.get(i)} belongs to {@code revisions.get(i)} and may be {@code null}.
     * A failure here rolls the whole import back.
     */
    default void onLegacyImported(UserAccount actor, DocumentRecord document, java.util.List<DocumentRevisionRecord> revisions, java.util.List<LegacyTraining> entries) {
    }
}
