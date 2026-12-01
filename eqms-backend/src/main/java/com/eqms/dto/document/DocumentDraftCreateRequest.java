package com.eqms.dto.document;

import jakarta.validation.constraints.NotBlank;

import java.util.List;

public record DocumentDraftCreateRequest(
        String documentName,
        String titleLocalLanguage,
        String documentType,
        String author,
        String businessUnit,
        String department,
        String knowledgeBase,
        String subType,
        Integer periodicReviewCycle,
        Integer periodicReviewNotification,
        String language,
        Boolean requiresTraining,
        Integer trainingPeriodDays,
        String trainingPlannedDate,
        String trainingPeriodEndDate,
        String trainingCompletionDate,
        String reviewDate,
        String description,
        Boolean isTemplate,
        List<String> coAuthorIds,
        List<String> reviewerUserIds,
        List<String> approverUserIds,
        List<String> relatedDocumentIds,
        List<String> correlatedDocumentIds,
        // Legacy Import only (see DocumentService#applyDraftFields): honored solely when the
        // caller may create documents (documents.document.create), silently ignored otherwise -- an ordinary
        // caller sending none of these gets exactly today's auto-generated document number.
        String legacyDocumentNumber,
        String legacyOriginalEffectiveDate,
        String legacyJustification,
        // Manual numbering (Document Properties > Numbering): the Document Number / Training Number the creator typed.
        // Used only while the matching entry mode is MANUAL; sending one while it is AUTO is refused.
        String manualDocumentNumber,
        String manualTrainingNumber,
        // The departments the document is distributed to (the Distribution List). Each department head assesses the impact of the document on the training matrix (SOP.0003 5.3.1).
        // Null leaves the list as it is; the department of the document is always on it.
        List<String> distributionDepartmentIds
) {
    public DocumentDraftCreateRequest(
            String documentName, String titleLocalLanguage, String documentType, String author, String businessUnit,
            String department, String knowledgeBase, String subType, Integer periodicReviewCycle,
            Integer periodicReviewNotification, String language, Boolean requiresTraining, Integer trainingPeriodDays,
            String trainingPlannedDate, String trainingPeriodEndDate,
            String trainingCompletionDate, String reviewDate, String description, Boolean isTemplate,
            List<String> coAuthorIds, List<String> reviewerUserIds, List<String> approverUserIds,
            List<String> relatedDocumentIds, List<String> correlatedDocumentIds, String legacyDocumentNumber,
            String legacyOriginalEffectiveDate, String legacyJustification) {
        this(documentName, titleLocalLanguage, documentType, author, businessUnit, department, knowledgeBase, subType,
                periodicReviewCycle, periodicReviewNotification, language, requiresTraining, trainingPeriodDays,
                trainingPlannedDate, trainingPeriodEndDate, trainingCompletionDate, reviewDate,
                description, isTemplate, coAuthorIds, reviewerUserIds, approverUserIds, relatedDocumentIds,
                correlatedDocumentIds, legacyDocumentNumber, legacyOriginalEffectiveDate, legacyJustification, null, null, null);
    }

    /** The shape the record had before the Distribution List: no list is given. */
    public DocumentDraftCreateRequest(
            String documentName, String titleLocalLanguage, String documentType, String author, String businessUnit,
            String department, String knowledgeBase, String subType, Integer periodicReviewCycle,
            Integer periodicReviewNotification, String language, Boolean requiresTraining, Integer trainingPeriodDays,
            String trainingPlannedDate, String trainingPeriodEndDate,
            String trainingCompletionDate, String reviewDate, String description, Boolean isTemplate,
            List<String> coAuthorIds, List<String> reviewerUserIds, List<String> approverUserIds,
            List<String> relatedDocumentIds, List<String> correlatedDocumentIds, String legacyDocumentNumber,
            String legacyOriginalEffectiveDate, String legacyJustification, String manualDocumentNumber, String manualTrainingNumber) {
        this(documentName, titleLocalLanguage, documentType, author, businessUnit, department, knowledgeBase, subType,
                periodicReviewCycle, periodicReviewNotification, language, requiresTraining, trainingPeriodDays,
                trainingPlannedDate, trainingPeriodEndDate, trainingCompletionDate, reviewDate,
                description, isTemplate, coAuthorIds, reviewerUserIds, approverUserIds, relatedDocumentIds,
                correlatedDocumentIds, legacyDocumentNumber, legacyOriginalEffectiveDate, legacyJustification, manualDocumentNumber, manualTrainingNumber, null);
    }
}
