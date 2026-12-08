package com.eqms.service;

import com.eqms.auth.CurrentUserService;
import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.DocumentRevisionRecord;
import com.eqms.entity.UserAccount;
import com.eqms.util.SourceChecksum;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.List;

/**
 * Puts every refused revision source file in the Audit Trail (DEC-DOC-2026-12-08-02). The record is written in its own transaction: the refusal rolls back the action
 * that met the file, and the record of it must stay.
 */
@Service
public class RevisionSourceIntegrityAuditService {

    public static final String ACTION = "REVISION_SOURCE_INTEGRITY_MISMATCH";

    private final AuditTrailService auditTrailService;
    private final CurrentUserService currentUserService;
    private final TransactionTemplate ownTransaction;

    public RevisionSourceIntegrityAuditService(AuditTrailService auditTrailService, CurrentUserService currentUserService, PlatformTransactionManager transactionManager) {
        this.auditTrailService = auditTrailService;
        this.currentUserService = currentUserService;
        this.ownTransaction = new TransactionTemplate(transactionManager);
        this.ownTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @PostConstruct
    void listen() {
        SourceChecksum.onRefusal(this::record);
    }

    void record(DocumentRevisionRecord revision, String storedChecksum) {
        // the editor's file request and the background jobs have no signed-in user: the system is then the actor
        UserAccount actor = signedInUser();
        ownTransaction.executeWithoutResult(status -> {
            String state = revision.getStatus() == null ? null : revision.getStatus().getCode();
            String comment = "The stored source file does not match the checksum recorded for the revision. The file was not used.";
            List<AuditTrailChangeResponse> changes = List.of(new AuditTrailChangeResponse("sourceFileChecksum", revision.getSourceFileChecksum(), storedChecksum));
            if (actor == null) {
                auditTrailService.logSystem("REVISION", revision.getRevisionName(), revision.getId(), ACTION, state, state, comment, changes);
            } else {
                auditTrailService.logAs(actor, "REVISION", revision.getRevisionName(), revision.getId(), ACTION, state, state, comment, changes);
            }
        });
    }

    private UserAccount signedInUser() {
        try {
            return currentUserService.requireCurrentUser();
        } catch (RuntimeException noUser) {
            return null;
        }
    }
}
