package com.eqms.service.training;

import java.util.List;
import java.util.Locale;

/**
 * The notices of Training Management, as the notification registry knows them. {@link TrainingNotifier} sends a notice under the code the module raises
 * ({@code TRAINING_INVITED}); the registry holds it as {@code training.invited}, so the Notifications Administration can switch it off, change its
 * channels, recipients, icon and wording, and an e-mail takes the shared e-mail design. The seed gives every event the same default wording: the title and the
 * text the module composes (the placeholders title and message), which an administrator may replace.
 */
public final class TrainingNotificationEvents {

    /**
     * @param code     the code the module raises, as it is written in the training log
     * @param channels the channels the event is sent on by default
     */
    public record Event(String code, String name, String description, String priority, String channels) {
        public Event(String code, String name, String description, String priority) {
            this(code, name, description, priority, "IN_APP,EMAIL");
        }

        /** The code in the registry. */
        public String registryCode() {
            return TrainingNotificationEvents.registryCode(code);
        }
    }

    private static final List<Event> ALL = List.of(
            new Event("TRAINING_ATTENDANCE_SENT", "Attendance List Received", "The organizer sent the attendance list of a training to QA. The e-mail carries the list (APD.0117) as a PDF.", "MEDIUM"),
            new Event("TRAINING_DUE_SOON", "Training Due Soon", "A training the person has to attend is coming up.", "MEDIUM"),
            new Event("TRAINING_IMPACT_WAITING", "Document Impact Waiting", "Documents wait for the training matrix to be updated.", "MEDIUM"),
            new Event("TRAINING_IMPACT_ASSESSMENT_REQUIRED", "Impact Assessment Required", "Once, to the Department Head of each department that must assess a new or revised document that requires training (and to the people who hold the permission when the head cannot assess): the document needs the assessment of its impact on the training matrix (SOP.0003 5.3.1), before the training is developed and implemented.", "MEDIUM"),
            new Event("TRAINING_IMPACT_ASSESSMENT_OVERDUE", "Impact Assessment Blocks the Training", "Once, when the revision of a document that requires training was approved and the impact on the training matrix is still not assessed: the participants cannot be notified until it is.", "HIGH"),
            new Event("TRAINING_REQUIRED_LIST_SUBMITTED", "Training List Received", "A department that needs training on a document sent Document Control the list of the people to be trained (SOP.0003 5.3.4). In the application and by e-mail, to the people who confirm trainings for the department.", "MEDIUM"),
            new Event("TRAINING_INVITED", "Invited to Training", "A person is invited to attend a training.", "MEDIUM"),
            new Event("TRAINING_JOB_DESCRIPTION_CHANGED", "Job Description Changed", "Once for each change, to the head of the department of a Work Position whose job description changed: the training matrix is reviewed and updated if needed (SOP.0003 5.3.1).", "MEDIUM"),
            new Event("TRAINING_RETRAINING_LIMIT_PASSED", "Retraining Limit Passed", "To the head of the department of the person and the head of QA when a person fails more often than the retraining allowed in Training Properties. Nothing is blocked.", "HIGH"),
            new Event("TRAINING_JOB_ACCEPTED", "Job Assignment Accepted", "The person accepted a job assignment; the assignor is told.", "LOW"),
            new Event("TRAINING_JOB_RETURNED", "Job Assignment Returned", "The person returned a job assignment with a reason; the assignor is told and corrects it.", "MEDIUM"),
            new Event("TRAINING_EQUIPMENT_REQUESTED", "Practical Training: Prepare Equipment", "To the heads of the departments concerned when a practical session is notified, moved or cancelled: the equipment and conditions are prepared (SOP.0003 5.3.6).", "MEDIUM"),
            new Event("TRAINING_JOB_WAITING", "Job Assignment Waiting", "A job assignment waits for the person to accept.", "MEDIUM"),
            new Event("TRAINING_LEGACY_IMPORTED", "Paper Document Imported", "A document was imported from paper and its training evidence must be verified.", "MEDIUM"),
            new Event("TRAINING_MAKEUP_PENDING", "Make-up Training Pending", "Absent people have no make-up training yet.", "MEDIUM"),
            new Event("TRAINING_MAKEUP_PENDING_HEAD", "Absent People Not Yet Trained", "Every week, to the head of the department of people who were absent in a training and are not yet in a make-up training: the head makes sure they are trained before they work alone on it (SOP.0003 5.1). Never to a head who organized the training (told by Make-up Training Pending).", "MEDIUM"),
            new Event("TRAINING_OVERDUE", "Training Overdue", "A training the person has to attend is overdue.", "HIGH"),
            new Event("TRAINING_MATRIX_REVIEW_DUE", "Matrix Review Due", "The training matrix of a department is due for its yearly review before the annual training requirement.", "MEDIUM"),
            new Event("TRAINING_PERSONNEL_EVENT", "Training Review Needed", "A new employee, a return after a long absence, a transfer or a change of position needs a training review.", "HIGH"),
            new Event("TRAINING_PERIODIC_REQUIREMENT_DUE", "Periodic Training Requirement Due", "Periodic training of reviewed documents is not requested.", "MEDIUM"),
            new Event("TRAINING_VENUE_REQUESTED", "Training Room to Prepare", "To the people who prepare the training room (named in Training Properties), when a training with a session held on site is notified (SOP.0003 5.3.6).", "MEDIUM"),
            new Event("TRAINING_VENUE_CHANGED", "Training Room Booking Changed", "To the people who prepare the training room, when the day or the place of a session they were told of changes.", "HIGH"),
            new Event("TRAINING_VENUE_RELEASED", "Training Room No Longer Needed", "To the people who prepare the training room, when a session they were told of is cancelled or no longer held on site.", "HIGH"),
            new Event("TRAINING_PREPARATION_ASSIGNED", "Training Preparation Assigned", "The person is asked to prepare the content of a training.", "MEDIUM"),
            new Event("TRAINING_QA_CONFIRM_WAITING", "Results Waiting for QA", "Training results wait for QA to confirm.", "MEDIUM"),
            new Event("TRAINING_QA_LIST_LATE", "QA List Late", "The attendance list for QA is late.", "HIGH"),
            new Event("TRAINING_QA_LIST_TODAY", "QA List Due Today", "The attendance list must be sent to QA today.", "MEDIUM"),
            new Event("TRAINING_READ_DUE_SOON", "Reading Due Soon", "The person has to read and sign a document, and the time is running out.", "MEDIUM"),
            new Event("TRAINING_READ_REMINDER", "Reading Reminder", "The person is asked to read and sign a document.", "MEDIUM"),
            new Event("TRAINING_REQUIREMENT_DUE", "Training Requirement Not Approved", "The training requirement of a year is not approved yet.", "MEDIUM"),
            new Event("TRAINING_REQUIREMENT_LINE_MOVED_AUTO", "Topic Moved to the Next Month", "A topic of an approved annual training requirement was not completed in its month and the system moved it to the month immediately following (SOP.0003 5.3.6): the people who prepared the requirement and who organize the training are told.", "LOW"),
            new Event("TRAINING_REQUIREMENT_LINE_MOVED", "Requirement Line Moved", "A line of a training requirement moved to another month.", "LOW"),
            new Event("TRAINING_REVIEW_CLOSE_DUE", "Review Waiting to Be Closed", "A personnel review waits for the person to close it.", "MEDIUM"),
            new Event("TRAINING_REVIEW_OPEN_DUE", "Review Still Open", "A personnel review still has items to do.", "MEDIUM"),
            new Event("TRAINING_REVIEW_READY", "Review Ready to Close", "A personnel review is ready to be closed.", "MEDIUM"),
            new Event("TRAINING_STEP_ASSIGNED", "Training Step Assigned", "A step of a training process is assigned to the person.", "HIGH"),
            new Event("TRAINING_STEP_REASSIGNED", "Training Step Handed Over", "A step was taken from the person and given to someone else.", "MEDIUM"),
            new Event("TRAINING_STEP_WAITING", "Training Step Waiting", "A step of a training process waits for the person.", "MEDIUM"),
            new Event("TRAINING_SUBMITTED_TO_QA", "Training Submitted to QA", "The results of a training were submitted and wait for QA. The e-mail carries the results as a PDF.", "MEDIUM"),
            new Event("TRAINING_WORK_SUSPENDED", "Work Suspended", "The work of the person was suspended after a failed assessment.", "HIGH"),
            new Event("TRAINING_RESULTS_DUE_TODAY", "Results Due Today", "The results of a training are due today.", "MEDIUM"),
            new Event("TRAINING_ATTENDANCE_NOT_RECORDED", "Attendance Not Recorded", "A session passed its day and no attendance is recorded; the organizer and the trainer are reminded once a week.", "MEDIUM"),
            new Event("TRAINING_RESULTS_LATE", "Results Late", "The results of a training are late.", "HIGH"),
            new Event("TRAINING_CANCELLED", "Training Cancelled", "A training was cancelled.", "HIGH"),
            new Event("TRAINING_COMPLETED", "Training Completed", "A training was confirmed as completed.", "LOW"),
            new Event("TRAINING_REVISION_READY", "Revision Training Ready to Complete", "QA confirmed the training of a document revision: the people of Document Control who may complete the training of the revision are told, in the application and by e-mail, with a link to the revision.", "MEDIUM"),
            new Event("TRAINING_RECORDS_PRINT_REMINDER", "Print Personal Training Records", "Once for each person and year, to the people who print the personal training records (QA): in the month chosen in Training Properties, the people whose record of the last year was not printed (SOP.0003 5.3.10).", "MEDIUM"),
            new Event("TRAINING_RECORD_UPDATED", "Personal Training Record Updated", "To the head of the unit of an employee whose personal training record (APD.0014) changed: the file is attached, once for each change (SOP.0003 5.3.10).", "LOW"),
            new Event("TRAINING_TERM_PASSED", "Training Beyond 10 Days", "Once, to the trainers, the head of the department that organizes the training and the people who receive the attendance lists (QA): the revision of a new or upgraded document was approved more than 10 days ago and its training is still not completed (SOP.0003 5.1.3: the training should be completed within 10 days of the approval).", "MEDIUM"),
            new Event("TRAINING_COMPLETED_LATE", "Training Completed After 10 Days", "Once, to the people who receive the attendance lists (QA): the training of a new or upgraded document was confirmed as completed on a day later than 10 days after the approval of the document (SOP.0003 5.1.3).", "MEDIUM"),
            new Event("TRAINING_CONTENT_APPROVED", "Training Content Approved", "The content of a training was approved.", "MEDIUM"),
            new Event("TRAINING_CONTENT_REJECTED", "Training Content Rejected", "An approver rejected the content of a training; it returns to Planned.", "HIGH"),
            new Event("TRAINING_SESSION_CANCELLED", "Training Session Cancelled", "A session that people or its trainer had already been told about was cancelled before the training. To the people on the list of the session who had been told and to the trainer who had been told (not to the person who cancelled it).", "MEDIUM"),
            new Event("TRAINING_SESSION_CHANGED", "Training Session Updated", "A short in-app result for the person who runs the training: a session was postponed, cancelled or given another trainer. The people concerned are told by e-mail by the events of the change.", "LOW"),
            new Event("TRAINING_TRAINER_ASSIGNED", "Training Trainer Assigned", "E-mail to the trainer of a session when the training is notified (and again, when the trainer was changed after an earlier notice): the session, the day, the place and who it is taken over from.", "MEDIUM"),
            new Event("TRAINING_TRAINER_REMOVED", "Training Trainer Removed", "E-mail to the trainer who had been told of a session and is replaced when the training is notified again: the session and who takes it over.", "MEDIUM"),
            new Event("TRAINING_POSTPONED", "Training Session Postponed", "A session of a training that people and its trainer had already been told about was postponed to another day. To the people on the list of the session who had been told and to the trainer who had been told (not to the person who postponed it).", "HIGH"),
            new Event("TRAINING_RECORDED", "Training Recorded", "The training was recorded in the training record of the person.", "LOW"),
            new Event("TRAINING_REQUIREMENT_COPY_SENT", "Requirement Copy Sent", "To the Department Head of each department a copy of an approved training requirement is sent to, and again each time the sender presses Remind (SOP.0003 5.3.2).", "MEDIUM"),
            new Event("TRAINING_REQUIREMENT_APPROVED", "Training Requirement Approved", "A training requirement was approved.", "MEDIUM"),
            new Event("TRAINING_REQUIREMENT_REJECTED", "Training Requirement Sent Back", "A training requirement was sent back.", "HIGH"),
            new Event("TRAINING_MATRIX_APPROVED", "Training Matrix Reviewed", "A training matrix was reviewed and is effective.", "MEDIUM"),
            new Event("TRAINING_MATRIX_REJECTED", "Training Matrix Sent Back", "A training matrix was sent back.", "HIGH"));

    private TrainingNotificationEvents() {
    }

    public static List<Event> all() {
        return ALL;
    }

    /** TRAINING_STEP_ASSIGNED is training.step_assigned in the registry. */
    public static String registryCode(String code) {
        String rest = code == null ? "" : code.trim();
        if (rest.toUpperCase(Locale.ROOT).startsWith("TRAINING_")) rest = rest.substring("TRAINING_".length());
        return "training." + rest.toLowerCase(Locale.ROOT);
    }
}
