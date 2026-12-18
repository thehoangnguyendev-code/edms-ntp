package com.eqms.util;

import com.eqms.dto.audittrail.AuditTrailChangeResponse;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class AuditStatusValueTest {

    @Test
    void statusesAreStatuses() {
        for (String value : new String[]{"PENDING_APPROVAL", "Closed - Cancelled", "In Progress", "MFA reset", "ACTIVE", "", null}) {
            assertThat(AuditStatusValue.isStatus(value)).as(String.valueOf(value)).isTrue();
        }
    }

    @Test
    void otherValuesAreNot() {
        for (String value : new String[]{"APD.0024/7b4074dc/1/P14", "TRN/QA/26-077", "2026-11-02", "TAS-{SEQ:4}", "APD.0117 1.0.5",
                "ba80f1e499e7fd609f440569bfe1fea945a48594", "eform=true, paper=true", "TRN/QA/26-614/S1/E2", "42809b4c-9a6b-4df6-8e2b-01105ff5c1a4"}) {
            assertThat(AuditStatusValue.isStatus(value)).as(value).isFalse();
        }
    }

    @Test
    void aPositionOrACommentIsNotAStatusWhateverItLooksLike() {
        assertThat(AuditStatusValue.arePair("TRAINING_PERSON_POSITION_SET", null, "QA Manager")).isFalse();
        assertThat(AuditStatusValue.arePair("REVIEW_COMMENT_UPDATED", "oke", "oke1")).isFalse();
        assertThat(AuditStatusValue.arePair("TRAINING_JOB_ACCEPTED", "PENDING_RECEIVER", "EFFECTIVE")).isTrue();
    }

    @Test
    void theValueBecomesAChangeUnderItsOwnName() {
        AuditTrailChangeResponse change = AuditStatusValue.asChange("TRAINING_ACTIVITY", "TRAINING_SESSION_POSTPONED", "2026-11-30", "2026-12-03", null);
        assertThat(change.field()).isEqualTo("Session Date");
        assertThat(change.oldValue()).isEqualTo("2026-11-30");
        assertThat(change.newValue()).isEqualTo("2026-12-03");
        assertThat(AuditStatusValue.asChange("TRAINING_JOB_ASSIGNMENT", "TRAINING_JOB_ASSIGNMENT_PRINTED_ON_PAPER", null, "APD.0024/7b40/1/P3", null).field()).isEqualTo("Form Number");
        assertThat(AuditStatusValue.asChange("FORM_SETTINGS", "UPDATE", "eform=false", "eform=true", null).field()).isEqualTo("Form Settings");
        assertThat(AuditStatusValue.asChange("X", "SOMETHING", null, "a/b", null).field()).isEqualTo("Value");
    }

    @Test
    void nothingIsKeptTwiceOrWhenItIsAnIdentifier() {
        List<AuditTrailChangeResponse> listed = List.of(new AuditTrailChangeResponse("Scheduled On", "2026-11-30", "2026-12-03"));
        assertThat(AuditStatusValue.asChange("TRAINING_ACTIVITY", "TRAINING_SESSION_POSTPONED", "2026-11-30", "2026-12-03", listed)).isNull();
        assertThat(AuditStatusValue.asChange("TRAINING_ACTIVITY", "TRAINING_APPROVER_REASSIGNED", "42809b4c-9a6b-4df6-8e2b-01105ff5c1a4", "101d6401-84e4-4bea-90fa-b18a5fdceb8f", null)).isNull();
        assertThat(AuditStatusValue.asChange("X", "Y", null, null, null)).isNull();
    }
}
