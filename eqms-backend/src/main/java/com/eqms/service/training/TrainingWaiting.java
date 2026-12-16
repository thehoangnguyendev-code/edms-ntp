package com.eqms.service.training;

/**
 * "Waiting for me": the conditions that the lists of Training Management filter by and that the counts of the menu therefore show, written once so that the two cannot differ.
 * A step is waiting when it is assigned to the person and still open; the second approver of a content is assigned only after the first, so a step that is not yet their turn is not counted.
 * What was sent back waits for the person who has to correct it, until it is sent again (owner request 2026-12-16).
 * Every {@code ?} of a condition is the id of the signed-in person; {@code idColumn} is a fixed column written by the service, never a value of the request.
 */
public final class TrainingWaiting {
    /** The name of the filter in the query of a list. */
    public static final String PARAM = "waitingForMe";

    /** The closer is chosen when the review is opened, but the review waits for them only once no item is pending. */
    static final String NOT_BEFORE_READY = " and (a.object_type <> 'TRAINING_PERSONNEL_REVIEW' or not exists (select 1 from training_personnel_review_items wi where wi.review_id = a.object_id and training_review_item_state(wi.review_id, wi.item_code) = 'PENDING'))";

    private TrainingWaiting() {}

    static String assigned(String objectType, String idColumn) {
        return "exists (select 1 from training_approval_assignments wa where wa.object_type = '" + objectType + "' and wa.object_id = " + idColumn
                + " and wa.status = 'PENDING' and wa.assignee_user_id = ?)";
    }

    /** Two parameters: an open step of the requirement, or a requirement of the person that was rejected. */
    static String requirement(String alias) {
        return "(" + assigned("TRAINING_REQUIREMENT", alias + ".id") + " or (" + alias + ".status = 'DRAFT' and " + alias + ".reject_reason is not null and " + alias + ".prepared_by = ?))";
    }

    /** Two parameters: an open step of a version of the matrix, or a version of the person that was rejected. */
    static String matrix(String idColumn) {
        return "exists (select 1 from training_matrix_versions wv where wv.matrix_id = " + idColumn + " and (" + assigned("TRAINING_MATRIX_VERSION", "wv.id")
                + " or (wv.status = 'DRAFT' and wv.reject_reason is not null and wv.prepared_by = ?)))";
    }

    /** Content that was rejected and not submitted again: submitting assigns a newer approval step. Two parameters: who organizes. */
    private static String contentSentBack(String idColumn) {
        return "exists (select 1 from training_activities sb where sb.id = " + idColumn + " and sb.status = 'PLANNED' and (sb.created_by = ? or sb.list_prepared_by = ?)"
                + " and exists (select 1 from training_approval_assignments rj where rj.object_type = 'TRAINING_ACTIVITY' and rj.object_id = sb.id and rj.step_code like 'CONTENT_APPROVE%'"
                + " and rj.status = 'CANCELLED' and rj.reason is not null and not exists (select 1 from training_approval_assignments nx where nx.object_type = rj.object_type and nx.object_id = rj.object_id"
                + " and nx.step_code like 'CONTENT_APPROVE%' and nx.assigned_at > rj.assigned_at)))";
    }

    /** Four parameters: a step of the activity, a trainer exception of one of its trainers, or content that was sent back to its organizer. */
    static String activity(String idColumn) {
        return "(" + assigned("TRAINING_ACTIVITY", idColumn) + " or exists (select 1 from training_trainer_exceptions wt join training_approval_assignments wa on wa.object_type = 'TRAINING_TRAINER_EXCEPTION' and wa.object_id = wt.id"
                + " where wt.activity_id = " + idColumn + " and wa.status = 'PENDING' and wa.assignee_user_id = ?) or " + contentSentBack(idColumn) + ")";
    }

    /** Two parameters: a signing step, or the acceptance of one's own job assignment. */
    static String jobAssignment() {
        return "(" + assigned("TRAINING_JOB_ASSIGNMENT", "j.id") + " or (j.person_user_id = ? and j.status = 'PENDING_RECEIVER'))";
    }

    /** One parameter. */
    static String personnelReview() {
        return "(r.status = 'OPEN' and not exists (select 1 from training_personnel_review_items wi where wi.review_id = r.id and training_review_item_state(wi.review_id, wi.item_code) = 'PENDING') and "
                + assigned("TRAINING_PERSONNEL_REVIEW", "r.id") + ")";
    }
}
