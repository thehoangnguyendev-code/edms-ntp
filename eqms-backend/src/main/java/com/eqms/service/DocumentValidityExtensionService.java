package com.eqms.service;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import com.eqms.entity.ControlledCopyDistributionBatch;
import com.eqms.entity.ControlledCopyRecord;
import com.eqms.entity.UserAccount;
import com.eqms.repository.ControlledCopyDistributionBatchRepository;
import com.eqms.repository.ControlledCopyRepository;
import com.eqms.util.DateTimeFormatUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * When the Valid Until of a document moves (a periodic review without change, SOP.0001 5.3.6), the copies that are in use stay in use until the new day. Only what follows the document moves: a copy that
 * was given a shorter life keeps it.
 */
@Service
public class DocumentValidityExtensionService {
    private static final Set<String> IN_USE = Set.of("READY_FOR_DISTRIBUTION", "DISTRIBUTED");

    private final ControlledCopyRepository copies;
    private final ControlledCopyDistributionBatchRepository batches;
    private final AuditTrailService audit;

    public DocumentValidityExtensionService(ControlledCopyRepository copies, ControlledCopyDistributionBatchRepository batches, AuditTrailService audit) {
        this.copies = copies;
        this.batches = batches;
        this.audit = audit;
    }

    @Transactional
    public void extend(UUID documentId, LocalDate previous, LocalDate next, UserAccount actor) {
        if (previous == null || next == null || next.equals(previous)) return;
        Instant before = startOf(previous), after = startOf(next);
        for (ControlledCopyRecord copy : copies.findAllByRevision_Document_IdOrderByCreatedAtDesc(documentId)) {
            if (copy.getStatusCode() == null || !IN_USE.contains(copy.getStatusCode().trim().toUpperCase(java.util.Locale.ROOT))) continue;
            List<AuditTrailChangeResponse> changes = new ArrayList<>();
            if (previous.equals(copy.getValidUntil())) {
                copy.setValidUntil(next);
                changes.add(new AuditTrailChangeResponse("Valid Until", DateTimeFormatUtils.formatDate(previous), DateTimeFormatUtils.formatDate(next)));
            }
            if (before.equals(copy.getExpiryDate())) {
                copy.setExpiryDate(after);
                copy.setExpiryReminderSentAt(null);
                changes.add(new AuditTrailChangeResponse("Expiry Date", DateTimeFormatUtils.formatDate(previous), DateTimeFormatUtils.formatDate(next)));
            }
            if (changes.isEmpty()) continue;
            copies.save(copy);
            audit.logAs(actor, "Controlled Copy", copy.getControlledCopyNumber(), copy.getId(), "UPDATE", null, null,
                    "The document was extended by its periodic review", changes);
        }
        for (ControlledCopyDistributionBatch batch : batches.findAllByDocument_Id(documentId)) {
            if (!before.equals(batch.getExpiryDate())) continue;
            batch.setExpiryDate(after);
            batches.save(batch);
        }
    }

    private static Instant startOf(LocalDate day) {
        return day.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant();
    }
}
