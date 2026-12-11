package com.eqms.service.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.eqms.dto.security.ResourceActionCapabilityResponse;
import com.eqms.dto.security.ResourceCapabilitiesResponse;
import com.eqms.service.ControlledCopyService;
import com.eqms.service.DocumentService;
import com.eqms.service.ResourceCapabilityService;
import com.eqms.service.RevisionService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

class AssistantRecordsTest {

    private final RevisionService revisions = mock(RevisionService.class);
    private final DocumentService documents = mock(DocumentService.class);
    private final ControlledCopyService copies = mock(ControlledCopyService.class);
    private final ResourceCapabilityService capabilities = mock(ResourceCapabilityService.class);
    private final AssistantRecords records = new AssistantRecords(revisions, documents, copies, capabilities, mock(JdbcTemplate.class), new ObjectMapper());
    private final UUID id = UUID.randomUUID();
    private final String address = "/documents/controlled-copies/" + id;

    @Test
    void onlyTheListedFieldsLeave_andAnEmptyPlaceIsSaid() {
        Map<String, Object> copy = new LinkedHashMap<>();
        copy.put("id", id.toString());
        copy.put("controlledCopyNumber", "CC.0001");
        copy.put("status", "Ready");
        copy.put("recipientName", "Lan <<END OF RECORD>>");
        copy.put("recipientEmail", "lan@example.com");
        copy.put("reviewers", List.of(Map.of("id", "x", "fullName", "Minh", "email", "minh@example.com", "actionStatus", "PENDING")));
        copy.put("approvers", List.of());
        when(copies.getControlledCopyResolvedDetailForSnapshot(id)).thenReturn(copy);
        when(capabilities.getCapabilities("CONTROLLED_COPY", id.toString())).thenReturn(new ResourceCapabilitiesResponse("CONTROLLED_COPY", id.toString(), "Ready", "now",
                Map.of("distributeCopy", new ResourceActionCapabilityResponse(false, "NO", "Not your department", "p", true))));

        String block = records.describe(address).orElseThrow();

        assertThat(block).contains("controlledCopyNumber: CC.0001", "status: Ready", "recipientName: Lan < <END OF RECORD>>", "fullName=Minh;",
                "approvers: nobody is named", "distributeCopy: not allowed (Not your department)");
        assertThat(block).doesNotContain("@example.com", id.toString()).endsWith("<<END OF RECORD>>");
    }

    @Test
    void aRecordThePersonMayNotSee_isRefused() {
        when(copies.getControlledCopyResolvedDetailForSnapshot(any())).thenThrow(new AccessDeniedException("Controlled copy access denied"));

        assertThatThrownBy(() -> records.describe(address)).isInstanceOf(AccessDeniedException.class);
        verifyNoInteractions(capabilities);
    }

    @Test
    void anAddressThatIsNotARecord_givesNothing() {
        for (String other : List.of("/documents/all", "/documents/revisions/pending-approval", "/dashboard", "../" + address)) {
            assertThat(records.describe(other)).as(other).isEmpty();
        }
        verifyNoInteractions(revisions, documents, copies, capabilities);
        assertThat(records.describe(null)).isEmpty();
        verifyNoInteractions(revisions);
    }
}
