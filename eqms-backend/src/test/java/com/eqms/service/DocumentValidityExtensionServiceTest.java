package com.eqms.service;

import com.eqms.entity.ControlledCopyDistributionBatch;
import com.eqms.entity.ControlledCopyRecord;
import com.eqms.entity.UserAccount;
import com.eqms.repository.ControlledCopyDistributionBatchRepository;
import com.eqms.repository.ControlledCopyRepository;
import com.eqms.util.DateTimeFormatUtils;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** SOP.0001 5.3.6: after a review without change the distributed copies stay in use until the document expires, so their expiry moves with it. */
class DocumentValidityExtensionServiceTest {

    private final ControlledCopyRepository copies = mock(ControlledCopyRepository.class);
    private final ControlledCopyDistributionBatchRepository batches = mock(ControlledCopyDistributionBatchRepository.class);
    private final DocumentValidityExtensionService service = new DocumentValidityExtensionService(copies, batches, mock(AuditTrailService.class));

    private static final LocalDate BEFORE = LocalDate.of(2027, 1, 15);
    private static final LocalDate AFTER = LocalDate.of(2029, 12, 10);

    private static Instant start(LocalDate day) { return day.atStartOfDay(DateTimeFormatUtils.ZONE).toInstant(); }

    private static ControlledCopyRecord copy(String status, LocalDate expiry) {
        ControlledCopyRecord copy = new ControlledCopyRecord();
        copy.setStatusCode(status);
        copy.setValidUntil(BEFORE);
        copy.setHasExpiryDate(true);
        copy.setExpiryDate(start(expiry));
        copy.setExpiryReminderSentAt(Instant.now());
        return copy;
    }

    @Test
    void copiesThatFollowTheDocumentMoveWithItAndTheOthersDoNot() {
        UUID document = UUID.randomUUID();
        ControlledCopyRecord following = copy("DISTRIBUTED", BEFORE);
        ControlledCopyRecord shorter = copy("DISTRIBUTED", BEFORE.minusMonths(6));
        ControlledCopyRecord obsoleted = copy("OBSOLETED", BEFORE);
        ControlledCopyDistributionBatch batch = new ControlledCopyDistributionBatch();
        batch.setExpiryDate(start(BEFORE));
        when(copies.findAllByRevision_Document_IdOrderByCreatedAtDesc(document)).thenReturn(List.of(following, shorter, obsoleted));
        when(batches.findAllByDocument_Id(document)).thenReturn(List.of(batch));

        service.extend(document, BEFORE, AFTER, new UserAccount());

        assertThat(following.getValidUntil()).isEqualTo(AFTER);
        assertThat(following.getExpiryDate()).isEqualTo(start(AFTER));
        assertThat(following.getExpiryReminderSentAt()).isNull();
        // the person chose a shorter life for this copy: the choice stays
        assertThat(shorter.getExpiryDate()).isEqualTo(start(BEFORE.minusMonths(6)));
        assertThat(obsoleted.getValidUntil()).isEqualTo(BEFORE);
        assertThat(obsoleted.getExpiryDate()).isEqualTo(start(BEFORE));
        assertThat(batch.getExpiryDate()).isEqualTo(start(AFTER));
    }
}
