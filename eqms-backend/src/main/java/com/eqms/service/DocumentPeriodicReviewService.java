package com.eqms.service;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.DocumentRecord;
import com.eqms.entity.UserAccount;
import com.eqms.util.DateTimeFormatUtils;
import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * The periodic review of an effective document (SOP.0001 5.3.6), recorded by the Document Control Officer: the review is signed and kept. When nothing has to change, the review date and the
 * expiry date move on by the review cycle of the document, counted from the day of the review; when a change is needed, the review is recorded and the Officer opens the next revision (Upgrade),
 * the dates stay until that revision is effective. A document whose date has passed is reminded (Author, Owner and the Document Control Officers, every week) until the review is recorded; there is no deviation form yet.
 */
@Service
public class DocumentPeriodicReviewService {
    public static final String NO_CHANGE = "NO_CHANGE";
    public static final String NEEDS_CHANGE = "NEEDS_CHANGE";

    public record Request(String outcome, String reviewedOn, String comment, String signatureToken) {}

    private final JdbcTemplate jdbc;
    private final DocumentAuthorizationService documents;
    private final ElectronicSignatureService signatures;
    private final AuditTrailService audit;
    @PersistenceContext
    private EntityManager entityManager;

    public DocumentPeriodicReviewService(JdbcTemplate jdbc, DocumentAuthorizationService documents, ElectronicSignatureService signatures, AuditTrailService audit) {
        this.jdbc = jdbc;
        this.documents = documents;
        this.signatures = signatures;
        this.audit = audit;
    }

    /** The reviews recorded for a document, newest first. */
    @Transactional(readOnly = true)
    public List<Map<String, Object>> history(UserAccount actor, UUID documentId) {
        DocumentRecord document = entityManager.find(DocumentRecord.class, documentId);
        if (document == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Document not found");
        if (!documents.canViewDocument(actor, document)) throw new AccessDeniedException("Document access denied");
        return jdbc.queryForList("""
            select r.id, r.reviewed_on, r.outcome, r.comment, r.previous_review_date, r.new_review_date, r.recorded_at, u.full_name as recorded_by_name
              from document_periodic_reviews r join app_users u on u.id = r.recorded_by where r.document_id = ? order by r.recorded_at desc
            """, documentId).stream().map(DocumentPeriodicReviewService::camel).toList();
    }

    @Transactional
    public Map<String, Object> record(UserAccount actor, UUID documentId, Request request) {
        DocumentRecord document = entityManager.find(DocumentRecord.class, documentId, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (document == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Document not found");
        if (!documents.canManageDocumentWorkspace(actor)) throw new AccessDeniedException("Only Document Control records the periodic review of a document.");
        if (document.isTemplate() || document.getStatus() == null || !"ACTIVE".equals(document.getStatus().getCode())) throw new IllegalArgumentException("Only an active document has a periodic review.");
        if (request == null || (!NO_CHANGE.equals(request.outcome()) && !NEEDS_CHANGE.equals(request.outcome()))) throw new IllegalArgumentException("PERIODIC_REVIEW_OUTCOME_INVALID");
        if (!StringUtils.hasText(request.signatureToken())) throw new IllegalArgumentException("A signature is required to record the periodic review.");
        LocalDate today = LocalDate.now(DateTimeFormatUtils.ZONE);
        LocalDate reviewedOn = StringUtils.hasText(request.reviewedOn()) ? LocalDate.parse(request.reviewedOn().trim()) : today;
        if (reviewedOn.isAfter(today)) throw new IllegalArgumentException("The review date cannot be in the future.");
        LocalDate before = document.getReviewDate();
        LocalDate after = before;
        if (NO_CHANGE.equals(request.outcome())) {
            Integer cycle = document.getPeriodicReviewCycle();
            if (cycle == null || cycle < 1) throw new IllegalArgumentException("The document has no Periodic Review Cycle (Months): set it before recording a review without change.");
            after = reviewedOn.plusMonths(cycle);
            jdbc.update("update documents set review_date = ?, valid_until = ?, updated_at = now() where id = ?", java.sql.Date.valueOf(after), java.sql.Date.valueOf(after), documentId);
            jdbc.update("update document_revisions set valid_until = ? where document_id = ? and status_code = 'EFFECTIVE'", java.sql.Date.valueOf(after), documentId);
        }
        var signature = signatures.createEntitySignature("documents", documentId, document.getDocumentNumber(), actor, request.signatureToken(), "PERIODIC_REVIEW_RECORDED",
                "Periodic review recorded: " + (NO_CHANGE.equals(request.outcome()) ? "no change" : "a change is needed"), request.comment(),
                before == null ? null : DateTimeFormatUtils.formatDate(before), after == null ? null : DateTimeFormatUtils.formatDate(after));
        UUID id = UUID.randomUUID();
        jdbc.update("insert into document_periodic_reviews(id, document_id, reviewed_on, outcome, comment, previous_review_date, new_review_date, recorded_by, signature_id) values (?,?,?,?,?,?,?,?,?)",
                id, documentId, java.sql.Date.valueOf(reviewedOn), request.outcome(), StringUtils.hasText(request.comment()) ? request.comment().trim() : null,
                before == null ? null : java.sql.Date.valueOf(before), after == null ? null : java.sql.Date.valueOf(after), actor.getId(), signature.getId());
        audit.logAs(actor, "DOCUMENT", document.getDocumentNumber() + " - " + document.getDocumentName(), documentId, "PERIODIC_REVIEW_RECORDED", null, null,
                "Periodic review recorded on " + DateTimeFormatUtils.formatDate(reviewedOn) + ": " + (NO_CHANGE.equals(request.outcome()) ? "no change, the review date moves to " + DateTimeFormatUtils.formatDate(after) : "a change is needed (a revision is to be opened)"),
                List.of(new AuditTrailChangeResponse("Review Date", before == null ? null : DateTimeFormatUtils.formatDate(before), after == null ? null : DateTimeFormatUtils.formatDate(after))));
        return Map.of("id", id, "outcome", request.outcome(), "reviewedOn", reviewedOn.toString(), "newReviewDate", after == null ? "" : after.toString(), "needsChange", NEEDS_CHANGE.equals(request.outcome()));
    }

    /** The names of the columns as the screens read them (documentNumber, reviewDate, ...). */
    private static Map<String, Object> camel(Map<String, Object> row) {
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        row.forEach((key, value) -> {
            StringBuilder name = new StringBuilder();
            boolean up = false;
            for (char c : key.toCharArray()) {
                if (c == '_') { up = true; continue; }
                name.append(up ? Character.toUpperCase(c) : c);
                up = false;
            }
            out.put(name.toString(), value instanceof java.sql.Date date ? date.toLocalDate().toString() : value);
        });
        return out;
    }
}
