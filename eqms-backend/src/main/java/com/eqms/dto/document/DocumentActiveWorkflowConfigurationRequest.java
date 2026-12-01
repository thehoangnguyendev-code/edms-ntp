package com.eqms.dto.document;

import java.util.List;

/** DCO-managed setup for the next revision of an Active document. */
public record DocumentActiveWorkflowConfigurationRequest(
        List<String> reviewerUserIds,
        List<String> approverUserIds,
        List<String> relatedDocumentIds,
        List<String> correlatedDocumentIds,
        String reviewDate,
        Boolean requiresTraining,
        Integer trainingPeriodDays,
        String authorUserId,
        List<String> coAuthorUserIds,
        Integer periodicReviewCycle,
        Integer periodicReviewNotification,
        String description,
        // The departments the next revision is distributed to (the Distribution List); null leaves the list as it is.
        List<String> distributionDepartmentIds,
        // The one-time token of the electronic signature that confirms the configuration. Saving it is what tells the Author to upload the revision.
        String signatureToken,
        // Why the person signs (optional, shown with the signature).
        String reason
) {
    /** The shape the record had before the electronic signature. */
    public DocumentActiveWorkflowConfigurationRequest(
            List<String> reviewerUserIds, List<String> approverUserIds, List<String> relatedDocumentIds, List<String> correlatedDocumentIds, String reviewDate,
            Boolean requiresTraining, Integer trainingPeriodDays, String authorUserId, List<String> coAuthorUserIds,
            Integer periodicReviewCycle, Integer periodicReviewNotification, String description, List<String> distributionDepartmentIds) {
        this(reviewerUserIds, approverUserIds, relatedDocumentIds, correlatedDocumentIds, reviewDate, requiresTraining, trainingPeriodDays,
                authorUserId, coAuthorUserIds, periodicReviewCycle, periodicReviewNotification, description, distributionDepartmentIds, null, null);
    }

    /** The shape the record had before the Distribution List. */
    public DocumentActiveWorkflowConfigurationRequest(
            List<String> reviewerUserIds, List<String> approverUserIds, List<String> relatedDocumentIds, List<String> correlatedDocumentIds, String reviewDate,
            Boolean requiresTraining, Integer trainingPeriodDays, String authorUserId, List<String> coAuthorUserIds,
            Integer periodicReviewCycle, Integer periodicReviewNotification, String description) {
        this(reviewerUserIds, approverUserIds, relatedDocumentIds, correlatedDocumentIds, reviewDate, requiresTraining, trainingPeriodDays,
                authorUserId, coAuthorUserIds, periodicReviewCycle, periodicReviewNotification, description, null, null, null);
    }
}
