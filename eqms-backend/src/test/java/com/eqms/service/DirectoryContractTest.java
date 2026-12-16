package com.eqms.service;

import com.eqms.dto.settings.AccessProfilePage;
import com.eqms.dto.settings.AccessProfileResponse;
import com.eqms.entity.NotificationEventDefinition;
import com.eqms.entity.NotificationPolicy;
import com.eqms.repository.NotificationEventDefinitionRepository;
import com.eqms.repository.NotificationPolicyRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class DirectoryContractTest {
    @Test void accessProfilePageHasTheSameNestedJsonForEmptyAndPopulatedPages() throws Exception {
        var mapper = new ObjectMapper().findAndRegisterModules();
        var row = new AccessProfileResponse(null, "QA", "Quality", null, "CUSTOM", true, false, false,
                1, 2, 3, List.of("Reviewer"), "NAMED_IN_FLOW", null, null, null, null);
        for (var page : List.of(
                new PageImpl<AccessProfileResponse>(List.of(), PageRequest.of(0, 20), 0),
                new PageImpl<>(List.of(row), PageRequest.of(1, 1, Sort.by("name")), 4),
                new PageImpl<>(List.of(row), PageRequest.of(2, 10), 21))) {
            assertEquals(mapper.readTree(mapper.writeValueAsBytes(page)),
                    mapper.readTree(mapper.writeValueAsBytes(AccessProfilePage.from(page))));
        }
    }

    @Test void policyListLoadsOnceAndPreservesMissingPolicyAndPriorityOverride() {
        var events = mock(NotificationEventDefinitionRepository.class);
        var policies = mock(NotificationPolicyRepository.class);
        var service = new NotificationPolicyService(events, policies, null, null, null, new ObjectMapper());
        var a = event("a");
        var b = event("b");
        var policy = new NotificationPolicy();
        policy.setEventCode("a");
        policy.setPriority("HIGH");
        policy.setStatus("ACTIVE");
        when(events.findAll()).thenReturn(List.of(a, b));
        when(policies.findAll()).thenReturn(List.of(policy));
        var page = service.list(null, null, null, null, "name", "asc", 1, 10);
        assertEquals("HIGH", page.data().getFirst().priority());
        assertEquals("DRAFT", page.data().getLast().policyStatus());
        verify(policies).findAll();
        verify(policies, never()).findByEventCode(any());
    }

    private static NotificationEventDefinition event(String code) {
        var event = new NotificationEventDefinition();
        event.setCode(code);
        event.setName(code);
        event.setModule("TRAINING");
        event.setPriority("LOW");
        event.setSupportedChannels("IN_APP");
        return event;
    }
}
