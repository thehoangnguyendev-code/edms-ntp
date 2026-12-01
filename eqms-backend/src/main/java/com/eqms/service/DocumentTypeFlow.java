package com.eqms.service;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.DocumentType;
import org.springframework.stereotype.Component;

/**
 * Which stages of the life of a document its Document Type skips (owner decision 2026-11-30): Review, Approval and Training. The one place that answers, so that the creation of the
 * document, the submission, the approval, the training hooks and the stepper cannot disagree. A document or a revision without a type (a test fixture) skips nothing.
 */
@Component
public class DocumentTypeFlow {

    public boolean skipReview(DocumentRecord document) {
        DocumentType type = document == null ? null : document.getDocumentType();
        return type != null && type.isSkipReview();
    }

    public boolean skipApproval(DocumentRecord document) {
        DocumentType type = document == null ? null : document.getDocumentType();
        return type != null && type.isSkipApproval();
    }

    public boolean skipTraining(DocumentRecord document) {
        DocumentType type = document == null ? null : document.getDocumentType();
        return type != null && type.isSkipTraining();
    }

    public boolean skipReview(DocumentRevisionRecord revision) { return revision != null && skipReview(revision.getDocument()); }

    public boolean skipApproval(DocumentRevisionRecord revision) { return revision != null && skipApproval(revision.getDocument()); }

    public boolean skipTraining(DocumentRevisionRecord revision) { return revision != null && skipTraining(revision.getDocument()); }
}
