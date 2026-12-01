package com.eqms;

import com.eqms.entity.DocumentRecord;
import com.eqms.entity.DocumentType;
import com.eqms.service.DocumentTypeFlow;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Owner decision 2026-11-30: the Document Type says which stages (Review, Approval, Training) its documents skip. */
class DocumentTypeFlowTest {

    private final DocumentTypeFlow flow = new DocumentTypeFlow();

    private static DocumentRecord documentOf(boolean review, boolean approval, boolean training) {
        DocumentType type = new DocumentType();
        type.setSkipReview(review);
        type.setSkipApproval(approval);
        type.setSkipTraining(training);
        DocumentRecord document = new DocumentRecord();
        document.setDocumentType(type);
        return document;
    }

    @Test
    void eachFlagIsReadOnItsOwn() {
        for (int mask = 0; mask < 8; mask++) {
            boolean r = (mask & 4) != 0, a = (mask & 2) != 0, t = (mask & 1) != 0;
            DocumentRecord document = documentOf(r, a, t);
            assertTrue(flow.skipReview(document) == r, "review " + mask);
            assertTrue(flow.skipApproval(document) == a, "approval " + mask);
            assertTrue(flow.skipTraining(document) == t, "training " + mask);
        }
    }

    @Test
    void aDocumentWithoutATypeSkipsNothing() {
        assertFalse(flow.skipReview(new DocumentRecord()));
        assertFalse(flow.skipApproval(new DocumentRecord()));
        assertFalse(flow.skipTraining(new DocumentRecord()));
        assertFalse(flow.skipReview((DocumentRecord) null));
        assertFalse(flow.skipTraining((com.eqms.entity.DocumentRevisionRecord) null));
    }
}
