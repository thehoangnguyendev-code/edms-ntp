package com.eqms.service;

import com.eqms.entity.NotificationPolicy;
import com.eqms.entity.NotificationTemplateVersion;
import com.eqms.entity.UserNotification;
import com.eqms.repository.NotificationPolicyRepository;
import com.eqms.repository.NotificationTemplateVersionRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** A notification is worded again when it is read: the short title of the bell and the pop-up must survive that. */
class NotificationServiceShortTitleTest {

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void theShortTitleOfTheModuleIsStillShownWhenTheNotificationIsReadAgain() {
        NotificationPolicyRepository policies = mock(NotificationPolicyRepository.class);
        NotificationTemplateVersionRepository versions = mock(NotificationTemplateVersionRepository.class);
        when(policies.findByEventCode("system.monitoring_alert")).thenReturn(Optional.of(new NotificationPolicy()));
        NotificationTemplateVersion wording = new NotificationTemplateVersion();
        wording.setTitle("{{title}}");
        wording.setSummary("{{message}}");
        when(versions.findFirstByPolicy_IdAndChannelAndStatusOrderByVersionNumberDesc(any(), any(), any())).thenReturn(Optional.of(wording));
        NotificationService service = new NotificationService(null, null, null, null, null, mapper);
        ReflectionTestUtils.setField(service, "policyRepository", policies);
        ReflectionTestUtils.setField(service, "templateVersions", versions);
        UserNotification stored = new UserNotification();
        stored.setType("system.monitoring_alert");
        stored.setTitle("Alert resolved");
        stored.setMessage("Six alerts are open.");
        stored.setMetadata(mapper.valueToTree(Map.of("title", "Resolved: Six alerts are open", "inAppTitle", "Alert resolved", "message", "Six alerts are open.")));

        String[] shown = ReflectionTestUtils.invokeMethod(service, "wordingFor", stored, "en");

        assertArrayEquals(new String[]{"Alert resolved", "Six alerts are open."}, shown);
    }
}
